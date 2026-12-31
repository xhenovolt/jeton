/** Has this DRAIS subscription ended? Says nothing about the grace period, which DRAIS decides. */
export function isLapsed(sub, now = Date.now()) {
  if (!sub) return false;
  const past = (d) => !!d && new Date(d).getTime() < now;
  const status = String(sub.subscription_status || '').toLowerCase();
  if (['expired', 'cancelled', 'canceled'].includes(status)) return true;
  if (status === 'trial' && past(sub.trial_end_date)) return true;
  return past(sub.subscription_end_date);
}
