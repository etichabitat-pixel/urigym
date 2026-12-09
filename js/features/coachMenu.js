// Diet "Menú" and "Compra" screens. Works with the coach plan (loaded from
// Config) or, without it, with the seasonal dish library alone.
// The "Organitza'm el menú" sheet builds a day or a week of seasonal
// Mediterranean dishes, with family portions on the days with the children.
import { get, put } from '../db.js';
import { todayIso, isoDate } from '../utils/date.js';
import {
  resolveDay, slotOptions, weekDates, weekdayShort, weekSummary, dayComplete, findOption, familySlots,
  exchangeGroup, exchangeable, exchangeAmount, cookedWeights, rawFromCooked, weekShopping, amountText,
} from '../data/coachPlan.js';
import { seasonOf, SEASON_LABEL, produceFor, TAG_LABEL, familyFactor, getRecipe } from '../data/recipes.js';
import { planMenu } from '../data/menuPlanner.js';
import { getSessionTypeForDate } from '../data/program.js';
import { mondayIso } from '../data/weightStats.js';
import { getCurrentProfile, parseKidsAges, saveKidsAges } from '../data/profile.js';

const ui = {
  date: null, // selected day (ISO)
  picking: null, // slot id whose option list is open
  exchanging: null, // `${slotId}:${idx}`
  howOpen: new Set(), // slot ids with the recipe steps open
  shopFrom: 'today', // 'today' | 'week'
};

export function resetCoachMenu() {
  ui.date = null;
  ui.picking = null;
  ui.exchanging = null;
}

const SEASON_ICON = { hiv: '❄️', pri: '🌱', est: '☀️', tar: '🍂' };
const DAY_NAMES = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
const MONTHS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmtFactor = (f) => String(f).replace('.', ',');

