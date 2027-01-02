/**
 * Everything in Jeton that waits for somebody's decision, in one list. Each part of Jeton keeps its own records and its own rules; this
 * only reads them and says where the decision is made, so a decision taken here is the same as one taken there.
 * turn: this person can decide now. Otherwise it is their own request, or `why` says what stands in the way.
 */
import { query } from '../db.js';
import { hasPermission, getUserHierarchyLevel } from '../permissions.js';
import { createNotification } from '../communication-notifications.js';
import { listApprovals } from '../approvals/service.js';
import { getSettings } from '../shareholders/service.js';

const NAME = (id) => `(SELECT COALESCE(NULLIF(to_jsonb(u)->>'name', ''), NULLIF(to_jsonb(u)->>'full_name', ''), u.email) FROM users u WHERE u.id = ${id})`;
const rows = async (sql, params) => (await query(sql, params)).rows; const n = (x) => Number(x).toLocaleString('en-US'); const ugx = (x, c = 'UGX') => `${c || 'UGX'} ${n(x)}`;
const OWN = 'You asked for this yourself, so somebody else has to decide.'; const HIGHER = 'Waits for somebody with the right to decide.';
const MOVE = { issue: 'New shares', transfer: 'Transfer of shares', cancel: 'Shares taken back', undo: 'Correction of shares' };
/** One line of the list. ask: what the buttons send. Without ask, the decision needs more than yes or no and is made behind the link. */
const item = (kind, id, v) => ({ kind, key: `${kind}-${id}`, details: [], ...v });

