/**
 * Money out through MarzPay, server-side only: mobile money and bank transfers, as DRAIS does it.
 * Nothing here decides whether to send; src/lib/payroll/sends.js does, and it never sends the same payment twice.
 */
import { askMarzPay } from './marzpay.js';
import { readPayout, readTransfer, startOutcome, stopsAll } from './payroll/send-rules.js';

export const failure = (r) => (r.status === 403 && r.json?.error_code !== 'ACCOUNT_FROZEN'
  ? `MarzPay refused this server${r.json?.message ? ` (${String(r.json.message).slice(0, 120)})` : ''}. Sending may not be allowed for this wallet, or its IP whitelist does not have this server.`
  : r.status === 429 ? 'MarzPay asked Jeton to slow down. Try again in a minute.'
    : r.json?.error_code === 'INSUFFICIENT_BALANCE' ? 'There is not enough money in the MarzPay wallet.'
      : String((r.json?.errors && Object.values(r.json.errors).flat()[0]) || r.json?.message || `MarzPay answered with error ${r.status}`).slice(0, 240));
const raw = (m) => (m?.raw == null || !Number.isFinite(Number(m.raw)) ? null : Number(m.raw));
const isUuid = (v) => /^[0-9a-fA-F-]{20,64}$/.test(v ?? '');
const rows = (r) => { const l = r.ok ? r.json?.data?.transactions ?? r.json?.transactions : null; return Array.isArray(l) ? l : []; };

/** What is in the wallet, or null. From the transactions list, because /balance needs a fixed server address. */
export async function walletBalance(wallet) { const r = await askMarzPay(wallet, 'GET', '/transactions?per_page=1'); const b = r.json?.data?.account?.current_balance; return r.ok && b?.currency === 'UGX' ? { balance: raw(b) } : { balance: null, error: r.ok ? null : failure(r) }; }
/** What MarzPay will take for sending this. Moves nothing. */
export async function mobileCharge(wallet, amount, phone) { const r = await askMarzPay(wallet, 'GET', `/send-money/charges?amount=${amount}&country=UG&phone_number=${encodeURIComponent(phone)}`); const c = raw(r.json?.data?.charge) ?? (typeof r.json?.data?.charge === 'number' ? r.json.data.charge : null); return r.ok && c != null ? { charge: Math.ceil(c) } : { error: failure(r), stop: stopsAll(r) }; }

const known = new Map();
export async function listBanks(wallet) {
  const hit = known.get(wallet); if (hit && Date.now() - hit.at < 3_600_000) return hit.banks;
  const r = await askMarzPay(wallet, 'GET', '/bank-transfer/banks'); const list = r.json?.data?.banks;
  if (!r.ok || !Array.isArray(list)) return [];
  const banks = list.filter((b) => b?.name).map((b) => ({ name: String(b.name), code: String(b.code ?? ''), aliases: Array.isArray(b.aliases) ? b.aliases.map(String) : [] })).sort((a, z) => a.name.localeCompare(z.name));
  known.set(wallet, { at: Date.now(), banks }); return banks;
}
/** Whose bank account this is, according to the bank. Moves nothing. { name } | { wrong } | { error } */
export async function bankOwner(wallet, bank, number) {
  const r = await askMarzPay(wallet, 'POST', '/bank-transfer/validate', { bank_name: bank, account_number: number }); const d = r.json?.data;
  if (r.ok && d?.valid === true && d.account_name) return { name: String(d.account_name).trim().slice(0, 120) };
  return r.ok || (r.status === 400 && r.json?.error_code !== 'SERVICE_NOT_AVAILABLE') ? { wrong: 'The bank does not know this account number' } : { error: failure(r) };
}
/** Whose phone number this is. MarzPay charges for each question. { name } | { wrong } | { error } */
export async function phoneOwner(wallet, phone) {
  const r = await askMarzPay(wallet, 'POST', '/phone-verification/verify', { phone_number: phone.replace('+', '') }); const d = r.json?.data;
  if (r.ok && r.json?.success !== false && r.json?.status !== 'error') { const name = String(d?.full_name || [d?.first_name, d?.last_name].filter(Boolean).join(' ')).trim().slice(0, 120); return name ? { name } : { error: 'MarzPay gave no name for this number' }; }
  if (r.status === 400 || r.status === 404) return { wrong: 'This number is not registered to anybody' };
  return { error: r.status === 403 ? 'MarzPay does not check names for this wallet. Subscribe to Phone Number Verification in the MarzPay dashboard.' : failure(r) };
}

/** { outcome: 'started' | 'refused' | 'unknown' | 'later', payout, error, stop } */
export async function send(wallet, s, { description, callbackUrl }) {
  const bank = s.way === 'bank';
  const r = bank ? await askMarzPay(wallet, 'POST', '/bank-transfer', { amount: s.amount, description: `${description} ${s.id}`, bank_name: s.place, bank_account_number: s.number, ...(s.owner ? { bank_account_name: s.owner } : {}), wallet_source: 'main' })
    : await askMarzPay(wallet, 'POST', '/send-money', { amount: s.amount, phone_number: s.number, country: 'UG', reference: s.id, description, ...(callbackUrl ? { callback_url: callbackUrl } : {}) });
  const payout = r.ok ? (bank ? readTransfer : readPayout)(r.json) : null; const outcome = startOutcome({ ...r, uuid: payout?.uuid });
  return outcome === 'started' ? { outcome, payout } : { outcome, payout: null, error: failure(r), stop: outcome === 'refused' && stopsAll(r) };
}
export async function payout(wallet, way, uuid) { if (!isUuid(uuid)) return null; const r = await askMarzPay(wallet, 'GET', `/${way === 'bank' ? 'bank-transfer' : 'send-money'}/${encodeURIComponent(uuid)}`); return r.ok ? (way === 'bank' ? readTransfer : readPayout)(r.json) : null; }
/** MarzPay's id of a payment whose answer was lost. Finding nothing does not prove that it was not sent. */
export async function findPayout(wallet, way, id) {
  const list = rows(await askMarzPay(wallet, 'GET', way === 'bank' ? '/transactions?per_page=100' : `/transactions?type=withdrawal&reference=${id}`));
  return list.find((t) => (way === 'bank' ? String(t?.description ?? '').includes(id) : t?.reference === id || t?.provider_reference === id))?.uuid ?? null;
}
