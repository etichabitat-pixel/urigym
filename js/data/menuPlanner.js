// Builds a varied, seasonal Mediterranean menu from the recipe library.
// Pure and deterministic for a given seed (so "another one" gives a new
// menu and tests are repeatable).
import { recipesFor, getRecipe, seasonOf } from './recipes.js';
import { familySlots } from './coachPlan.js';

export { familySlots };

// Weekly balance for the 14 main meals (lunch + dinner), Mediterranean
// guidelines: fish 3–4×, legumes 3×, red meat ≤2×, eggs ≤2×.
const MAIN_RULES = { fish: { min: 4 }, blau: { min: 1 }, llegum: { min: 3 }, vermella: { max: 2 }, au: { max: 4 }, ou: { max: 2 } };

const groupOf = (tag) => (tag === 'peix' || tag === 'blau' || tag === 'marisc' ? 'fish' : tag);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


function counts(chosen) {
  const c = { fish: 0, blau: 0, llegum: 0, vermella: 0, au: 0, ou: 0, marisc: 0, lactic: 0 };
  for (const r of chosen) {
    if (!r || r.slot === 'mid') continue;
    c[groupOf(r.tag)] = (c[groupOf(r.tag)] ?? 0) + 1;
    if (r.tag === 'blau') c.blau += 1;
  }
  return c;
}

/**
 * @param {object} o
 * @param {string[]} o.weekDates      the 7 dates of the week
 * @param {string[]} o.fillDates      dates to (re)generate
 * @param {string[]} [o.slots]        slots to fill (default all three)
 * @param {Set<string>} o.kidsDates   dates with the children
 * @param {object} o.keep             { date: { slot: optionId } } meals that stay
 * @param {Set<string>} [o.avoid]     recipe ids to avoid (e.g. last week's)
 * @param {number} o.seed
 * @returns {object} { date: { slot: recipeId } }
 */
export function planMenu({ weekDates, fillDates, slots = ['mid', 'lunch', 'dinner'], kidsDates = new Set(), keep = {}, avoid = new Set(), seed = 1 }) {
  const rand = rng(seed);
  const season = seasonOf(fillDates[0] ?? weekDates[0]);
  const used = new Set();
  const chosen = [];
  const bySlotDate = {};
  for (const d of weekDates) {
    for (const [slot, id] of Object.entries(keep[d] ?? {})) {
      const r = getRecipe(id);
      used.add(id);
      if (r) chosen.push(r);
      (bySlotDate[d] ??= {})[slot] = r ?? { id, tag: null, slot };
    }
  }
  const scale = (fillDates.length * slots.filter((s) => s !== 'mid').length + chosen.filter((r) => r.slot !== 'mid').length) / 14;
  const out = {};

  for (const date of fillDates) {
    for (const slot of slots) {
      if (keep[date]?.[slot]) continue;
      const needFamily = kidsDates.has(date) && familySlots(date).includes(slot);
      let pool = recipesFor(slot, season).filter((r) => !used.has(r.id) && (!needFamily || r.family));
      if (pool.length === 0) pool = recipesFor(slot, season).filter((r) => !needFamily || r.family);
      if (pool.length === 0) pool = recipesFor(slot, null);
      const c = counts(chosen);
      const other = slot === 'lunch' ? bySlotDate[date]?.dinner : slot === 'dinner' ? bySlotDate[date]?.lunch : null;
      const prevDate = weekDates[weekDates.indexOf(date) - 1];
      const prev = prevDate ? bySlotDate[prevDate]?.[slot] : null;
      let best = null;
      let bestScore = -Infinity;
      for (const r of pool) {
        const g = groupOf(r.tag);
        let score = rand() * 1.5;
        if (slot !== 'mid') {
          const rule = MAIN_RULES[g];
          if (rule?.min && c[g] < Math.ceil(rule.min * scale)) score += 3;
          if (r.tag === 'blau' && c.blau < Math.ceil(MAIN_RULES.blau.min * scale)) score += 2;
          if (rule?.max !== undefined && c[g] >= Math.max(1, Math.floor(rule.max * scale + 0.5))) score -= 6;
          if (other && groupOf(other.tag) === g) score -= 3;
        }
        if (prev && prev.tag === r.tag) score -= 1.5;
        if (avoid.has(r.id)) score -= 1.2;
        if (score > bestScore) { bestScore = score; best = r; }
      }
      used.add(best.id);
      chosen.push(best);
      (bySlotDate[date] ??= {})[slot] = best;
      (out[date] ??= {})[slot] = best.id;
    }
  }
  return out;
}

// Quick check used by the UI: how the week's main meals are balanced.
export function weekBalance(recipeIds) {
  const c = counts(recipeIds.map(getRecipe).filter(Boolean));
  return { fish: c.fish, blau: c.blau, llegum: c.llegum, vermella: c.vermella, au: c.au, ou: c.ou };
}
