// Body-weight statistics. Pure functions (no DB, no DOM) so they can be tested
// with node. Dates are local ISO strings 'YYYY-MM-DD'.
//
// The coach asks for weigh-ins on Monday and Friday, fasting. A single day
// swings with water and salt, so trends are read from weekly averages.

const DAY_MS = 86400000;

function toDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function isoOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function daysBetween(isoA, isoB) {
  return Math.round((toDate(isoB) - toDate(isoA)) / DAY_MS);
}

export function mondayIso(iso) {
  const d = toDate(iso);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return isoOf(d);
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

// One weight per day. If a day has several rows, the last saved one wins
// (highest id; rows without id count as oldest).
export function dailyWeights(rows) {
  const byDate = new Map();
  for (const r of rows ?? []) {
    if (!r || !r.date || !Number.isFinite(r.weight) || r.weight <= 0) continue;
    const prev = byDate.get(r.date);
    if (!prev || (r.id ?? -1) >= (prev.id ?? -1)) byDate.set(r.date, r);
  }
  return [...byDate.values()]
    .map((r) => ({ id: r.id, date: r.date, weight: r.weight }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

// Weeks (Monday→Sunday) with their Monday and Friday weigh-ins, the average
// of every weigh-in that week and the change against the previous week that
// has data. Oldest first.
export function weeklyStats(daily) {
  const weeks = new Map();
  for (const e of daily) {
    const wk = mondayIso(e.date);
    if (!weeks.has(wk)) weeks.set(wk, []);
    weeks.get(wk).push(e);
  }
  const out = [];
  for (const [weekStart, entries] of [...weeks.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const byDow = (dow) => entries.find((e) => toDate(e.date).getDay() === dow)?.weight ?? null;
    const avg = round1(entries.reduce((s, e) => s + e.weight, 0) / entries.length);
    const prev = out.at(-1);
    out.push({
      weekStart,
      monday: byDow(1),
      friday: byDow(5),
      avg,
      count: entries.length,
      delta: prev ? round1(avg - prev.avg) : null,
    });
  }
  return out;
}

// Headline numbers for the weight screen and the personal sheet.
//   rate: kg/week over (up to) the last 4 weeks of weekly averages
//   alert: 'fast' if losing more than 1 % of body weight per week,
//          'stalled' if aiming to lose and the last 3 weekly changes were all
//          flat or up (≥ −0.1 kg), else null.
export function weightSummary(daily, goalKg, todayIso) {
  if (daily.length === 0) return null;
  const weekly = weeklyStats(daily);
  const first = daily[0];
  const last = daily.at(-1);
  const lastWeek = weekly.at(-1);

  let rate = null;
  if (weekly.length >= 2) {
    const ref = [...weekly].reverse().find((w) => daysBetween(w.weekStart, lastWeek.weekStart) >= 28)
      ?? weekly[0];
    const weeks = daysBetween(ref.weekStart, lastWeek.weekStart) / 7;
    if (weeks > 0) rate = Math.round(((lastWeek.avg - ref.avg) / weeks) * 100) / 100;
  }

  const wantsToLose = Number.isFinite(goalKg) && goalKg < last.weight;
  let alert = null;
  if (rate !== null && rate < 0 && -rate > last.weight * 0.01) alert = 'fast';
  const recent = weekly.slice(-3).map((w) => w.delta);
  if (wantsToLose && weekly.length >= 4 && recent.every((d) => d !== null && d >= -0.1)) alert = 'stalled';

  let etaIso = null;
  let weeksToGoal = null;
  if (wantsToLose && rate !== null && rate < 0) {
    weeksToGoal = Math.ceil((last.weight - goalKg) / -rate);
    const eta = toDate(todayIso ?? last.date);
    eta.setDate(eta.getDate() + weeksToGoal * 7);
    etaIso = isoOf(eta);
  }

  return {
    current: last.weight,
    currentDate: last.date,
    start: first.weight,
    startDate: first.date,
    changeTotal: round1(last.weight - first.weight),
    lastWeekDelta: lastWeek.delta,
    toGoal: Number.isFinite(goalKg) ? round1(last.weight - goalKg) : null,
    rate,
    alert,
    weeksToGoal,
    etaIso,
    weekly,
  };
}

// Monday (1) and Friday (5) are weigh-in days. Returns the day name if today
// is one and there is no weigh-in yet today, else null.
export function weighInDue(daily, todayIso) {
  const dow = toDate(todayIso).getDay();
  if (dow !== 1 && dow !== 5) return null;
  if (daily.some((e) => e.date === todayIso)) return null;
  return dow === 1 ? 'dilluns' : 'divendres';
}

// Body-mass index and the WHO band it falls in.
export function bmi(weightKg, heightCm) {
  if (!weightKg || !heightCm) return null;
  const value = Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
  const band = value < 18.5 ? 'pes baix' : value < 25 ? 'pes normal' : value < 30 ? 'sobrepès' : 'obesitat';
  return { value, band };
}
