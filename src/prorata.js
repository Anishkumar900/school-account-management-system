// The same day-count arithmetic the server uses. The server works the final amounts out again when saving,
// so these only show the person what will be charged.

const r2 = (x) => Math.round(x * 100) / 100;
export const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };

/** Days of month ym (yyyy-MM) between from and to (yyyy-MM-dd, both included). null = no limit. */
export function activeDays(ym, from, to) {
  const n = daysInMonth(ym);
  const first = `${ym}-01`, last = `${ym}-${String(n).padStart(2, '0')}`;
  const start = from && from > first ? from : first;
  const end = to && to < last ? to : last;
  if (start > end) return 0;
  return Number(end.slice(8, 10)) - Number(start.slice(8, 10)) + 1;
}

/** amount x active / days. A full month is the plain amount. */
export const proRata = (amount, active, days) => (days <= 0 || active <= 0 ? 0 : active >= days ? r2(Number(amount || 0)) : r2((Number(amount || 0) * active) / days));

export const monthCharge = (rate, ym, from, to) => proRata(rate, activeDays(ym, from, to), daysInMonth(ym));

// ---- transport / hostel periods: the same arithmetic as the server (Calc.servicesCharge / studentMonthCharge) ----
const later = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
const earlier = (a, b) => (!a ? b : !b ? a : a < b ? a : b);

/** Transport and/or hostel charge of month ym. periods: [{kind, start, end, fee}], end = last day of service (null = still on). */
export function servicesCharge(periods, kind, ym, admission, left, free) {
  if (free) return 0;
  const n = daysInMonth(ym);
  return r2((periods || []).filter((p) => !kind || p.kind === kind)
    .reduce((a, p) => a + proRata(p.fee, activeDays(ym, later(p.start, admission), earlier(p.end, left)), n), 0));
}

/** Everything one month costs a student. info = { tuitionNet, freeStudent }, student = { admissionDate, leftOn }. */
export function studentMonthCharge(info, periods, student, ym) {
  const tuition = monthCharge(info.freeStudent ? 0 : info.tuitionNet, ym, student.admissionDate, student.leftOn);
  return r2(tuition + servicesCharge(periods, null, ym, student.admissionDate, student.leftOn, info.freeStudent));
}

/**
 * The same month split in three: [tuition, transport, hostel] (same arithmetic as the server, Calc.monthParts).
 * The three add up to studentMonthCharge.
 */
export function monthParts(info, periods, student, ym) {
  const tuition = monthCharge(info.freeStudent ? 0 : info.tuitionNet, ym, student.admissionDate, student.leftOn);
  return [r2(tuition),
    servicesCharge(periods, 'TRANSPORT', ym, student.admissionDate, student.leftOn, info.freeStudent),
    servicesCharge(periods, 'HOSTEL', ym, student.admissionDate, student.leftOn, info.freeStudent)];
}

/**
 * Splits a months amount into [tuition, transport, hostel]. The automatic amount keeps the automatic parts. If the admin typed another
 * amount, transport and hostel keep their share of it and tuition takes the rest (as the server does, Calc.splitAmount).
 */
export function splitAmount(total, auto) {
  const sum = r2(auto[0] + auto[1] + auto[2]);
  const t = r2(Number(total || 0));
  if (Math.abs(t - sum) < 0.005) return auto;
  if (sum === 0) return [t, 0, 0];
  const tr = r2((t * auto[1]) / sum), h = r2((t * auto[2]) / sum);
  return [r2(t - tr - h), tr, h];
}
