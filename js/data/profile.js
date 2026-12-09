import { get, getAll, put, del } from '../db.js';

export function calculateBMR({ weightKg, heightCm, age }) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
}

export function calculateTargets({ weightKg, heightCm, age, activityMultiplier = 1.375, deficitKcal = 300 }) {
  const bmr = calculateBMR({ weightKg, heightCm, age });
  const maintenance = bmr * activityMultiplier;
  const targetKcal = Math.round(maintenance - deficitKcal);
  const proteinG = Math.round(weightKg * 1.9);
  const proteinKcal = proteinG * 4;
  const fatG = Math.round((targetKcal * 0.25) / 9);
  const fatKcal = fatG * 9;
  const carbsG = Math.max(Math.round((targetKcal - proteinKcal - fatKcal) / 4), 0);
  return {
    bmr: Math.round(bmr),
    maintenanceKcal: Math.round(maintenance),
    targetKcal,
    proteinG,
    fatG,
    carbsG,
  };
}

export const DEFAULT_PROFILE = {
  id: 'main',
  age: 47,
  heightCm: 171,
  weightKg: 78,
  activityMultiplier: 1.375,
  phase: 'perdua',
  goalWeightKg: null,
  kidsAges: [],
};

// "12, 9" → [12, 9]
export function parseKidsAges(text) {
  return String(text ?? '').split(/[^0-9]+/).map(Number).filter((n) => n > 0 && n < 19).slice(0, 8);
}

export async function saveKidsAges(ages) {
  const current = (await get('profile', 'main')) ?? { ...DEFAULT_PROFILE };
  await put('profile', { ...current, id: 'main', kidsAges: ages, updatedAt: new Date().toISOString() });
}

export async function seedProfileIfMissing() {
  const existing = await get('profile', 'main');
  if (existing) return existing;
  const seeded = { ...DEFAULT_PROFILE, updatedAt: new Date().toISOString() };
  await put('profile', seeded);
  return seeded;
}

// How active the week is, for the maintenance-calorie estimate.
export const ACTIVITY_OPTIONS = [
  { value: 1.2, label: 'Sedentari', help: 'Feina asseguda i gairebé sense entrenar' },
  { value: 1.375, label: 'Lleuger', help: 'Feina asseguda i 3–5 entrenaments curts a la setmana' },
  { value: 1.55, label: 'Moderat', help: '3–5 entrenaments i 10.000 passos cada dia' },
  { value: 1.725, label: 'Alt', help: 'Feina física o entrenaments intensos gairebé cada dia' },
];

// The coach's three-phase path (pèrdua de greix → recomposició → manteniment).
export const PHASE_OPTIONS = [
  { id: 'perdua', label: 'Pèrdua de greix', deficitKcal: 300, help: 'Menges una mica menys del que gastes per perdre greix sense perdre múscul.' },
  { id: 'recomposicio', label: 'Recomposició', deficitKcal: 0, help: 'Menges el que gastes, amb molta proteïna, per guanyar múscul i perdre greix a poc a poc.' },
  { id: 'manteniment', label: 'Manteniment', deficitKcal: 0, help: 'Menges el que gastes per mantenir el pes i la forma.' },
];

export function phaseById(id) {
  return PHASE_OPTIONS.find((p) => p.id === id) ?? PHASE_OPTIONS[0];
}

// Profile with the weight taken from the latest weigh-in (single source of
// truth) and the calorie deficit taken from the chosen phase.
export async function getCurrentProfile() {
  const stored = (await get('profile', 'main')) ?? DEFAULT_PROFILE;
  const rows = await getAll('weightLog');
  const latest = rows
    .filter((r) => r && r.date && Number.isFinite(r.weight) && r.weight > 0)
    .sort((a, b) => (a.date === b.date ? (a.id ?? -1) - (b.id ?? -1) : a.date < b.date ? -1 : 1))
    .at(-1);
  const phase = phaseById(stored.phase);
  return {
    ...DEFAULT_PROFILE,
    ...stored,
    weightKg: latest ? latest.weight : stored.weightKg,
    weightDate: latest ? latest.date : null,
    phase: phase.id,
    deficitKcal: phase.deficitKcal,
  };
}

// Saves a weigh-in for `date`, replacing that day's previous one, and keeps
// the profile's weight in step.
export async function saveWeighIn(date, weight) {
  const rows = await getAll('weightLog');
  const sameDay = rows.filter((r) => r.date === date);
  const keepId = sameDay.length ? Math.max(...sameDay.map((r) => r.id)) : undefined;
  for (const r of sameDay) if (r.id !== keepId) await del('weightLog', r.id);
  await put('weightLog', { ...(keepId !== undefined ? { id: keepId } : {}), date, weight });
  const profile = (await get('profile', 'main')) ?? DEFAULT_PROFILE;
  const latest = (await getAll('weightLog')).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).at(-1);
  if (latest) await put('profile', { ...profile, weightKg: latest.weight, updatedAt: new Date().toISOString() });
}
