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

// Rounds to the nearest 0.5 kg, which every gym can load.
function roundKg(kg) {
  return Math.max(0, Math.round(kg * 2) / 2);
}

function isComplete(set) {
  return set && Number.isFinite(set.weight) && Number.isFinite(set.reps) && set.reps > 0;
}

// Given the sets of the most recent previous session of one exercise and its
// target range, returns what to do today:
//   { action: 'increase' | 'decrease' | 'hold' | 'none', weight, message }
// Rules (guide §3):
//  - every set reached the top of the range → add load. Easy sets (RPE ≤ 7)
//    get +2.5 kg, hard ones (RPE 8–10, or RPE not noted) get +1 kg.
//  - any set fell short of the bottom of the range → lower the load.
//  - otherwise keep the load and aim for one more rep per set.
export function suggestNextLoad(lastSets, range) {
  if (!range || range.unit !== 'reps') return { action: 'none', weight: null, message: '' };
  const sets = (lastSets ?? []).filter(isComplete);
  if (sets.length === 0) {
    return { action: 'none', weight: null, message: 'Primer dia: tria el pes més alt que et deixi fer les repeticions amb bona tècnica i un esforç de 7–10.' };
  }
  const topWeight = Math.max(...sets.map((s) => s.weight));
  const working = sets.filter((s) => s.weight === topWeight);

  if (working.some((s) => s.reps < range.min)) {
    const weight = roundKg(topWeight - Math.max(2.5, topWeight * 0.1));
    return { action: 'decrease', weight, message: `No vas arribar a ${range.min} reps amb ${fmtKg(topWeight)} kg. Baixa a ${fmtKg(weight)} kg.` };
  }

  if (working.every((s) => s.reps >= range.max)) {
    const rpes = working.map((s) => s.rpe).filter(Number.isFinite);
    const easy = rpes.length > 0 && Math.max(...rpes) <= 7;
    const step = easy ? 2.5 : 1;
    const weight = roundKg(topWeight + step);
    return { action: 'increase', weight, message: `Vas fer ${range.max} reps a totes les sèries. Puja a ${fmtKg(weight)} kg (+${fmtKg(step)} kg).` };
  }

  return { action: 'hold', weight: topWeight, message: `Mantén ${fmtKg(topWeight)} kg i intenta fer 1 repetició més a cada sèrie.` };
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
