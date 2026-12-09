// Training coach: per-set targets, progression, deload weeks and long-term
// goals. Pure functions only (no DOM, no IndexedDB) so they can be tested
// with node.
//
// Method (chosen by the user: fat loss + strength, cautious with joints):
//  - Double progression inside the rep range of each exercise. First add one
//    rep per set; when every working set reaches the top of the range with an
//    effort of RPE 8 or less, add one load step and go back to the bottom of
//    the range.
//  - A set below the bottom of the range → ~10 % less load next time.
//  - Every 6th week of the 12-week cycle is a lighter week (deload): one set
//    less, ~10 % less load, effort 6–7. Deload sessions never drive progress.
//  - Goals at 4 and 12 weeks for the main lifts, from the current estimated
//    one-rep max (+5 % and +12 %), expressed as kg × reps at the top of the
//    range. When one is reached the next one is set from the new level.
import { parseRepRange, groupByDate, fmtKg } from './progression.js';
import { estimate1RM } from './strengthStats.js';

export const RPE_INCREASE_MAX = 8;
export const DELOAD_WEEKS = [6, 12];

// Smallest sensible jump per exercise. Dumbbells usually go 2 kg at a time,
// lateral raises are light enough that 1 kg is already a lot.
const LOAD_STEP = {
  lateralRaise: 1,
  dbOverheadPress: 2,
  inclineDbPress: 2,
  reverseLunge: 2,
  farmerCarry: 2,
};

export function loadStepFor(logId) {
  return LOAD_STEP[baseId(logId)] ?? 2.5;
}

// Lifts that get long-term goals (big, measurable, loaded).
export const GOAL_LIFTS = [
  'squat', 'benchPress', 'deadlift', 'seatedCableRow',
  'latPulldownOrAssistedPullup', 'hipThrust', 'inclineDbPress', 'dbOverheadPress',
];

export function baseId(logId) {
  return String(logId).split('__')[0];
}

export function isDeloadWeek(status) {
  return Boolean(status) && DELOAD_WEEKS.includes(status.week);
}

function roundTo(x, step) {
  return Math.round(x / step) * step;
}

function floorTo(x, step) {
  return Math.floor(x / step + 1e-9) * step;
}

function isComplete(s) {
  return s && Number.isFinite(s.weight) && Number.isFinite(s.reps) && s.reps > 0;
}

// Sessions of one log id that count for progression (no deload sessions).
export function trainingSessions(rows, beforeIso) {
  return groupByDate((rows ?? []).filter((r) => !r.deload && (!beforeIso || r.date < beforeIso)))
    .map((s) => ({ date: s.date, sets: s.sets.filter(isComplete) }))
    .filter((s) => s.sets.length > 0);
}

function fill(setCount, fn) {
  return Array.from({ length: setCount }, (_, i) => fn(i));
}