const SOURCES = {
  async Shares({ me, can }) {
    const [manage, approve, settings] = await Promise.all([can('shareholders', 'manage'), can('shareholders', 'approve'), getSettings()]);
    const list = await rows(`SELECT m.id, m.number::int AS number, m.kind, m.state, m.shares::float AS shares, m.price::float AS price, m.note, m.created_at, m.created_by = $1 AS entered, c.name AS class, f.name AS from_name, t.name AS to_name, w.name AS waits_name, w.user_id AS waits_user, a.name AS asked_name, a.user_id = $1 AS asked_me, ${NAME('m.created_by')} AS by,
        EXISTS (SELECT 1 FROM equity_holders h WHERE h.user_id = $1 AND h.id IN (m.from_id, m.to_id)) AS my_shares FROM equity_moves m JOIN equity_classes c ON c.id = m.class_id LEFT JOIN equity_holders f ON f.id = m.from_id LEFT JOIN equity_holders t ON t.id = m.to_id LEFT JOIN equity_holders w ON w.id = m.waits_for LEFT JOIN equity_holders a ON a.id = m.asked_by WHERE m.state IN ('asked', 'waiting', 'approved')`, [me]);
    return list.flatMap((m) => {
      const mine = !!(m.entered || m.asked_me); const forMe = m.state === 'asked' && m.waits_user === me; if (!manage && !mine && !forMe) return [];
      const blocked = m.state === 'waiting' && settings.second && (m.entered ? 'You entered this yourself. A second person has to approve it, because that is switched on under Shareholders, Settings.' : m.my_shares ? 'These are your own shares. A second person has to approve it, because that is switched on under Shareholders, Settings.' : null);
      const turn = forMe || (m.state === 'asked' ? manage && !m.waits_user : manage && approve && !blocked); const link = forMe || !manage ? '/app/my-shares' : `/app/shareholders?change=${m.id}`;
      return [item('Shares', m.id, { title: `${MOVE[m.kind]}, number ${m.number}`, details: [`${n(m.shares)} ${m.class}`, m.from_name && `from ${m.from_name}`, m.to_name && `to ${m.to_name}`, m.price && `${ugx(m.price)} each`, m.note], by: m.asked_name ?? m.by, at: m.created_at, mine, turn, link, button: m.state === 'approved' ? 'Complete' : m.state === 'asked' ? 'Answer' : 'Decide',
        why: blocked || (m.state === 'asked' ? `Waits for the answer of ${m.waits_name}.` : m.state === 'approved' ? 'Approved. It still has to be completed.' : HIGHER) })];
    });
  },
  async Dividends({ me, can }) {
    const [see, approve, settings] = await Promise.all([can('shareholders', 'manage'), can('shareholders', 'approve'), getSettings()]); if (!see) return [];
    return (await rows(`SELECT d.id, d.each::float AS each, c.name AS class, d.held_on::text AS held_on, d.note, d.created_at, d.created_by = $1 AS mine, ${NAME('d.created_by')} AS by FROM equity_dividends d JOIN equity_classes c ON c.id = d.class_id WHERE d.state = 'waiting'`, [me])).map((d) => {
      const blocked = settings.second && d.mine ? 'You entered this yourself. A second person has to declare it, because that is switched on under Shareholders, Settings.' : null;
      return item('Dividends', d.id, { title: 'Dividend to declare', details: [`${ugx(d.each)} for each ${d.class} share`, `held on ${d.held_on}`, d.note], by: d.by, at: d.created_at, mine: d.mine, turn: approve && !blocked, link: '/app/shareholders?tab=dividends', button: 'Decide', why: blocked || HIGHER });
    });
  },
  async Payments({ auth }) {
    const { list, mayApprove } = await listApprovals(auth);
    return list.filter((r) => r.state === 'waiting' || (r.mine && ['approved', 'unclear'].includes(r.state))).map((r) => item('Payments', r.id, {
      title: r.what, details: [r.amount ? ugx(r.amount, r.currency) : 'No amount', ...(r.details ?? []).map(([k, v]) => `${k}: ${v}`)], by: r.asked_by, at: r.created_at, mine: r.mine, turn: r.state !== 'waiting' || (mayApprove && !r.mine), why: r.mine ? OWN : HIGHER, link: '/app/payment-approvals', button: r.state === 'unclear' ? 'Check' : 'Finish',
      ask: r.state === 'waiting' ? { path: '/api/payment-approvals', method: 'POST', yes: { action: 'approve', id: r.id }, no: { action: 'reject', id: r.id }, reason: true, note: 'They can then carry it out once, within 7 days.' } : null }));
  },
  async Advances({ can }) {
    const [see, pay, old] = await Promise.all([can('payroll', 'view'), can('payroll', 'approve'), can('finance', 'manage')]); if (!see && !old) return [];
    return (await rows(`SELECT a.id, a.amount::float AS amount, a.currency, a.reason, a.created_at, s.name FROM salary_advances a LEFT JOIN staff s ON s.id = a.staff_id WHERE a.status = 'pending'`)).map((a) => item('Advances', a.id, { title: `Salary advance for ${a.name ?? 'somebody no longer in Team'}`, details: [ugx(a.amount, a.currency), a.reason], at: a.created_at, turn: (see && pay) || old, why: HIGHER, link: see ? '/app/payroll?tab=advances' : '/app/finance/advances',
      ask: see && pay ? { path: '/api/payroll/advances', method: 'POST', yes: { action: 'approve', id: a.id }, no: { action: 'reject', id: a.id }, note: 'The money is not sent yet.' } : { path: `/api/finance/advances/${a.id}`, method: 'PATCH', yes: { status: 'approved' }, no: { status: 'rejected' }, note: 'The money is not sent yet.' } }));
  },
  async Loans({ can }) {
    if (!(await can('finance', 'manage'))) return [];
    return (await rows(`SELECT l.id, l.amount::float AS amount, l.currency, l.description, l.created_at, f.name AS from_name, t.name AS to_name FROM employee_loans l LEFT JOIN staff f ON f.id = l.from_staff_id LEFT JOIN staff t ON t.id = l.to_staff_id WHERE l.status = 'pending'`)).map((l) => item('Loans', l.id, { title: `Loan from ${l.from_name ?? 'somebody'} to ${l.to_name ?? 'somebody'}`, details: [ugx(l.amount, l.currency), l.description], at: l.created_at, turn: true, link: '/app/finance/loans', ask: { path: `/api/finance/loans/${l.id}`, method: 'PATCH', yes: { status: 'approved' }, no: { status: 'rejected' } } }));
  },
  async 'Pay runs'({ can }) {
    if (!(await can('payroll', 'view'))) return []; const may = await can('payroll', 'approve');
    return (await rows(`SELECT r.id, to_jsonb(r)->>'month' AS month, r.created_at, (SELECT COUNT(*)::int FROM payroll_lines l WHERE l.run_id = r.id) AS people FROM payroll_runs r WHERE r.state = 'draft'`)).map((r) => item('Pay runs', r.id, { title: `Pay run${r.month ? ` of ${String(r.month).slice(0, 7)}` : ''}`, details: [`${r.people} ${r.people === 1 ? 'person' : 'people'}`, 'not approved yet'], at: r.created_at, turn: may, why: HIGHER, link: `/app/payroll/${r.id}`, button: 'Look and decide' }));
  },
  async 'Contracts and papers'({ me, can }) {
    const [may, see] = await Promise.all([can('documents', 'approve'), can('documents', 'view')]);
    const made = await rows(`SELECT d.id, d.title, d.recipient_name, COALESCE(d.submitted_at, d.created_at) AS at, d.generated_by = $1 AS mine, ${NAME('d.generated_by')} AS by FROM generated_documents d WHERE d.lifecycle_status = 'pending_approval'`, [me]);
    const own = await rows(`SELECT document_id, id FROM worker_contracts WHERE document_id IS NOT NULL`).catch(() => []); const contract = new Map(own.map((c) => [c.document_id, c.id]));
    return made.filter((d) => may || d.mine).map((d) => item('Contracts and papers', d.id, { title: d.title, details: [d.recipient_name && `for ${d.recipient_name}`], by: d.by, at: d.at, mine: d.mine, turn: may, why: HIGHER, link: contract.has(d.id) ? `/app/contracts/${contract.get(d.id)}` : see ? '/app/documents/generated' : null, ask: { path: `/api/documents/generated/${d.id}/approve`, method: 'POST', yes: { approve: true }, no: { approve: false }, reason: true } }));
  },
  async Documents({ me, can, auth }) {
    const may = await can('documents', 'approve');
    return (await rows(`SELECT a.id, a.document_id, a.approver_id = $1 AS for_me, a.created_at, d.title, d.created_by = $1 AS mine, ${NAME('a.approver_id')} AS approver, ${NAME('d.created_by')} AS by FROM document_approvals a JOIN documents d ON d.id = a.document_id WHERE a.status = 'pending' AND (a.approver_id = $1 OR d.created_by = $1 OR $2)`, [me, auth.is_superadmin === true])).map((d) => item('Documents', d.id, { title: d.title || 'Document', details: [], by: d.by, at: d.created_at, mine: d.mine, turn: d.for_me && may, why: d.for_me ? 'Your role does not have the right to approve documents. Ask a superadmin for it.' : `Waits for ${d.approver ?? 'somebody who no longer has a login'}.`, link: `/app/documents/${d.document_id}`,
      ask: { path: `/api/documents/${d.document_id}/approvals`, method: 'PATCH', yes: { approval_id: d.id, status: 'approved' }, no: { approval_id: d.id, status: 'rejected' }, reason: 'comment' } }));
  },
  async 'New logins'({ can }) {
    if (!(await can('users', 'update'))) return [];
    return (await rows(`SELECT id, email, to_jsonb(u)->>'name' AS name, created_at FROM users u WHERE status = 'pending'`)).map((u) => item('New logins', u.id, { title: `${u.name || u.email} wants to use Jeton`, details: [u.name && u.email], at: u.created_at, turn: true, link: `/app/admin/users/${u.id}`, yesText: 'Let in', noText: 'Refuse', ask: { path: `/api/admin/users/${u.id}`, method: 'PUT', yes: { status: 'active' }, no: { status: 'suspended' }, note: 'They get the role that is shown with their login. You can change it there.' } }));
  },
  async 'Requests for a right'({ me, can, auth }) {
    const [manage, over] = await Promise.all([can('approvals', 'manage'), can('approvals', 'override')]); const level = manage && !over ? await getUserHierarchyLevel(me) : 0;
    const list = await rows(`SELECT a.id, a.requester_user_id, a.action_requested, a.reason, a.created_at, ${NAME('a.requester_user_id')} AS by, to_jsonb(a)->>'required_permission' AS needs FROM approval_requests a WHERE a.status = 'pending' AND (a.requester_user_id = $1 OR $2)`, [me, manage]); const levels = new Map();
    if (manage && !over) for (const id of new Set(list.map((r) => r.requester_user_id))) levels.set(id, await getUserHierarchyLevel(id));
    return list.filter((r) => r.requester_user_id === me || over || level < levels.get(r.requester_user_id)).map((r) => { const mine = r.requester_user_id === me; return item('Requests for a right', r.id, { title: String(r.action_requested).replace(/[_.]+/g, ' '), details: [r.needs && `needs the right ${r.needs}`, r.reason], by: r.by, at: r.created_at, mine, turn: !mine && manage, why: mine ? OWN : HIGHER, ask: { path: `/api/approvals/${r.id}`, method: 'PUT', yes: { status: 'approved' }, no: { status: 'rejected' }, reason: 'notes', note: 'This only answers the person. It gives no right by itself. You do that under Permission Manager.' } }); });
  },
};

