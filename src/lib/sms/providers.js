/**
 * The SMS companies DRAIS also uses, spoken to in the same way: EgoSMS, Africa's Talking, UgaText and Yoola.
 *
 * send() answers { ok: true, id, cost } or { ok: false, error, and one of:
 *   refused  the provider certainly did not take it, for a reason that is not about the number: another provider may try
 *   wait     too many per minute: try the same message again later
 *   unclear  nobody knows whether it was sent, so it is never sent again by itself }
 * balance() answers { ok, amount, currency } or { ok: false, error }, or null when the provider has none to ask.
 */
import { randomUUID } from 'node:crypto';

const NEVER_LEFT = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);
const neverArrived = (e) => [e?.code, e?.cause?.code, ...(e?.cause?.errors ?? []).map((x) => x?.code)].some((c) => NEVER_LEFT.has(c));
const short = (s) => String(s ?? '').slice(0, 300);

/** { status, body } when the provider answered, or { lost } / { unreachable } */
async function ask(url, options) {
  try { const r = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(20_000) }); return { status: r.status, ok: r.ok, retry: Number(r.headers.get('retry-after')) || null, body: await r.json().catch(() => null) }; }
  catch (e) { return neverArrived(e) ? { unreachable: true } : { lost: true }; }
}
const json = (body, headers = {}) => ({ method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...headers }, body: JSON.stringify(body) });
const noAnswer = (r, name) => (r.unreachable ? { ok: false, refused: true, error: `${name} could not be reached` } : { ok: false, unclear: true, error: `${name} did not give a clear answer. The message may have been sent, so it was not sent again.` });
const noBalance = (r, name) => ({ ok: false, error: r.unreachable || r.lost ? `${name} could not be reached` : `${name} gave an answer that could not be read` });

// ---- EgoSMS (developers.pahappa.com). Refusals also answer 200, so only Status counts. ----
const egoUrl = (c) => (c.environment === 'sandbox' ? 'https://comms-test.pahappa.net/api/v1/json/' : process.env.EGOSMS_BASE_URL || 'https://comms.egosms.co/api/v1/json/');
const egoAsk = (c, body) => ask(egoUrl(c), json({ ...body, userdata: { username: c.username, password: c.password } }));
const egosms = {
  async send(phone, text, c) {
    let r;
    for (const senderid of [...new Set([c.senderId, undefined])]) { // the saved name, then the provider's own if that name is refused
      r = await egoAsk(c, { method: 'SendSms', msgdata: [{ number: phone.slice(1), message: text, ...(senderid ? { senderid } : {}) }] });
      if (!(r.body?.Status === 'Failed' && /sender/i.test(r.body.Message ?? ''))) break;
    }
    if (r.body?.Status === 'OK') return { ok: true, id: r.body.MsgFollowUpUniqueCode ? String(r.body.MsgFollowUpUniqueCode) : null, cost: r.body.Cost == null ? null : `${Number(r.body.Cost)} credits` };
    if (r.body?.Status === 'Failed') return { ok: false, refused: !/number|recipient/i.test(r.body.Message ?? ''), error: short(r.body.Message || 'EgoSMS refused the message') };
    return noAnswer(r, 'EgoSMS');
  },
  async balance(c) {
    const r = await egoAsk(c, { method: 'Balance' }); const n = Number(r.body?.Balance);
    if (r.body?.Status === 'Failed') return { ok: false, error: short(r.body.Message || 'EgoSMS did not accept the login') };
    return r.body?.Status === 'OK' && r.body.Balance != null && Number.isFinite(n) ? { ok: true, amount: n, currency: null } : noBalance(r, 'EgoSMS');
  },
};

// ---- Africa's Talking: the same requests its own SDK makes. ----
const atHost = (c) => (c.username === 'sandbox' ? 'https://api.sandbox.africastalking.com' : process.env.AFRICASTALKING_BASE_URL || 'https://api.africastalking.com');
const africas_talking = {
  async send(phone, text, c) {
    const r = await ask(`${atHost(c)}/version1/messaging`, { method: 'POST', headers: { apikey: c.apiKey, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: c.username, to: phone, message: text, bulkSMSMode: '1', ...(c.senderId ? { from: c.senderId } : {}) }) });
    const data = r.body?.SMSMessageData; const one = data?.Recipients?.[0];
    if (one?.status === 'Success') return { ok: true, id: one.messageId ?? null, cost: one.cost ?? null };
    if (one) return { ok: false, refused: /^(InsufficientBalance|InvalidSenderId|RejectedByGateway|InternalServerError|GatewayError|CouldNotRoute)$/i.test(one.status), error: `Africa's Talking: ${short(one.status)}` };
    if (data) return { ok: false, refused: true, error: `Africa's Talking: ${short(data.Message)}` };
    if (r.status === 429) return { ok: false, wait: r.retry ?? 30, error: "Africa's Talking: too many messages at once" };
    if (r.status >= 400 && r.status < 500) return { ok: false, refused: true, error: r.status === 401 ? "Africa's Talking did not accept the username or API key" : `Africa's Talking refused the message (${r.status})` };
    return noAnswer(r, "Africa's Talking");
  },
  async balance(c) {
    const r = await ask(`${atHost(c)}/version1/user?username=${encodeURIComponent(c.username)}`, { headers: { apikey: c.apiKey, accept: 'application/json' } });
    const m = /^([A-Za-z]{3})?\s*([\d,]+(?:\.\d+)?)/.exec(String(r.body?.UserData?.balance ?? '').trim());
    if (m) return { ok: true, amount: Number(m[2].replace(/,/g, '')), currency: m[1]?.toUpperCase() ?? null };
    return r.status >= 400 && r.status < 500 ? { ok: false, error: "Africa's Talking did not accept the username or API key" } : noBalance(r, "Africa's Talking");
  },
};