// Today's targets for one exercise.
//   lastSets: the sets of the latest non-deload session (or empty).
//   returns { action, sets: [{ weight, reps }], headline, why, unit }
//     action: 'new' | 'increase' | 'reps' | 'consolidate' | 'decrease' |
//             'deload' | 'harder' | 'time'
//     weight null = the person has to find it (first time).
export function prescribe({ lastSets, repsText, setCount, step = 2.5, deload = false }) {
  const range = parseRepRange(repsText);
  const unit = range?.unit ?? 'reps';
  const sets = (lastSets ?? []).filter(isComplete);
  const top = sets.length ? Math.max(...sets.map((s) => s.weight)) : null;
  const working = sets.filter((s) => s.weight === top);
  const unitTxt = unit === 's' ? 's' : unit === 'm' ? 'm' : 'reps';

  if (!range) {
    return { action: 'new', unit, sets: fill(setCount, () => ({ weight: top, reps: null })), headline: '', why: '' };
  }

  if (sets.length === 0) {
    const reps = Math.min(range.max, range.min + 2);
    return {
      action: 'new',
      unit,
      sets: fill(setCount, () => ({ weight: null, reps: unit === 'reps' ? reps : range.min })),
      headline: unit === 'reps' ? 'Troba el teu pes' : `${range.min} ${unitTxt}`,
      why: unit === 'reps'
        ? `Primer dia: tria el pes més alt que et deixi fer ${reps} repeticions netes amb un esforç de 7–8 (et quedarien 2–3 reps).`
        : 'Primer dia: comença pel mínim del rang amb bona tècnica.',
    };
  }

  if (deload) {
    const weight = top > 0 ? Math.max(0, floorTo(top * 0.9, step)) : top;
    return {
      action: 'deload',
      unit,
      sets: fill(setCount, () => ({ weight, reps: range.min })),
      headline: top > 0 ? `${range.min} ${unitTxt} · ${fmtKg(weight)} kg` : `${range.min} ${unitTxt}`,
      why: 'Setmana suau: una mica menys de pes i esforç 6–7. El cos assimila el que has guanyat i tornes més fort la setmana que ve.',
    };
  }

  // Time or distance work (planks, carries).
  if (unit !== 'reps') {
    const best = Math.max(...working.map((s) => s.reps));
    if (best >= range.max) {
      if (top > 0) {
        const weight = top + step;
        return {
          action: 'increase', unit,
          sets: fill(setCount, () => ({ weight, reps: range.min })),
          headline: `${range.min} ${unitTxt} · ${fmtKg(weight)} kg`,
          why: `Ja arribes a ${range.max} ${unitTxt}. Puja ${fmtKg(step)} kg i torna a ${range.min} ${unitTxt}.`,
        };
      }
      return {
        action: 'harder', unit,
        sets: fill(setCount, () => ({ weight: top, reps: range.max })),
        headline: `${range.max} ${unitTxt}`,
        why: `Ja aguantes ${range.max} ${unitTxt}: passa a la versió més difícil de l'exercici.`,
      };
    }
    const plus = unit === 's' ? 5 : 5;
    const reps = Math.min(range.max, Math.max(range.min, best + plus));
    return {
      action: 'time', unit,
      sets: fill(setCount, () => ({ weight: top, reps })),
      headline: top > 0 ? `${reps} ${unitTxt} · ${fmtKg(top)} kg` : `${reps} ${unitTxt}`,
      why: `L'última vegada: ${best} ${unitTxt}. Avui intenta'n ${reps}.`,
    };
  }

  const short = working.some((s) => s.reps < range.min);
  const atTop = working.length > 0 && working.every((s) => s.reps >= range.max);
  const lastByIndex = (i) => sets.find((s) => s.setIndex === i) ?? working.at(-1);

  if (top === 0) {
    // Bodyweight: more reps, then a harder version.
    if (atTop) {
      return {
        action: 'harder', unit,
        sets: fill(setCount, () => ({ weight: 0, reps: range.max })),
        headline: `${range.max} reps`,
        why: `Ja fas ${range.max} repeticions sense pes: passa a la versió més difícil o afegeix-hi una motxilla.`,
      };
    }
    const reps = fill(setCount, (i) => Math.min(range.max, Math.max(range.min, (lastByIndex(i)?.reps ?? range.min) + 1)));
    return {
      action: 'reps', unit,
      sets: reps.map((r) => ({ weight: 0, reps: r })),
      headline: `${Math.max(...reps)} reps`,
      why: 'Una repetició més a cada sèrie que l\'última vegada.',
    };
  }

  if (short) {
    const weight = Math.max(0, floorTo(top - Math.max(step, top * 0.1), step));
    return {
      action: 'decrease', unit,
      sets: fill(setCount, () => ({ weight, reps: range.min })),
      headline: `${range.min} reps · ${fmtKg(weight)} kg`,
      why: `L'última vegada no vas arribar a ${range.min} repeticions amb ${fmtKg(top)} kg. Baixem a ${fmtKg(weight)} kg i construïm des d'aquí.`,
    };
  }

  if (atTop) {
    const noted = working.filter((s) => Number.isFinite(s.rpe));
    const hard = noted.some((s) => s.rpe > RPE_INCREASE_MAX);
    if (!hard) {
      const weight = top + step;
      return {
        action: 'increase', unit,
        sets: fill(setCount, () => ({ weight, reps: range.min })),
        headline: `${range.min} reps · ${fmtKg(weight)} kg`,
        why: `Objectiu aconseguit: ${range.max} repeticions a totes les sèries amb ${fmtKg(top)} kg. Puja ${fmtKg(step)} kg i torna a ${range.min} repeticions.`,
      };
    }
    return {
      action: 'consolidate', unit,
      sets: fill(setCount, () => ({ weight: top, reps: range.max })),
      headline: `${range.max} reps · ${fmtKg(top)} kg`,
      why: `Vas arribar a ${range.max} repeticions, però amb esforç 9–10. Repeteix-ho; quan et costi 8 o menys, pugem pes.`,
    };
  }

  const reps = fill(setCount, (i) => Math.min(range.max, Math.max(range.min, (lastByIndex(i)?.reps ?? range.min) + 1)));
  return {
    action: 'reps', unit,
    sets: reps.map((r) => ({ weight: top, reps: r })),
    headline: `${Math.max(...reps)} reps · ${fmtKg(top)} kg`,
    why: `Mateix pes (${fmtKg(top)} kg), una repetició més a cada sèrie. Quan arribis a ${range.max} a totes, pujarem pes.`,
  };
}