/** A part whose tables are not there yet has nothing waiting. Any other fault is said, never hidden. */
const MISSING = new Set(['42P01', '42703']);
export async function waitingFor(auth) {
  const memo = new Map(); const can = (m, a) => { const k = `${m}.${a}`; if (!memo.has(k)) memo.set(k, auth.is_superadmin ? Promise.resolve(true) : hasPermission(auth.userId, m, a, auth.role)); return memo.get(k); };
  const problems = []; const all = await Promise.all(Object.entries(SOURCES).map(([name, run]) => run({ auth, me: auth.userId, can }).catch((e) => { console.error('[waiting]', name, e.code ?? '', e.message); if (!MISSING.has(e.code)) problems.push(name); return []; })));
  const list = all.flat().map((i) => ({ ...i, turn: !!i.turn, mine: !!i.mine, details: i.details.filter(Boolean), ask: i.turn ? i.ask ?? null : null, why: i.turn ? null : i.why })).sort((a, b) => new Date(b.at) - new Date(a.at));
  return { yours: list.filter((i) => i.turn), others: list.filter((i) => !i.turn), problems };
}
/** Says to everybody who may decide that something waits. Never stops what was asked for. */
export async function tellDeciders(module, action, from, title, message) {
  try {
    const people = await rows('SELECT id, role FROM users WHERE is_active = TRUE'); const may = await Promise.all(people.map((p) => p.role === 'superadmin' || hasPermission(p.id, module, action, p.role)));
    await Promise.all(people.filter((p, i) => may[i] && p.id !== from).map((p) => createNotification({ recipientUserId: p.id, actorUserId: from, type: 'info', title, message, actionUrl: '/app/approvals' })));
  } catch (e) { console.error('[waiting] notice', e.message); }
}
