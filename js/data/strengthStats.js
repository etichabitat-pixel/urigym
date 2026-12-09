// Strength progress from the per-set log. Pure functions so they can be
// tested with node. Set rows: { date, exerciseId, setIndex, weight, reps, rpe }.
import { groupByDate, isStagnant } from './progression.js';
import { mondayIso, daysBetween } from './weightStats.js';

// Estimated one-rep max (Epley). Only meaningful with load; reps above ~12
// make it rough, so it's shown as a trend, not as a target.
export function estimate1RM(weight, reps) {
  if (!(weight > 0) || !(reps > 0)) return 0;
  const e = reps === 1 ? weight : weight * (1 + reps / 30);
  return Math.round(e * 2) / 2;
}

function bestOf(sets) {
  return sets.reduce((best, s) => {
    const e = estimate1RM(s.weight, s.reps);
    if (!best || e > best.e1rm || (e === best.e1rm && s.reps > best.reps)) return { weight: s.weight, reps: s.reps, e1rm: e };
    return best;
  }, null);
}

function maxReps(sets) {
  return Math.max(0, ...sets.map((s) => s.reps || 0));
}

// Per exercise (log id): sessions with their best set, plus headline numbers.
//   trend: change in best e1RM vs the latest session at least 28 days earlier
//          (or the first session when the history is shorter); bodyweight work
//          compares max reps instead.
export function exerciseProgress(rows, todayIso) {
  const byId = new Map();
  for (const r of rows ?? []) {
    if (!r || !r.exerciseId || !r.date || !(r.reps > 0)) continue;
    if (!byId.has(r.exerciseId)) byId.set(r.exerciseId, []);
    byId.get(r.exerciseId).push(r);
  }
  const out = [];
  for (const [logId, list] of byId) {
    const sessions = groupByDate(list).map((s) => ({ date: s.date, sets: s.sets, best: bestOf(s.sets), maxReps: maxReps(s.sets) }));
    const last = sessions.at(-1);
    const bodyweight = sessions.every((s) => !(s.best && s.best.e1rm > 0));
    const metric = (s) => (bodyweight ? s.maxReps : s.best.e1rm);
    const record = sessions.reduce((r, s) => (!r || metric(s) > metric(r) ? s : r), null);
    const ref = [...sessions].reverse().find((s) => daysBetween(s.date, last.date) >= 28) ?? sessions[0];
    const trend = sessions.length >= 2 ? Math.round((metric(last) - metric(ref)) * 10) / 10 : null;
    out.push({
      logId,
      sessions,
      last,
      record,
      bodyweight,
      trend,
      trendSince: sessions.length >= 2 ? ref.date : null,
      isRecordToday: sessions.length >= 2 && record === last && metric(last) > Math.max(...sessions.slice(0, -1).map(metric)),
      stagnant: isStagnant(sessions.map((s) => ({ date: s.date, sets: s.sets })), todayIso),
    });
  }
  // Most recently trained first.
  return out.sort((a, b) => (a.last.date < b.last.date ? 1 : a.last.date > b.last.date ? -1 : 0));
}

// Total tonnage (kg × reps) this week vs last week, and sessions with sets.
export function weeklyVolume(rows, todayIso) {
  const thisWeek = mondayIso(todayIso);
  const lastWeekDate = new Date(thisWeek + 'T00:00:00');
  lastWeekDate.setDate(lastWeekDate.getDate() - 7);
  const lastWeek = `${lastWeekDate.getFullYear()}-${String(lastWeekDate.getMonth() + 1).padStart(2, '0')}-${String(lastWeekDate.getDate()).padStart(2, '0')}`;
  const sum = (wk) => Math.round((rows ?? [])
    .filter((r) => r.date && mondayIso(r.date) === wk && r.date <= todayIso)
    .reduce((t, r) => t + (r.weight || 0) * (r.reps || 0), 0));
  const days = (wk) => new Set((rows ?? []).filter((r) => r.date && mondayIso(r.date) === wk && r.date <= todayIso).map((r) => r.date)).size;
  return { thisWeek: sum(thisWeek), lastWeek: sum(lastWeek), daysThisWeek: days(thisWeek), daysLastWeek: days(lastWeek) };
}