// During the session: after saving set i, what should the next set be?
// Only lowers the load when a set fell short; never raises it mid-session.
export function adjustNextSet(target, done, repsText, step = 2.5) {
  const range = parseRepRange(repsText);
  if (!range || range.unit !== 'reps' || !target) return { ...target, note: '' };
  if (done.reps < range.min && done.weight > 0) {
    const weight = Math.max(0, floorTo(done.weight - step, step));
    return { weight, reps: range.min, note: `No has arribat a ${range.min}: baixa a ${fmtKg(weight)} kg en aquesta sèrie.` };
  }
  if (done.weight != null && target.weight == null) return { ...target, weight: done.weight, note: '' };
  return { ...target, note: '' };
}

// Short label for the action badges.
export const ACTION_LABEL = {
  new: 'Nou',
  increase: 'Puja pes',
  reps: '+1 rep',
  consolidate: 'Consolida',
  decrease: 'Baixa pes',
  deload: 'Suau',
  harder: 'Més difícil',
  time: 'Més temps',
};

// ---------- Long-term goals ----------

function bestE1RM(sets) {
  return Math.max(0, ...sets.map((s) => estimate1RM(s.weight, s.reps)));
}

function addDaysIso(iso, days) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const GOAL_KINDS = {
  short: { weeks: 4, gain: 0.05 },
  long: { weeks: 12, gain: 0.12 },
};

// A goal as kg × reps at the top of the range, at least one step above the
// current working load.
export function makeGoal({ logId, kind, sessions, repsText, todayIso }) {
  const range = parseRepRange(repsText);
  if (!range || range.unit !== 'reps') return null;
  const recent = sessions.slice(-3).flatMap((s) => s.sets).filter((s) => s.weight > 0);
  if (recent.length === 0) return null;
  const step = loadStepFor(logId);
  const base = bestE1RM(recent);
  const topNow = Math.max(...recent.map((s) => s.weight));
  const { weeks, gain } = GOAL_KINDS[kind];
  const targetE1 = base * (1 + gain);
  const reps = range.max;
  let weight = roundTo(targetE1 / (1 + reps / 30), step);
  const minWeight = topNow + (kind === 'long' ? 2 * step : step);
  if (weight < minWeight) weight = minWeight;
  return {
    logId,
    kind,
    weight,
    reps,
    baseE1RM: base,
    targetE1RM: estimate1RM(weight, reps),
    setOn: todayIso,
    due: addDaysIso(todayIso, weeks * 7),
  };
}