// ---- UgaText. A host is left for the next one only when it cannot be reached, so nothing is sent twice. ----
const ugaBases = (c) => { const u = c.baseUrl?.replace(/\/+$/, ''); return process.env.UGATEXT_BASE_URL ? [process.env.UGATEXT_BASE_URL] : [...new Set([...(u ? [/\/v1$/.test(u) ? u : `${u}/v1`] : []), 'https://www.ugatext.com/api/v1', 'https://ugatext.com/api/v1'])]; };
const ugaWays = (c) => [c.apiKey && { Authorization: `Bearer ${c.apiKey}` }, c.clientId && c.clientSecret && { 'Client-ID': c.clientId, 'Client-Secret': c.clientSecret }].filter(Boolean);
async function ugaAsk(c, path, options) {
  let r;
  for (const way of ugaWays(c)) { // UgaText has refused a good key for a while, so the other way to sign in is tried too
    for (const base of ugaBases(c)) { r = await ask(base + path, options(way)); if (!r.unreachable) break; }
    if (r.status !== 401 && r.status !== 403) break;
  }
  return r;
}
const ugaSays = (b) => [b?.code, b?.error?.code, b?.message, typeof b?.error === 'string' ? b.error : b?.error?.message].filter(Boolean).join(' ');
const ugatext = {
  async send(phone, text, c) {
    let r;
    for (const senderId of [...new Set([c.senderId || 'UGATEXT', 'UGATEXT'])]) {
      r = await ugaAsk(c, '/messages', (way) => json({ to: phone.slice(1), senderId, message: text }, { ...way, 'idempotency-key': randomUUID() }));
      if (!(r.status >= 400 && r.status !== 401 && r.status !== 403 && /sender/i.test(ugaSays(r.body)))) break;
    }
    const b = r.body; const said = ugaSays(b);
    if (r.ok && b?.success !== false && ['queued', 'accepted', 'success', 'sent', 'delivered', 'scheduled'].includes(String(b?.status ?? '').toLowerCase())) {
      const id = b.message_id ?? b.messageId ?? b.id ?? b.data?.message_id ?? b.data?.id; const cost = b.cost_ugx ?? b.estimated_cost;
      return { ok: true, id: id == null ? null : String(id), cost: cost == null ? null : `${b.currency || 'UGX'} ${cost}` };
    }
    if (r.status === 429 || /rate.?limit/i.test(said)) return { ok: false, wait: r.retry ?? (Number(/again in (\d+)\s*s/i.exec(said)?.[1]) || 30), error: 'UgaText: too many messages at once' };
    if (r.status === 401 || r.status === 403) return { ok: false, refused: true, error: 'UgaText did not accept the key. Check that it is still active in the UgaText dashboard.' };
    if (r.status >= 400 && r.status < 500) return { ok: false, refused: !/recipient|phone|number|opt.?out|block/i.test(said), error: `UgaText: ${short(said || r.status)}` };
    return noAnswer(r, 'UgaText');
  },
  async balance(c) {
    const r = await ugaAsk(c, '/account/balance', (way) => ({ headers: { ...way, accept: 'application/json' } })); const n = Number(r.body?.balance_ugx ?? r.body?.balance ?? NaN);
    if (r.ok && r.body?.success !== false && Number.isFinite(n)) return { ok: true, amount: n, currency: r.body.currency || 'UGX' };
    return r.status >= 400 && r.status < 500 ? { ok: false, error: `UgaText: ${short(ugaSays(r.body) || 'the key was not accepted')}` } : noBalance(r, 'UgaText');
  },
};

// ---- Yoola. It has no way to ask for a balance. ----
const yoola = {
  async send(phone, text, c) {
    const r = await ask(process.env.YOOLA_BASE_URL || c.baseUrl || 'https://yoolasms.com/api/v1/send', json({ api_key: c.apiKey, phone: phone.slice(1), message: text }));
    const b = r.body; const one = b?.per_recipient?.[0];
    if (r.ok && b?.status === 'success' && one?.status === 'Success') return { ok: true, id: String(b.message_id ?? one.reference ?? '') || null, cost: one.cost ?? b.amount_charged ?? null };
    if (r.status < 500 && b?.status) return { ok: false, refused: !one, error: `Yoola: ${short(one?.status && one.status !== 'Success' ? one.status : b.message || b.status)}` };
    return noAnswer(r, 'Yoola');
  },
  async balance() { return null; },
};

export const ADAPTERS = { egosms, africas_talking, ugatext, yoola };
