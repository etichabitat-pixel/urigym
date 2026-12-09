// Load-progression rules from the coach's strength guide
// Pure functions only, so they
// can be tested without a browser.

const STAGNATION_DAYS = 28;

// '8-12' → { min: 8, max: 12, unit: 'reps' }; '30-45s' → unit 's';
// '20-30m' → unit 'm'; '10' → { min: 10, max: 10 }.
export function parseRepRange(text) {
  const match = String(text).trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?\s*(s|m)?$/i);
  if (!match) return null;
  const min = Number(match[1]);
  const max = match[2] ? Number(match[2]) : min;
  const unit = match[3] ? match[3].toLowerCase() : 'reps';
  return { min, max, unit };
}

// Catalan decimal comma for display: 62.5 → '62,5'.
export function fmtKg(kg) {
  return String(kg).replace('.', ',');
}

function isComplete(set) {
  return set && Number.isFinite(set.weight) && Number.isFinite(set.reps) && set.reps > 0;
}

// Best set of a session: heaviest weight, then most reps.
function bestSet(sets) {
  return sets.filter(isComplete).reduce((best, s) => {
    if (!best) return s;
    if (s.weight > best.weight) return s;
    if (s.weight === best.weight && s.reps > best.reps) return s;
    return best;
  }, null);
}

function daysBetween(isoA, isoB) {
  return Math.round((new Date(isoB + 'T00:00:00') - new Date(isoA + 'T00:00:00')) / 86400000);
}

// Groups set rows ({ date, weight, reps, ... }) into sessions sorted by date.
export function groupByDate(rows) {
  const map = new Map();
  for (const r of rows ?? []) {
    if (!map.has(r.date)) map.set(r.date, []);
    map.get(r.date).push(r);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([date, sets]) => ({ date, sets: sets.sort((a, b) => a.setIndex - b.setIndex) }));
}

// Guide: "if after one month you still lift the same kg and reps on the same
// exercise, it is no use". True when the best set of the latest session is no
// better than the best set of a session at least 28 days earlier.
export function isStagnant(sessions, today) {
  const done = (sessions ?? []).filter((s) => bestSet(s.sets));
  if (done.length < 3) return false;
  const latest = done.at(-1);
  if (today && daysBetween(latest.date, today) > 14) return false; // not training it lately
  const old = [...done].reverse().find((s) => daysBetween(s.date, latest.date) >= STAGNATION_DAYS);
  if (!old) return false;
  const a = bestSet(old.sets);
  const b = bestSet(latest.sets);
  return b.weight < a.weight || (b.weight === a.weight && b.reps <= a.reps);
}

// Plates to load on EACH side of the bar for a total weight. Greedy works for
// standard gym plate sets. Returns { plates: [kg...], remainder } where
// remainder > 0 means the total can't be matched exactly with these plates.
export const PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];

export function platesPerSide(total, bar, plates = PLATES_KG) {
  if (!Number.isFinite(total) || total < bar) return null;
  let side = Math.round(((total - bar) / 2) * 100) / 100;
  const out = [];
  for (const p of plates) {
    while (side >= p - 1e-9) {
      out.push(p);
      side = Math.round((side - p) * 100) / 100;
    }
  }
  return { plates: out, remainder: side };
}