export function goalReached(goal, sets) {
  return sets.some((s) => s.weight >= goal.weight && s.reps >= goal.reps);
}

// 0..1 of the way from where the goal was set to the goal itself.
export function goalProgress(goal, sessions) {
  const since = sessions.filter((s) => s.date >= goal.setOn).flatMap((s) => s.sets);
  if (goalReached(goal, since)) return 1;
  const now = since.length ? bestE1RM(since) : goal.baseE1RM;
  const span = goal.targetE1RM - goal.baseE1RM;
  if (span <= 0) return 0;
  return Math.max(0, Math.min(0.99, (now - goal.baseE1RM) / span));
}

// Keeps the stored goals up to date.
//   stored: { goals: { [logId]: { short, long } }, achieved: [...] }
//   setsByLogId: { [logId]: set rows }
//   repsFor: logId → reps text of the exercise in the gym template
// Returns { state, newlyAchieved: [goal + { date }] }.
export function refreshGoals(stored, setsByLogId, repsFor, todayIso) {
  const state = {
    goals: { ...(stored?.goals ?? {}) },
    achieved: [...(stored?.achieved ?? [])],
  };
  const newlyAchieved = [];
  for (const logId of GOAL_LIFTS) {
    const repsText = repsFor(logId);
    const sessions = trainingSessions(setsByLogId[logId] ?? [], null);
    const loaded = sessions.filter((s) => s.sets.some((x) => x.weight > 0));
    if (loaded.length < 2) continue;
    const entry = { ...(state.goals[logId] ?? {}) };
    for (const kind of Object.keys(GOAL_KINDS)) {
      const goal = entry[kind];
      if (goal) {
        const hit = sessions.filter((s) => s.date >= goal.setOn).find((s) => goalReached(goal, s.sets));
        if (hit) {
          const done = { ...goal, date: hit.date };
          state.achieved.push(done);
          newlyAchieved.push(done);
          entry[kind] = makeGoal({ logId, kind, sessions, repsText, todayIso });
          continue;
        }
        // Long overdue: reset from today's level so the goal stays realistic.
        if (addDaysIso(goal.due, 21) < todayIso) {
          entry[kind] = makeGoal({ logId, kind, sessions, repsText, todayIso });
        }
        continue;
      }
      entry[kind] = makeGoal({ logId, kind, sessions, repsText, todayIso });
    }
    state.goals[logId] = entry;
  }
  return { state, newlyAchieved };
}

// ---------- Session summary ----------

// Records: today's best estimated 1RM above every previous session's
// (loaded work), or more reps than ever (bodyweight / timed work).
export function sessionRecords(todayRowsByLogId, historyByLogId, todayIso) {
  const out = [];
  for (const [logId, today] of Object.entries(todayRowsByLogId)) {
    const prev = (historyByLogId[logId] ?? []).filter((r) => r.date < todayIso && r.reps > 0);
    if (prev.length === 0 || today.length === 0) continue;
    const loaded = today.some((s) => s.weight > 0);
    if (loaded) {
      const now = bestE1RM(today);
      const before = bestE1RM(prev);
      if (now > before) out.push({ logId, kind: 'e1rm', value: now, before });
    } else {
      const now = Math.max(...today.map((s) => s.reps));
      const before = Math.max(...prev.map((s) => s.reps));
      if (now > before) out.push({ logId, kind: 'reps', value: now, before });
    }
  }
  return out;
}

export function sessionVolume(rows) {
  return Math.round(rows.reduce((t, r) => t + (r.weight || 0) * (r.reps || 0), 0));
}

// Rest between sets: heavier, low-rep work rests longer.
export function restSecondsFor(repsText) {
  const range = parseRepRange(repsText);
  if (!range || range.unit !== 'reps') return 60;
  if (range.min <= 6) return 150;
  if (range.min >= 12) return 60;
  return 90;
}