function longDay(iso) {
  const d = new Date(iso + 'T00:00:00');
  const m = MONTHS[d.getMonth()];
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${/^[aeiouà]/.test(m) ? "d'" : 'de '}${m}`;
}

function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

// "200 g Pitera de pollastre", "2 ous" (eggs carry their name in the amount).
function label(it) {
  const amount = amountText(it);
  if (it.n === 'Ous' && it.u) return { amount, name: '' };
  return { amount, name: it.n };
}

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

// --- Generating -----------------------------------------------------------

function weekKeep(plan, logs, week, { fill = [], slotsToFill = null, replaceManual = false }) {
  const keep = {};
  for (const d of week) {
    const day = resolveDay(plan, d, logs[d]);
    for (const m of day) {
      if (!m.optionId) continue;
      const entry = logs[d]?.slots?.[m.slot.id] ?? {};
      const filling = fill.includes(d) && (!slotsToFill || slotsToFill.includes(m.slot.id));
      const locked = !!entry.status || (!!entry.opt && !entry.gen && !replaceManual);
      if (!filling || locked) (keep[d] ??= {})[m.slot.id] = m.optionId;
    }
  }
  return keep;
}

async function previousWeekRecipes(iso) {
  const logs = await logsForWeek(addDays(mondayIso(iso), -7));
  return new Set(Object.values(logs).flatMap((r) => Object.values(r.slots ?? {}).map((e) => e.opt)).filter((id) => id?.startsWith('r:')));
}

async function generate(plan, { dates, kidsDates, replaceManual, slots = null }) {
  const week = weekDates(dates[0]);
  const logs = await logsForWeek(dates[0]);
  const keep = weekKeep(plan, logs, week, { fill: dates, slotsToFill: slots, replaceManual });
  const result = planMenu({
    weekDates: week,
    fillDates: dates,
    slots: slots ?? ['mid', 'lunch', 'dinner'],
    kidsDates,
    keep,
    avoid: await previousWeekRecipes(dates[0]),
    seed: (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0,
  });
  for (const d of week) {
    const changes = result[d] ?? {};
    const kids = kidsDates.has(d);
    if (!Object.keys(changes).length && !!logs[d]?.kids === kids) continue;
    await updateLog(d, (row) => {
      row.kids = kids;
      for (const [slot, id] of Object.entries(changes)) {
        const e = slotEntry(row, slot);
        e.opt = id;
        e.gen = true;
        e.swaps = {};
      }
    });
  }
}

// --- Rendering --------------------------------------------------------------

function itemLine(plan, meal, it) {
  const { amount, name } = label(it);
  const key = `${meal.slot.id}:${it.idx}`;
  const orig0 = it.idx !== undefined ? meal.option.items[it.idx] : null;
  const ex = orig0 && !it.extra && exchangeable(plan, orig0) ? exchangeGroup(plan, orig0.n) : null;
  const cooked = it.g ? cookedWeights(plan, it.n, it.g) : null;
  const cookedTxt = cooked ? `cuit ≈ ${[cooked.planxa && `${cooked.planxa} g a la planxa`, cooked.bullit && `${cooked.bullit} g bullit`].filter(Boolean).join(' · ')}` : '';
  const open = ui.exchanging === key;
  let panel = '';
  if (open && ex) {
    const orig = meal.option.items[it.idx];
    const origAmount = orig.u ?? orig.g;
    const choices = ex.list.filter((e) => e.n !== orig.n).map((e) => {
      const a = exchangeAmount(plan, orig.n, origAmount, e.n);
      if (!a) return '';
      const l = label({ n: e.n, ...a });
      return `<button type="button" class="chip-btn" data-swap="${esc(key)}" data-swap-n="${esc(e.n)}" data-swap-g="${a.g ?? ''}" data-swap-u="${a.u ?? ''}"><strong>${esc(l.amount)}</strong> ${esc(l.name)}</button>`;
    }).join('');
    panel = `
      <li class="exchange-panel">
        <div class="eyebrow">Canvia ${esc(orig.n === 'Ous' ? amountText(orig) : `${amountText(orig)} de ${orig.n}`)} per</div>
        <div class="chip-wrap">${choices}</div>
        ${it.swappedFrom ? `<button type="button" class="link-btn" data-unswap="${esc(key)}">Tornar a ${esc(orig.n)}</button>` : ''}
        <div class="muted-note">Pesos en cru. Marge de ${plan.exchangeMarginG ?? 20} g.</div>
      </li>`;
  }
  return `
    <li class="meal-item${it.extra ? ' extra' : ''}">
      <span class="meal-qty">${esc(amount) || '·'}</span>
      <div class="meal-name">
        ${esc(name || (it.n === 'Ous' ? '' : it.n))}${it.note ? ` <span class="muted-inline">${esc(it.note)}</span>` : ''}
        ${it.swappedFrom ? `<span class="pill pill-gold">en lloc de ${esc(it.swappedFrom)}</span>` : ''}
        ${it.extra ? '<span class="pill">per ser dinar</span>' : ''}
        ${cookedTxt ? `<div class="muted-inline">${esc(cookedTxt)}</div>` : ''}
      </div>
      ${ex ? `<button type="button" class="swap-btn" data-exchange="${esc(key)}" aria-expanded="${open}" aria-label="Canviar ${esc(it.n)} per un altre aliment">⇄</button>` : ''}
    </li>
    ${panel}`;
}

function familyBox(meal, factor) {
  const scaled = meal.items.filter((it) => it.g || it.u).map((it) => {
    const grams = it.g * factor;
    const s = it.g ? { n: it.n, g: grams < 100 ? Math.round(grams / 5) * 5 : Math.round(grams / 10) * 10 } : { n: it.n, u: Math.ceil(it.u * factor * 2) / 2 };
    const l = label(s);
    return `${l.amount}${l.name ? ` ${l.name.toLowerCase()}` : ''}`;
  });
  return `
    <div class="family-box">
      <div class="eyebrow">👨‍👧‍👦 Per a tota la família · ×${fmtFactor(factor)}</div>
      <p>${esc(scaled.join(' · '))}</p>
      <div class="muted-inline">La teva ració és la de dalt; els nens mengen el que vulguin del mateix plat.</div>
    </div>`;
}

function optionRow(plan, o, meal, season) {
  const r = o.recipe ? o : null;
  const tag = r ? TAG_LABEL[r.tag] : o.day ? ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'][o.day - 1] : '🏠';
  const outOfSeason = r && !r.seasons.includes(season);
  return `
    <button type="button" class="option-row ${o.id === meal.optionId ? 'selected' : ''}" data-choose="${meal.slot.id}" data-option="${esc(o.id)}">
      <span class="option-tag">${esc(tag)}</span>
      <span class="option-text">${esc(o.title)}${r?.family ? ' <span class="muted-inline">· familiar</span>' : ''}${outOfSeason ? ' <span class="muted-inline">· fora de temporada</span>' : ''}</span>
      ${r ? `<span class="muted-inline">${r.min}′</span>` : ''}
    </button>`;
}

function pickerList(plan, meal, season) {
  const all = slotOptions(plan, meal.slot.id, season);
  const recipes = all.filter((o) => o.recipe);
  const coach = all.filter((o) => !o.recipe && o.day);
  const family = all.filter((o) => !o.recipe && !o.day);
  const group = (title, list) => (list.length ? `<div class="eyebrow" style="margin-top:12px;">${title}</div>${list.map((o) => optionRow(plan, o, meal, season)).join('')}` : '');
  return `
    <div class="option-list">
      ${group(`De temporada · ${SEASON_LABEL[season].toLowerCase()}`, recipes)}
      ${group('Pla del coach', coach)}
      ${group('Plats familiars del coach', family)}
      ${meal.slot.id !== 'mid' && plan.familyDishes?.note ? `<p class="muted-note">🏠 ${esc(plan.familyDishes.note)}</p>` : ''}
    </div>`;
}

function mealCard(plan, meal, season, famF) {
  const { slot, option, status } = meal;
  const picking = ui.picking === slot.id;
  const head = `<div class="meal-slot">${esc(slot.label)}${slot.time ? ` · ${esc(slot.time)}` : ''}${meal.kcal ? ` · ≈${meal.kcal} kcal` : ''}</div>`;
  if (!option) {
    return `
      <div class="card meal-card empty">
        ${head}
        <div class="meal-title">Encara no hi ha plat</div>
        <div class="meal-actions two">
          <button type="button" class="primary" data-reroll="${slot.id}">✨ Proposa'n un</button>
          <button type="button" class="secondary" data-pick="${slot.id}" aria-expanded="${picking}">Triar</button>
        </div>
        ${picking ? pickerList(plan, meal, season) : ''}
      </div>`;
  }
  const r = option.recipe ? option : null;
  const chips = [
    r && `<span class="pill">${esc(TAG_LABEL[r.tag])}</span>`,
    r && `<span class="pill">⏱ ${r.min} min</span>`,
    (meal.isFamily || option.family) && '<span class="pill">🏠 familiar</span>',
    meal.withKids && `<span class="pill pill-gold">👨‍👧‍👦 amb nens</span>`,
  ].filter(Boolean).join('');
  const howOpen = ui.howOpen.has(slot.id);
  return `
    <article class="card meal-card ${status ? `is-${status}` : ''}">
      <div class="meal-head">
        <div style="min-width:0;">
          ${head}
          <div class="meal-title">${esc(option.title)}</div>
          ${meal.movedFrom ? `<div class="muted-inline">Plat de ${esc(meal.movedFrom.label.toLowerCase())}</div>` : ''}
        </div>
        ${status === 'fet' ? '<span class="status-dot done" aria-label="Fet">✓</span>' : status === 'lliure' ? '<span class="pill">Lliure</span>' : ''}
      </div>
      ${chips ? `<div class="pill-row">${chips}</div>` : ''}
      ${meal.withKids && !(meal.isFamily || option.family) ? '<p class="muted-note">Avui hi ha els nens i aquest plat no és dels familiars. Prem «Altre» si vols un plat per a tothom.</p>' : ''}
      ${status === 'lliure' ? '<p class="muted-note">Àpat lliure: gaudeix-lo i torna a la rutina al següent.</p>' : `<ul class="meal-items">${meal.items.map((it) => itemLine(plan, meal, it)).join('')}</ul>`}
      ${r?.how && status !== 'lliure' ? `
        <button type="button" class="how-toggle" data-how="${slot.id}" aria-expanded="${howOpen}">${howOpen ? '▾' : '▸'} Com es fa</button>
        ${howOpen ? `<p class="how-text">${esc(r.how)}</p>` : ''}` : ''}
      ${meal.withKids && status !== 'lliure' ? familyBox(meal, famF) : ''}
      <div class="meal-actions">
        <button type="button" class="${status === 'fet' ? 'primary' : 'secondary'}" data-status="${slot.id}" data-value="fet">${status === 'fet' ? '✓ Fet' : 'Fet'}</button>
        <button type="button" class="secondary" data-reroll="${slot.id}" ${status ? 'disabled' : ''}>↻ Altre</button>
        <button type="button" class="secondary" data-pick="${slot.id}" aria-expanded="${picking}">Triar</button>
        <button type="button" class="secondary ${status === 'lliure' ? 'is-on' : ''}" data-status="${slot.id}" data-value="lliure">Lliure</button>
      </div>
      ${picking ? pickerList(plan, meal, season) : ''}
    </article>`;
}

async function menuView(plan) {
  const today = todayIso();
  if (!ui.date) ui.date = today;
  const date = ui.date;
  const season = seasonOf(date);
  const produce = produceFor(date);
  const logs = await logsForWeek(date);
  const day = resolveDay(plan, date, logs[date]);
  const week = weekSummary(plan, logs, date, today);
  const training = await isTrainingDay(date);
  const weekIsCurrent = mondayIso(date) === mondayIso(today);
  const dates = weekDates(date);
  const profile = await getCurrentProfile();
  const famF = familyFactor(profile.kidsAges);
  const kidsToday = !!logs[date]?.kids;
  const anyMeal = day.some((m) => m.option);
  return `
    <section class="hero-card">
      <div class="eyebrow">${date === today ? 'Avui' : 'Dia'} · ${esc(longDay(date))}</div>
      <div class="hero-title">${anyMeal ? 'El teu menú' : 'Encara no tens menú'}</div>
      <div class="pill-row">
        <span class="pill">${SEASON_ICON[season]} ${SEASON_LABEL[season]}</span>
        <span class="pill">≈${plan.kcal} kcal</span>
        ${plan.base ? '' : `<span class="pill">${esc(plan.title)}</span>`}
      </div>
      <p class="hero-sub">De temporada: ${esc([...produce.verdura.slice(0, 4), ...produce.fruita.slice(0, 3)].join(', '))}.</p>
      <button type="button" class="primary big" id="open-planner">✨ Organitza'm el menú</button>
    </section>

    <div class="day-strip" role="tablist" aria-label="Dia de la setmana">
      <button type="button" class="day-nav" data-week="-1" aria-label="Setmana anterior">‹</button>
      ${dates.map((d) => {
        const done = dayComplete(resolveDay(plan, d, logs[d]));
        return `<button type="button" role="tab" class="day-chip ${d === date ? 'selected' : ''} ${d === today ? 'today' : ''}" data-day="${d}" aria-selected="${d === date}">
          <span>${weekdayShort(d)}</span><small>${Number(d.slice(8))}</small>${logs[d]?.kids ? '<i class="kid-mark" aria-label="amb nens">👧</i>' : ''}${done ? '<i class="day-dot" aria-label="complet"></i>' : ''}</button>`;
      }).join('')}
      <button type="button" class="day-nav" data-week="1" aria-label="Setmana següent">›</button>
    </div>

    <div class="stat-strip">
      <div><strong>${week.daysDone}/${weekIsCurrent ? week.daysElapsed : 7}</strong><span>dies complets</span></div>
      <div><strong>${week.freeMeals}/2</strong><span>àpats lliures</span></div>
      <div><strong>${training === null ? '—' : training ? 'Blanc' : 'Integral'}</strong><span>pa d'avui</span></div>
    </div>

    <label class="toggle-row card">
      <span><strong>👨‍👧‍👦 Els nens mengen amb mi</strong><br><span class="muted-inline">${kidsToday ? `Sopar${familySlots(date).length > 1 ? ' i dinar' : ''} per a tota la família (×${fmtFactor(famF)})` : 'Marca-ho els dies que hi són'}</span></span>
      <input type="checkbox" class="switch" id="kids-today" ${kidsToday ? 'checked' : ''}>
    </label>

    ${day.map((m) => mealCard(plan, m, season, famF)).join('')}
    ${anyMeal ? '<button type="button" class="secondary wide" id="swap-ld">⇅ Intercanviar dinar i sopar</button>' : ''}
    <details class="card">
      <summary><strong>Normes del pla</strong></summary>
      <ul class="plain-list">${(plan.rules ?? []).map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    </details>
    ${plan.eatingOut?.length ? `<details class="card"><summary><strong>Si menjo fora</strong></summary><ul class="plain-list">${plan.eatingOut.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details>` : ''}
  `;
}

// --- Organizer sheet ----------------------------------------------------------

async function openPlanner(plan, rerender) {
  const today = todayIso();
  const profile = await getCurrentProfile();
  const state = { scope: 'week', kids: new Set(), replaceManual: false };
  const scopeDates = () => {
    if (state.scope === 'today') return [ui.date ?? today];
    if (state.scope === 'next') return weekDates(addDays(mondayIso(today), 7));
    return weekDates(today).filter((d) => d >= today);
  };
  const loadKids = async () => {
    const logs = await logsForWeek(scopeDates()[0]);
    state.kids = new Set(Object.values(logs).filter((r) => r.kids).map((r) => r.date));
  };
  await loadKids();

  const overlay = document.createElement('div');
  overlay.className = 'sheet-overlay';
  overlay.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="planner-title"></div>';
  document.body.appendChild(overlay);
  const sheet = overlay.querySelector('.sheet');
  const close = () => overlay.remove();
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  const draw = () => {
    const dates = scopeDates();
    const week = weekDates(dates[0]);
    const season = seasonOf(dates[0]);
    const needAges = state.kids.size > 0 && !(profile.kidsAges?.length);
    sheet.innerHTML = `
      <div class="sheet-grip"></div>
      <h2 id="planner-title" class="sheet-title">Organitza'm el menú</h2>
      <p class="muted-note" style="margin-top:0;">Plats mediterranis de temporada (${SEASON_ICON[season]} ${SEASON_LABEL[season].toLowerCase()}), amb les racions del teu pla: ≈${plan.slots.map((s) => s.kcal).join(' / ')} kcal.</p>
      <div class="eyebrow">Què vols organitzar?</div>
      <div class="segmented">
        <button type="button" data-scope="today" class="${state.scope === 'today' ? 'selected' : ''}">${(ui.date ?? today) === today ? 'Avui' : 'Aquest dia'}</button>
        <button type="button" data-scope="week" class="${state.scope === 'week' ? 'selected' : ''}">Aquesta setmana</button>
        <button type="button" data-scope="next" class="${state.scope === 'next' ? 'selected' : ''}">La que ve</button>
      </div>
      <div class="eyebrow">Dies amb els nens</div>
      <div class="kid-days">
        ${week.map((d) => `<button type="button" class="kid-day ${state.kids.has(d) ? 'on' : ''}" data-kid="${d}" ${dates.includes(d) ? '' : 'disabled'} aria-pressed="${state.kids.has(d)}"><span>${weekdayShort(d)}</span><small>${Number(d.slice(8))}</small></button>`).join('')}
      </div>
      <p class="muted-note">Aquells dies el sopar és un plat per a tothom (i el dinar, si és cap de setmana), amb les quantitats per a tota la família.</p>
      ${needAges || state.kids.size ? `
        <label class="field">Edats dels fills
          <input type="text" inputmode="numeric" id="kids-ages" value="${esc((profile.kidsAges ?? []).join(', '))}" placeholder="p. ex. 12, 9">
        </label>` : ''}
      <label class="check-line"><input type="checkbox" id="replace-manual" ${state.replaceManual ? 'checked' : ''}> Canviar també els plats que he triat a mà</label>
      <p class="muted-note">No es toquen les menjades que ja has marcat com a fetes o lliures.</p>
      <button type="button" class="primary big" id="do-plan">✨ Crear el menú</button>
      <button type="button" class="secondary wide" id="cancel-plan">Cancel·lar</button>`;

    sheet.querySelectorAll('[data-scope]').forEach((b) => b.addEventListener('click', async () => {
      state.scope = b.dataset.scope;
      await loadKids();
      draw();
    }));
    sheet.querySelectorAll('[data-kid]').forEach((b) => b.addEventListener('click', () => {
      if (state.kids.has(b.dataset.kid)) state.kids.delete(b.dataset.kid); else state.kids.add(b.dataset.kid);
      const ages = sheet.querySelector('#kids-ages')?.value;
      if (ages !== undefined) profile.kidsAges = parseKidsAges(ages);
      draw();
    }));
    sheet.querySelector('#replace-manual').addEventListener('change', (e) => { state.replaceManual = e.target.checked; });
    sheet.querySelector('#cancel-plan').addEventListener('click', close);
    sheet.querySelector('#do-plan').addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      const agesInput = sheet.querySelector('#kids-ages');
      if (agesInput) await saveKidsAges(parseKidsAges(agesInput.value));
      const target = scopeDates();
      // Kids marks apply to the whole week shown; meals only to the chosen dates.
      const weekLogs = await logsForWeek(target[0]);
      const kidsDates = new Set([...state.kids, ...Object.values(weekLogs).filter((r) => r.kids && !target.includes(r.date)).map((r) => r.date)]);
      await generate(plan, { dates: target, kidsDates, replaceManual: state.replaceManual });
      ui.date = state.scope === 'today' ? target[0] : state.scope === 'next' ? target[0] : today;
      close();
      rerender();
      showToast(state.scope === 'today' ? 'Menú del dia creat' : 'Menú de la setmana creat');
    });
  };
  draw();
}

function showToast(text) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = `✓ ${text}`;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

// --- Shopping -------------------------------------------------------------------

function shopKey(iso) {
  return `urigym-shop-${mondayIso(iso)}`;
}

async function shoppingView(plan) {
  const today = todayIso();
  const date = ui.date ?? today;
  const logs = await logsForWeek(date);
  const weekIsCurrent = mondayIso(date) === mondayIso(today);
  const from = weekIsCurrent && ui.shopFrom === 'today' ? today : null;
  const profile = await getCurrentProfile();
  const groups = weekShopping(plan, logs, date, from, profile.kidsAges);
  const kidsDays = Object.values(logs).filter((r) => r.kids).length;
  let checked = {};
  try { checked = JSON.parse(localStorage.getItem(shopKey(date)) ?? '{}'); } catch { /* ignore */ }
  const total = groups.reduce((t, g) => t + g.items.length, 0);
  const done = groups.reduce((t, g) => t + g.items.filter((it) => checked[it.n]).length, 0);
  const dates = weekDates(date);
  const fmt = (iso) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}`;
  return `
    <section class="hero-card">
      <div class="eyebrow">Llista de la compra</div>
      <div class="hero-title">Setmana del ${fmt(dates[0])} al ${fmt(dates[6])}</div>
      <p class="hero-sub">Amb els plats que hi ha al menú i els canvis d'aliments${kidsDays ? `, i les racions dels nens (${kidsDays} ${kidsDays === 1 ? 'dia' : 'dies'})` : ''}. Els àpats lliures no compten.</p>
      <div class="progress-bar" aria-label="${done} de ${total} comprats"><span style="width:${total ? Math.round((done / total) * 100) : 0}%"></span></div>
      <div class="muted-inline" style="margin-top:6px;">${done} de ${total} a la cistella</div>
      ${weekIsCurrent ? `
        <div class="segmented" style="margin:14px 0 0;">
          <button type="button" data-shop-from="today" class="${ui.shopFrom === 'today' ? 'selected' : ''}">D'avui a diumenge</button>
          <button type="button" data-shop-from="week" class="${ui.shopFrom === 'week' ? 'selected' : ''}">Tota la setmana</button>
        </div>` : ''}
    </section>
    ${total === 0 ? '<div class="card"><p style="margin:0;">Encara no hi ha plats aquesta setmana. Ves a <strong>Menú</strong> i prem «Organitza\'m el menú».</p></div>' : ''}
    ${groups.map((g) => `
      <div class="card list-card">
        <div class="eyebrow">${esc(g.cat)}</div>
        ${g.items.map((it) => {
          const amt = amountText(it);
          return `<label class="shop-row ${checked[it.n] ? 'is-checked' : ''}"><input type="checkbox" data-shop="${esc(it.n)}" ${checked[it.n] ? 'checked' : ''}><span class="shop-name">${esc(it.n)}</span><span class="shop-amt">${esc(amt)}</span></label>`;
        }).join('')}
      </div>`).join('')}
    ${plan.shoppingTips?.length ? `<details class="card"><summary><strong>Consells</strong></summary><ul class="plain-list">${plan.shoppingTips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>` : ''}
  `;
}

// --- Raw ↔ cooked calculator (Aliments tab) -------------------------------------

export function cookedCalculator(plan) {
  if (!plan?.cooked?.length) return '';
  return `
    <div class="card" id="cooked-calc">
      <div class="eyebrow">Calculadora</div>
      <div class="card-title">Pes en cru ↔ cuit</div>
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
  container.querySelector('#open-planner')?.addEventListener('click', () => openPlanner(plan, rerender));
  container.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => {
    ui.date = b.dataset.day; ui.picking = null; ui.exchanging = null; rerender();
  }));
  container.querySelectorAll('[data-week]').forEach((b) => b.addEventListener('click', () => {
    ui.date = addDays(date(), 7 * Number(b.dataset.week));
    rerender();
  }));
  container.querySelector('#kids-today')?.addEventListener('change', async (e) => {
    await updateLog(date(), (row) => { row.kids = e.target.checked; });
    rerender();
  });
  container.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', async () => {
    const value = b.dataset.value;
    await updateLog(date(), (row) => {
      const e = slotEntry(row, b.dataset.status);
      e.status = e.status === value ? null : value;
    });
    rerender();
  }));
  container.querySelectorAll('[data-reroll]').forEach((b) => b.addEventListener('click', async () => {
    const d = date();
    const logs = await logsForWeek(d);
    const kidsDates = new Set(Object.values(logs).filter((r) => r.kids).map((r) => r.date));
    await generate(plan, { dates: [d], kidsDates, replaceManual: true, slots: [b.dataset.reroll] });
    ui.picking = null;
    rerender();
  }));
  container.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
    ui.picking = ui.picking === b.dataset.pick ? null : b.dataset.pick; ui.exchanging = null; rerender();
  }));
  container.querySelectorAll('[data-how]').forEach((b) => b.addEventListener('click', () => {
    if (ui.howOpen.has(b.dataset.how)) ui.howOpen.delete(b.dataset.how); else ui.howOpen.add(b.dataset.how);
    rerender();
  }));
  container.querySelectorAll('[data-choose]').forEach((b) => b.addEventListener('click', async () => {
    await updateLog(date(), (row) => {
      const e = slotEntry(row, b.dataset.choose);
      e.opt = b.dataset.option;
      e.gen = false;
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
    if (!lunch?.optionId || !dinner?.optionId) return;
    await updateLog(date(), (row) => {
      const l = slotEntry(row, 'lunch');
      const d = slotEntry(row, 'dinner');
      const lSwaps = l.swaps; const dSwaps = d.swaps; const lGen = l.gen; const dGen = d.gen;
      l.opt = dinner.optionId; l.swaps = dSwaps ?? {}; l.gen = dGen;
      d.opt = lunch.optionId; d.swaps = lSwaps ?? {}; d.gen = lGen;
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
    rerender();
  }));
}

export { findOption, getRecipe };
