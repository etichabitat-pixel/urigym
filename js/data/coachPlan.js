// Coach meal plan ("urigym-meal-plan" file loaded from Config). The plan
// itself is private and never part of the app code: this module only knows
// how to read it. Pure functions, tested with node.
import { mondayIso } from './weightStats.js';

const WEEKDAYS = ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'];

export function validatePlan(p) {
  if (!p || p.format !== 'urigym-meal-plan') throw new Error("Aquest fitxer no és un pla de nutrició d'URIGYM.");
  if (p.version !== 1) throw new Error('Aquest pla és d\'una versió que l\'app encara no entén.');
  if (!Array.isArray(p.slots) || p.slots.length === 0) throw new Error('El pla no té menjades.');
  for (const s of p.slots) {
    if (!s.id || !s.label || !Array.isArray(s.options) || s.options.length === 0) throw new Error('El pla té una menjada malmesa.');
    for (const o of s.options) {
      if (!o.id || !o.title || !Array.isArray(o.items)) throw new Error(`Opció malmesa a «${s.label}».`);
    }
  }
  return p;
}

export function weekdayNumber(iso) {
  const d = new Date(iso + 'T00:00:00').getDay();
  return d === 0 ? 7 : d; // 1 = Monday … 7 = Sunday
}

export function weekdayShort(iso) {
  return WEEKDAYS[weekdayNumber(iso) - 1];
}

export function weekDates(anyIso) {
  const start = new Date(mondayIso(anyIso) + 'T00:00:00');
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
}

function allOptions(plan) {
  return [...plan.slots.flatMap((s) => s.options.map((o) => ({ o, slot: s }))), ...(plan.familyDishes?.options ?? []).map((o) => ({ o, slot: null }))];
}

export function findOption(plan, id) {
  return allOptions(plan).find((x) => x.o.id === id) ?? null;
}

// Options offered for a slot: its own week, plus the family dishes for
// lunch and dinner.
export function slotOptions(plan, slotId) {
  const slot = plan.slots.find((s) => s.id === slotId);
  if (!slot) return [];
  const fam = slotId === 'mid' ? [] : (plan.familyDishes?.options ?? []);
  return [...slot.options, ...fam];
}

export function defaultOptionId(plan, slotId, iso) {
  const slot = plan.slots.find((s) => s.id === slotId);
  const n = weekdayNumber(iso);
  return (slot.options.find((o) => o.day === n) ?? slot.options[(n - 1) % slot.options.length]).id;
}

// --- Exchanges ---------------------------------------------------------

export function exchangeGroup(plan, name) {
  for (const [group, list] of Object.entries(plan.exchanges ?? {})) {
    const entry = list.find((e) => e.n === name);
    if (entry) return { group, entry, list };
  }
  return null;
}

// Can this plan item be exchanged? Its amount has to be in the table's unit.
export function exchangeable(plan, item) {
  const ex = exchangeGroup(plan, item.n);
  if (!ex) return false;
  return ex.entry.unit === 'u' ? item.u > 0 : item.g > 0;
}

function amountOf(item) {
  return item.u !== undefined ? { value: item.u, unit: 'u' } : item.g !== undefined ? { value: item.g, unit: 'g' } : null;
}

// Equivalent amount of `toName` for an item of `fromName`.
// q values are equal portions; eggs are counted in units (q = 2 eggs).
export function exchangeAmount(plan, fromName, amount, toName) {
  const from = exchangeGroup(plan, fromName);
  const to = exchangeGroup(plan, toName);
  if (!from || !to || from.group !== to.group || !(amount > 0)) return null;
  // The amount must be in the unit the table uses (1 fruit ≠ 1 g of fruit).
  if (!exchangeable(plan, { n: fromName, ...(from.entry.unit === 'u' ? { u: amount } : { g: amount }) })) return null;
  const portions = amount / from.entry.q;
  const raw = portions * to.entry.q;
  if (to.entry.unit === 'u') return { u: Math.max(0.5, Math.round(raw * 2) / 2) };
  return { g: Math.round(raw) };
}

// Cooked weight from raw (and back). Returns null when the plan has no
// factor for that food.
export function cookedWeights(plan, name, rawG) {
  const row = (plan.cooked ?? []).find((c) => c.n === name);
  if (!row || !(rawG > 0)) return null;
  const out = {};
  if (row.planxa) out.planxa = Math.round((rawG * row.planxa) / 100);
  if (row.bullit) out.bullit = Math.round((rawG * row.bullit) / 100);
  return out;
}

