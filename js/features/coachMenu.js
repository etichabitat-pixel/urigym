// Diet screens when the coach plan is loaded: "Avui menjo" (the day's meals,
// done / free meal, change meal, food exchanges) and the shopping list.
import { get, put } from '../db.js';
import { todayIso } from '../utils/date.js';
import {
  resolveDay, slotOptions, weekDates, weekdayShort, weekSummary, dayComplete,
  exchangeGroup, exchangeable, exchangeAmount, cookedWeights, rawFromCooked, weekShopping, amountText,
} from '../data/coachPlan.js';
import { getSessionTypeForDate } from '../data/program.js';
import { mondayIso } from '../data/weightStats.js';

const ui = {
  date: null, // selected day (ISO)
  picking: null, // slot id whose option list is open
  exchanging: null, // `${slotId}:${idx}`
  shopFrom: 'today', // 'today' | 'week'
};

export function resetCoachMenu() {
  ui.date = null;
  ui.picking = null;
  ui.exchanging = null;
}

// "200 g Pitera de pollastre", "2 ous" (eggs carry their name in the amount).
function label(it) {
  const amount = amountText(it);
  if (it.n === 'Ous' && it.u) return { amount, name: '' };
  return { amount, name: it.n };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export async function getActivePlan() {
  return (await get('program', 'mealPlan'))?.plan ?? null;
}

async function logsForWeek(iso) {
  const rows = await Promise.all(weekDates(iso).map((d) => get('mealLog', d)));
  return Object.fromEntries(rows.filter(Boolean).map((r) => [r.date, r]));
}

async function updateLog(date, fn) {
  const row = (await get('mealLog', date)) ?? { date, slots: {} };
  row.slots = row.slots ?? {};
  fn(row);
  await put('mealLog', row);
}

function slotEntry(row, slotId) {
  row.slots[slotId] = row.slots[slotId] ?? {};
  return row.slots[slotId];
}

async function isTrainingDay(iso) {
  const main = await get('program', 'main');
  if (!main?.startDate) return null;
  const type = getSessionTypeForDate(new Date(iso + 'T00:00:00'), new Date(main.startDate + 'T00:00:00'));
  return type === 'gym' || type === 'outdoor';
}

function dayLabel(iso, today) {
  if (iso === today) return 'Avui';
  const d = new Date(iso + 'T00:00:00');
  return `${['Diumenge', 'Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres', 'Dissabte'][d.getDay()]} ${d.getDate()}`;
}

function itemLine(plan, meal, it) {
  const amount = amountText(it);
  const key = `${meal.slot.id}:${it.idx}`;
  const orig0 = it.idx !== undefined ? meal.option.items[it.idx] : null;
  const ex = orig0 && !it.extra && exchangeable(plan, orig0) ? exchangeGroup(plan, orig0.n) : null;
  const cooked = it.g ? cookedWeights(plan, it.n, it.g) : null;
  const cookedTxt = cooked ? ` · cuit ≈ ${[cooked.planxa && `${cooked.planxa} g planxa`, cooked.bullit && `${cooked.bullit} g bullit`].filter(Boolean).join(', ')}` : '';
  const open = ui.exchanging === key;
  let panel = '';
  if (open && ex) {
    const orig = meal.option.items[it.idx];
    const origAmount = orig.u ?? orig.g;
    const choices = ex.list.filter((e) => e.n !== orig.n).map((e) => {
      const a = exchangeAmount(plan, orig.n, origAmount, e.n);
      const l = a ? label({ n: e.n, ...a }) : null;
      return a ? `<button type="button" class="chip-btn" data-swap="${esc(key)}" data-swap-n="${esc(e.n)}" data-swap-g="${a.g ?? ''}" data-swap-u="${a.u ?? ''}">${esc(l.amount)} ${esc(l.name)}</button>` : '';
    }).join('');
    panel = `
      <div class="exchange-panel">
        <div class="muted-note" style="margin:0 0 6px;">Canvia ${esc(orig.n === 'Ous' ? amountText(orig) : `${amountText(orig)} de ${orig.n}`)} per:</div>
        <div class="chip-wrap">${choices}</div>
        ${it.swappedFrom ? `<button type="button" class="link-btn" data-unswap="${esc(key)}">Tornar a ${esc(orig.n)}</button>` : ''}
        <div class="muted-note">Pesos en cru. Si no quadra exacte, no passa res mentre no et passis de ${plan.exchangeMarginG ?? 20} g.</div>
      </div>`;
  }
  return `
    <li class="meal-item${it.extra ? ' extra' : ''}">
      <div style="flex:1; min-width:0;">
        ${amount ? `<strong>${esc(amount)}</strong> ` : ''}${esc(label(it).name)}${it.note ? ` <span class="muted-inline">(${esc(it.note)})</span>` : ''}
        ${it.swappedFrom ? `<span class="badge">en lloc de ${esc(it.swappedFrom)}</span>` : ''}
        ${it.extra ? '<span class="badge">per ser dinar</span>' : ''}
        ${cookedTxt ? `<div class="muted-inline">${esc(cookedTxt.slice(3))}</div>` : ''}
      </div>
      ${ex ? `<button type="button" class="icon-btn" data-exchange="${esc(key)}" aria-expanded="${open}" aria-label="Canviar ${esc(it.n)} per un altre aliment">⇄</button>` : ''}
    </li>
    ${panel}`;
}

function mealCard(plan, meal) {
  const { slot, option, status } = meal;
  const picking = ui.picking === slot.id;
  const options = slotOptions(plan, slot.id);
  const tag = (o) => (o.day ? ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'][o.day - 1] : '🏠');
  return `
    <div class="card meal-card ${status ? `is-${status}` : ''}">
      <div class="meal-head">
        <div>
          <div class="meal-slot">${esc(slot.label)}${slot.time ? ` · ${esc(slot.time)}` : ''}${meal.kcal ? ` · ≈${meal.kcal} kcal` : ''}</div>
          <div class="meal-title">${esc(option.title)}${meal.isFamily || option.family ? ' <span class="badge" title="Sopar familiar">🏠 familiar</span>' : ''}</div>
          ${meal.movedFrom ? `<div class="muted-note" style="margin:2px 0 0;">Plat de ${esc(meal.movedFrom.label.toLowerCase())}</div>` : ''}
        </div>
        ${status === 'fet' ? '<span class="badge record">Fet</span>' : status === 'lliure' ? '<span class="badge">Lliure</span>' : ''}
      </div>
      ${status === 'lliure' ? '<p class="muted-note">Àpat lliure: gaudeix-lo i torna a la rutina al següent.</p>' : `<ul class="meal-items">${meal.items.map((it) => itemLine(plan, meal, it)).join('')}</ul>`}
      <div class="meal-actions">
        <button type="button" class="${status === 'fet' ? 'primary' : 'secondary'}" data-status="${slot.id}" data-value="fet">${status === 'fet' ? '✓ Fet' : 'Marcar fet'}</button>
        <button type="button" class="secondary" data-pick="${slot.id}" aria-expanded="${picking}">Canviar</button>
        <button type="button" class="secondary" data-status="${slot.id}" data-value="lliure">${status === 'lliure' ? 'Treure lliure' : 'Lliure'}</button>
      </div>
      ${picking ? `
        <div class="option-list">
          ${options.map((o) => `
            <button type="button" class="option-row ${o.id === meal.optionId ? 'selected' : ''}" data-choose="${slot.id}" data-option="${esc(o.id)}">
              <span class="option-tag">${tag(o)}</span><span>${esc(o.title)}</span>
            </button>`).join('')}
          ${slot.id !== 'mid' && plan.familyDishes?.note ? `<p class="muted-note">🏠 ${esc(plan.familyDishes.note)}</p>` : ''}
        </div>` : ''}
    </div>`;
}

async function menuView(plan) {
  const today = todayIso();
  if (!ui.date) ui.date = today;
  const date = ui.date;
  const logs = await logsForWeek(date);
  const day = resolveDay(plan, date, logs[date]);
  const week = weekSummary(plan, logs, date, today);
  const training = await isTrainingDay(date);
  const weekIsCurrent = mondayIso(date) === mondayIso(today);
  const dates = weekDates(date);
  return `
    <div class="day-strip" role="tablist" aria-label="Dia de la setmana">
      <button type="button" class="day-nav" data-week="-1" aria-label="Setmana anterior">‹</button>
      ${dates.map((d) => {
        const done = dayComplete(resolveDay(plan, d, logs[d]));
        return `<button type="button" role="tab" class="day-chip ${d === date ? 'selected' : ''} ${d === today ? 'today' : ''}" data-day="${d}" aria-selected="${d === date}">
          <span>${weekdayShort(d)}</span><small>${Number(d.slice(8))}</small>${done ? '<i class="day-dot" aria-label="complet"></i>' : ''}</button>`;
      }).join('')}
      <button type="button" class="day-nav" data-week="1" aria-label="Setmana següent">›</button>
    </div>
    <div class="card">
      <div style="display:flex; justify-content:space-between; gap:8px; align-items:baseline;">
        <strong>${dayLabel(date, today)} · ${esc(plan.title)}</strong>
        <span class="muted-inline">≈${plan.kcal} kcal</span>
      </div>
      <p class="muted-note" style="margin:6px 0 0;">${weekIsCurrent ? 'Aquesta setmana' : 'Aquella setmana'}: <strong>${week.daysDone}/${weekIsCurrent ? week.daysElapsed : 7}</strong> dies complets · àpats lliures <strong>${week.freeMeals}/2</strong></p>
      ${training === null ? '' : `<p class="muted-note" style="margin:6px 0 0;">🍞 ${training ? 'Dia d\'entrenament: pa blanc.' : 'Dia de descans: pa integral.'}</p>`}
    </div>
    ${day.map((m) => mealCard(plan, m)).join('')}
    <button type="button" class="secondary" id="swap-ld" style="width:100%; margin-bottom:14px;">⇅ Intercanviar dinar i sopar</button>
    <details class="card">
      <summary><strong>Normes del pla</strong></summary>
      <ul class="plain-list">${(plan.rules ?? []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    </details>
    ${plan.eatingOut?.length ? `<details class="card"><summary><strong>Si menjo fora</strong></summary><ul class="plain-list">${plan.eatingOut.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details>` : ''}
  `;
}

function shopKey(iso) {
  return `urigym-shop-${mondayIso(iso)}`;
}

async function shoppingView(plan) {
  const today = todayIso();
  const date = ui.date ?? today;
  const logs = await logsForWeek(date);
  const weekIsCurrent = mondayIso(date) === mondayIso(today);
  const from = weekIsCurrent && ui.shopFrom === 'today' ? today : null;
  const groups = weekShopping(plan, logs, date, from);
  let checked = {};
  try { checked = JSON.parse(localStorage.getItem(shopKey(date)) ?? '{}'); } catch { /* ignore */ }
  const dates = weekDates(date);
  const fmt = (iso) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
  return `
    <div class="card">
      <strong>Setmana del ${fmt(dates[0])} al ${fmt(dates[6])}</strong>
      <p class="muted-note" style="margin:6px 0 0;">Amb les menjades que has triat i els canvis d'aliments. Els àpats lliures no compten.</p>
      ${weekIsCurrent ? `
        <div class="segmented" style="margin:10px 0 0;">
          <button type="button" data-shop-from="today" class="${ui.shopFrom === 'today' ? 'selected' : ''}">D'avui a diumenge</button>
          <button type="button" data-shop-from="week" class="${ui.shopFrom === 'week' ? 'selected' : ''}">Tota la setmana</button>
        </div>` : ''}
    </div>
    ${groups.map((g) => `
      <div class="card">
        <h3>${esc(g.cat)}</h3>
        ${g.items.map((it) => {
          const amt = amountText(it);
          return `<label class="checkbox-row shop-row"><input type="checkbox" data-shop="${esc(it.n)}" ${checked[it.n] ? 'checked' : ''}><span><strong>${esc(it.n)}</strong>${amt ? ` · ${esc(amt)}` : ''}</span></label>`;
        }).join('')}
      </div>`).join('')}
    ${plan.shoppingTips?.length ? `<details class="card"><summary><strong>Consells</strong></summary><ul class="plain-list">${plan.shoppingTips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}
  `;
}

// Raw ↔ cooked calculator (Aliments tab when a plan is loaded).
export function cookedCalculator(plan) {
  if (!plan?.cooked?.length) return '';
  return `
    <div class="card" id="cooked-calc">
      <h3>Pes en cru ↔ cuit</h3>
      <div class="sheet-form">
        <label>Aliment<select id="cc-food">${plan.cooked.map((c) => `<option>${esc(c.n)}</option>`).join('')}</select></label>
        <label>Com<select id="cc-method"></select></label>
        <label>Grams en cru<input id="cc-raw" type="number" inputmode="numeric" min="0" step="5" placeholder="100"></label>
        <label>Grams cuit<input id="cc-cooked" type="number" inputmode="numeric" min="0" step="5"></label>
      </div>
      <p class="muted-note">Valors orientatius de la part comestible. El pla sempre es pesa en cru.</p>
    </div>`;
}

export function bindCookedCalculator(container, plan) {
  const root = container.querySelector('#cooked-calc');
  if (!root) return;
  const food = root.querySelector('#cc-food');
  const method = root.querySelector('#cc-method');
  const raw = root.querySelector('#cc-raw');
  const cooked = root.querySelector('#cc-cooked');
  const fillMethods = () => {
    const row = plan.cooked.find((c) => c.n === food.value);
    method.innerHTML = ['planxa', 'bullit'].filter((m) => row[m]).map((m) => `<option value="${m}">${m === 'planxa' ? 'A la planxa' : 'Bullit'}</option>`).join('');
  };
  const fromRaw = () => {
    const w = cookedWeights(plan, food.value, Number(raw.value));
    cooked.value = w?.[method.value] ?? '';
  };
  const fromCooked = () => {
    raw.value = rawFromCooked(plan, food.value, Number(cooked.value), method.value) ?? '';
  };
  fillMethods();
  food.addEventListener('change', () => { fillMethods(); fromRaw(); });
  method.addEventListener('change', fromRaw);
  raw.addEventListener('input', fromRaw);
  cooked.addEventListener('input', fromCooked);
}

export async function renderCoachView(view, plan) {
  return view === 'shopping' ? shoppingView(plan) : menuView(plan);
}

export function bindCoachView(container, plan, rerender) {
  const date = () => ui.date ?? todayIso();
  container.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => {
    ui.date = b.dataset.day; ui.picking = null; ui.exchanging = null; rerender();
  }));
  container.querySelectorAll('[data-week]').forEach((b) => b.addEventListener('click', () => {
    const d = new Date(date() + 'T00:00:00');
    d.setDate(d.getDate() + 7 * Number(b.dataset.week));
    ui.date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    rerender();
  }));
  container.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', async () => {
    const value = b.dataset.value;
    await updateLog(date(), (row) => {
      const e = slotEntry(row, b.dataset.status);
      e.status = e.status === value ? null : value;
    });
    rerender();
  }));
  container.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    ui.picking = ui.picking === b.dataset.pick ? null : b.dataset.pick; ui.exchanging = null; rerender();
  }));
  container.querySelectorAll('[data-choose]').forEach((b) => b.addEventListener('click', async () => {
    await updateLog(date(), (row) => {
      const e = slotEntry(row, b.dataset.choose);
      e.opt = b.dataset.option;
      e.swaps = {};
    });
    ui.picking = null;
    rerender();
  }));
  container.querySelectorAll('[data-exchange]').forEach((b) => b.addEventListener('click', () => {
    ui.exchanging = ui.exchanging === b.dataset.exchange ? null : b.dataset.exchange; ui.picking = null; rerender();
  }));
  container.querySelectorAll('[data-swap]').forEach((b) => b.addEventListener('click', async () => {
    const [slotId, idx] = b.dataset.swap.split(':');
    const day = resolveDay(plan, date(), await get('mealLog', date()));
    const meal = day.find((m) => m.slot.id === slotId);
    await updateLog(date(), (row) => {
      const e = slotEntry(row, slotId);
      e.opt = meal.optionId;
      e.swaps = e.swaps ?? {};
      e.swaps[idx] = b.dataset.swapU ? { n: b.dataset.swapN, u: Number(b.dataset.swapU) } : { n: b.dataset.swapN, g: Number(b.dataset.swapG) };
    });
    ui.exchanging = null;
    rerender();
  }));
  container.querySelectorAll('[data-unswap]').forEach((b) => b.addEventListener('click', async () => {
    const [slotId, idx] = b.dataset.unswap.split(':');
    await updateLog(date(), (row) => { delete slotEntry(row, slotId).swaps?.[idx]; });
    ui.exchanging = null;
    rerender();
  }));
  container.querySelector('#swap-ld')?.addEventListener('click', async () => {
    const day = resolveDay(plan, date(), await get('mealLog', date()));
    const lunch = day.find((m) => m.slot.id === 'lunch');
    const dinner = day.find((m) => m.slot.id === 'dinner');
    if (!lunch || !dinner) return;
    await updateLog(date(), (row) => {
      const l = slotEntry(row, 'lunch');
      const d = slotEntry(row, 'dinner');
      const lSwaps = l.swaps; const dSwaps = d.swaps;
      l.opt = dinner.optionId; l.swaps = dSwaps ?? {};
      d.opt = lunch.optionId; d.swaps = lSwaps ?? {};
    });
    rerender();
  });
  container.querySelectorAll('[data-shop-from]').forEach((b) => b.addEventListener('click', () => {
    ui.shopFrom = b.dataset.shopFrom; rerender();
  }));
  container.querySelectorAll('[data-shop]').forEach((cb) => cb.addEventListener('change', () => {
    const key = shopKey(date());
    let checked = {};
    try { checked = JSON.parse(localStorage.getItem(key) ?? '{}'); } catch { /* ignore */ }
    if (cb.checked) checked[cb.dataset.shop] = true; else delete checked[cb.dataset.shop];
    localStorage.setItem(key, JSON.stringify(checked));
  }));
}
