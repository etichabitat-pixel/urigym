// Long-term strength goals ("fites"), kept in the program store so they stay
// stable between visits. The maths lives in js/data/coach.js.
import { get, put, getAll } from '../db.js';
import { WORKOUTS } from '../data/workouts.js';
import { refreshGoals, GOAL_LIFTS, goalProgress, trainingSessions } from '../data/coach.js';
import { getExerciseById } from '../data/exercises.js';
import { todayIso } from '../utils/date.js';

const KEY = 'strengthGoals';

export function gymRepsFor(exerciseId) {
  for (const letter of Object.keys(WORKOUTS)) {
    const item = WORKOUTS[letter].gym.find((i) => i.exerciseId === exerciseId);
    if (item) return item.reps;
  }
  return null;
}

export async function loadGoals() {
  const rows = await getAll('setLog');
  const byId = {};
  for (const r of rows) {
    if (!GOAL_LIFTS.includes(r.exerciseId)) continue;
    (byId[r.exerciseId] ??= []).push(r);
  }
  const stored = await get('program', KEY);
  const { state, newlyAchieved } = refreshGoals(stored, byId, gymRepsFor, todayIso());
  if (JSON.stringify(state) !== JSON.stringify({ goals: stored?.goals ?? {}, achieved: stored?.achieved ?? [] })) {
    await put('program', { id: KEY, ...state });
  }
  const list = [];
  for (const [logId, entry] of Object.entries(state.goals)) {
    const sessions = trainingSessions(byId[logId] ?? []);
    for (const kind of ['short', 'long']) {
      const goal = entry?.[kind];
      if (!goal) continue;
      list.push({ ...goal, name: getExerciseById(logId)?.name ?? logId, progress: goalProgress(goal, sessions) });
    }
  }
  return { list, achieved: state.achieved, newlyAchieved };
}