export function rawFromCooked(plan, name, cookedG, method) {
  const row = (plan.cooked ?? []).find((c) => c.n === name);
  const f = row?.[method];
  if (!f || !(cookedG > 0)) return null;
  return Math.round((cookedG * 100) / f);
}

// --- A day -------------------------------------------------------------

// log: { date, slots: { [slotId]: { opt, status: 'fet'|'lliure'|null, swaps: { [idx]: { n, g|u } } } } }
export function resolveDay(plan, iso, log) {
  return plan.slots.map((slot) => {
    const entry = log?.slots?.[slot.id] ?? {};
    const optionId = entry.opt && findOption(plan, entry.opt) ? entry.opt : defaultOptionId(plan, slot.id, iso);
    const { o: option, slot: origin } = findOption(plan, optionId);
    const isFamily = !origin;
    let items = option.items.map((it, idx) => {
      const sw = entry.swaps?.[idx];
      return sw ? { ...it, ...sw, note: undefined, swappedFrom: it.n, idx } : { ...it, idx };
    });
    let extra = false;
    if (isFamily && slot.id === 'lunch' && plan.familyDishes?.lunchExtra) {
      items = [...items, ...plan.familyDishes.lunchExtra.map((it) => ({ ...it, extra: true }))];
      extra = true;
    }
    const kcal = option.kcal ?? origin?.kcal ?? slot.kcal ?? null;
    return {
      slot,
      optionId,
      option,
      isFamily,
      movedFrom: origin && origin.id !== slot.id ? origin : null,
      items,
      kcal: kcal && extra ? kcal + 150 : kcal,
      status: entry.status ?? null,
      changed: !!entry.opt && entry.opt !== defaultOptionId(plan, slot.id, iso),
    };
  });
}

export function dayComplete(resolved) {
  return resolved.every((m) => m.status === 'fet' || m.status === 'lliure');
}

// Week summary: days fully followed, free meals used.
export function weekSummary(plan, logsByDate, anyIso, todayIso) {
  const dates = weekDates(anyIso);
  let daysDone = 0;
  let freeMeals = 0;
  let mealsDone = 0;
  for (const d of dates) {
    const day = resolveDay(plan, d, logsByDate[d]);
    if (dayComplete(day)) daysDone += 1;
    freeMeals += day.filter((m) => m.status === 'lliure').length;
    mealsDone += day.filter((m) => m.status === 'fet').length;
  }
  const daysElapsed = dates.filter((d) => d <= todayIso).length;
  return { daysDone, daysElapsed, freeMeals, mealsDone };
}

// --- Shopping ------------------------------------------------------------

const CAT_ORDER = ['Proteïnes', 'Làctics', 'Hidrats', 'Llegums', 'Fruita i verdura', 'Greixos', 'Altres'];

// Shopping list for the week containing anyIso, using each day's chosen
// options and swaps. Free-meal slots are left out. From `fromIso` on only
// (to shop for the rest of the week).
export function weekShopping(plan, logsByDate, anyIso, fromIso = null) {
  const totals = new Map();
  for (const d of weekDates(anyIso)) {
    if (fromIso && d < fromIso) continue;
    for (const m of resolveDay(plan, d, logsByDate[d])) {
      if (m.status === 'lliure') continue;
      for (const it of m.items) {
        const key = it.n;
        const row = totals.get(key) ?? { n: it.n, g: 0, u: 0, ml: 0 };
        if (it.g) row.g += it.g;
        if (it.u) row.u += it.u;
        if (it.ml) row.ml += it.ml;
        totals.set(key, row);
      }
    }
  }
  const cats = plan.categories ?? {};
  const groups = new Map();
  for (const row of totals.values()) {
    const cat = cats[row.n] ?? (row.g || row.u || row.ml ? 'Altres' : 'Fruita i verdura');
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(row);
  }
  return CAT_ORDER.filter((c) => groups.has(c)).map((cat) => ({
    cat,
    items: groups.get(cat).sort((a, b) => a.n.localeCompare(b.n, 'ca')),
  }));
}

export function amountText(it) {
  const parts = [];
  if (it.g) parts.push(it.g >= 1000 ? `${String(Math.round(it.g / 100) / 10).replace('.', ',')} kg` : `${Math.round(it.g)} g`);
  if (it.u) parts.push(it.n === 'Ous' ? `${String(it.u).replace('.', ',')} ${it.u === 1 ? 'ou' : 'ous'}` : `${String(it.u).replace('.', ',')} u.`);
  if (it.ml) parts.push(`${it.ml} ml`);
  return parts.join(' + ');
}

export { amountOf };
