import { get, getAll, put, getAllByIndex } from '../db.js';
import { getSessionTypeForDate, getGymLetterForDate, getProgramStatus } from '../data/program.js';
import { WORKOUTS, getSetsForPhase, GYM_WARMUP, COOLDOWN_STRETCH } from '../data/workouts.js';
import { getExerciseById } from '../data/exercises.js';
import { OUTDOOR_OPTIONS } from '../data/outdoor.js';
import { RECOVERY_OPTIONS } from '../data/recovery.js';
import { renderExerciseVisual, renderExerciseThumb } from './exerciseVisual.js';
import { icon, iconForMuscleGroup } from '../data/icons.js';
import { EXERCISES } from '../data/exercises.js';
import { FOOD_GROUPS } from '../data/foods.js';
import { presetExerciseSearch } from './exerciseLibrary.js';
import { presetFoodGroup } from './diet.js';
import { calculateTargets, getCurrentProfile } from '../data/profile.js';
import { setLoggerHtml, attachSetLoggerListeners } from './setLogger.js';
import { startRestTimer } from './restTimer.js';
import { INTENSITY_TECHNIQUES } from '../data/intensity.js';
import { todayIso } from '../utils/date.js';
import { isDeloadWeek, ACTION_LABEL } from '../data/coach.js';
import { openWorkoutPlayer, sessionPreview, savedWorkout } from './workoutPlayer.js';
import { loadGoals } from './strengthGoals.js';
import { fmtKg } from '../data/progression.js';

let currentDeload = false;

// `category` is chosen manually and independent from what the fixed weekly
// schedule says today "should" be — that schedule only picks the initial
// default. This lets Oriol browse or log Gimnàs/Casa/Aire lliure/Recuperació
// on any day, and log what he actually did.
const state = {
  category: null, // 'gym' | 'casa' | 'outdoor' | 'recovery'
  casaVariant: 'casaCurt',
  outdoorOptionId: null,
  recoveryOptionId: null,
  expandedId: null,
  expandedWarmup: null,
  expandedCooldown: null,
  // Exercises switched to their "machine busy" alternative this session.
  altOn: new Set(),
  techniquesOpen: false,
};
let dashboardSearchTerm = '';


async function getOrCreateProgramStart() {
  const existing = await get('program', 'main');
  if (existing) return new Date(existing.startDate + 'T00:00:00');
  const iso = todayIso();
  await put('program', { id: 'main', startDate: iso });
  return new Date(iso + 'T00:00:00');
}

async function isTodayLogged() {
  const rows = await getAll('sessionLog');
  return rows.some((r) => r.date === todayIso() && r.completed);
}

let marking = false;

// One row per day: a double tap (or a second tap after changing category)
// updates today's row instead of adding another one.
async function markTodayDone(extra) {
  if (marking) return;
  marking = true;
  try {
    const date = todayIso();
    const existing = (await getAll('sessionLog')).find((r) => r.date === date);
    await put('sessionLog', { ...(existing ? { id: existing.id } : {}), date, completed: true, ...extra });
  } finally {
    marking = false;
  }
}

export function resetTodayView() {
  dashboardSearchTerm = '';
}

export function presetCategory(category) {
  state.category = category;
}

function defaultCategoryFor(sessionType) {
  if (sessionType === 'gym') return 'gym';
  if (sessionType === 'outdoor') return 'outdoor';
  if (sessionType === 'recovery') return 'recovery';
  return 'gym'; // rest day: still let him browse, starting on Gimnàs
}

function getMarkDonePayload(currentState) {
  if (currentState.category === 'gym') return { type: 'gym', variant: 'gym' };
  if (currentState.category === 'casa') return { type: 'gym', variant: currentState.casaVariant };
  if (currentState.category === 'outdoor') return { type: 'outdoor', variant: currentState.outdoorOptionId };
  return { type: 'recovery', variant: currentState.recoveryOptionId };
}

function isMarkDoneDisabled(currentState, alreadyDone) {
  if (alreadyDone) return true;
  if (currentState.category === 'outdoor') return !currentState.outdoorOptionId;
  if (currentState.category === 'recovery') return !currentState.recoveryOptionId;
  return false;
}

function daysSinceLastSession(rows, today = new Date()) {
  const completedDates = rows.filter((r) => r.completed).map((r) => r.date);
  if (completedDates.length === 0) return null;
  const lastIso = completedDates.sort().at(-1);
  const [y, m, d] = lastIso.split('-').map(Number);
  const last = new Date(y, m - 1, d);
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.floor((todayMidnight - last) / 86400000);
}

function motivationalBanner(daysSince) {
  if (daysSince === null || daysSince < 2) return '';
  return `
    <div class="card" style="border-left: 4px solid var(--color-primary); display:flex; align-items:center; gap:10px;">
      ${icon('bell', 22)}
      <p style="margin:0;">Fa ${daysSince} dies que no marques cap sessió com a feta. Avui és un bon dia per tornar-hi!</p>
    </div>
  `;
}

function categorySelector() {
  const options = [
    { id: 'gym', label: 'Gimnàs', iconName: 'gym' },
    { id: 'casa', label: 'Casa', iconName: 'casa' },
    { id: 'outdoor', label: 'Aire lliure', iconName: 'outdoor' },
    { id: 'recovery', label: 'Recuperació', iconName: 'recovery' },
  ];
  return `
    <div class="segmented" style="flex-wrap: wrap; gap: 6px;">
      ${options.map((o) => `<button data-category="${o.id}" class="${state.category === o.id ? 'selected' : ''}" style="flex: 1 1 45%; display:flex; align-items:center; justify-content:center; gap:6px;">${icon(o.iconName)}${o.label}</button>`).join('')}
    </div>
  `;
}

async function exerciseRow(item, phase, variant) {
  const ex = getExerciseById(item.exerciseId);
  const phaseSets = getSetsForPhase(item.baseSets, phase);
  const sets = currentDeload ? Math.max(2, phaseSets - 1) : phaseSets;
  const useAlt = variant === 'gym' && ex.gymAlt && state.altOn.has(ex.id);
  const display = variant === 'casaCurt' ? ex.homeShort : variant === 'casaComplet' ? ex.homeFull : null;
  const label = display ? `${ex.name} → ${display.name}` : useAlt ? `${ex.gymAlt.name} <span class="badge">alternativa</span>` : ex.name;
  const expanded = state.expandedId === ex.id;
  // Progress comes from the sets actually saved today, not a separate tick.
  const logId = useAlt ? `${ex.id}__alt` : variant === 'gym' ? ex.id : `${ex.id}__casa`;
  const savedToday = (await getAllByIndex('setLog', 'exerciseId', logId)).filter((r) => r.date === todayIso()).length;
  const done = savedToday >= sets;
  return `
    <div class="checkbox-row${done ? ' done' : ''}">
      <div style="flex:1">
        <button type="button" class="row-toggle" data-expand-id="${ex.id}" aria-expanded="${expanded}">
          ${renderExerciseThumb(ex, 44, variant !== 'gym')}
          <span style="flex:1;"><strong>${label}</strong> — ${sets}×${item.reps}</span>
          <span class="sets-pill${done ? ' complete' : ''}" aria-label="${savedToday} de ${sets} sèries desades">${done ? '✓' : `${savedToday}/${sets}`}</span>
        </button>
        ${expanded ? await renderExerciseDetail(ex, display, sets, item.reps, variant, useAlt) : ''}
      </div>
    </div>
  `;
}

function altToggleHtml(ex, useAlt) {
  if (!ex.gymAlt) return '';
  return `
    <div class="alt-box${useAlt ? ' on' : ''}">
      ${useAlt ? `<p style="margin:0 0 8px;"><strong>${ex.gymAlt.name}:</strong> ${ex.gymAlt.notes}</p>` : ''}
      <button type="button" class="secondary" data-alt-toggle="${ex.id}">${useAlt ? `↩ Tornar a ${ex.name}` : 'Màquina ocupada? Canvia a l\'alternativa'}</button>
    </div>
  `;
}

function videoButtonHtml(url) {
  if (!url) return '';
  return `<a class="video-btn" href="${url}" target="_blank" rel="noopener">${icon('play', 18)}Veure com es fa <span class="video-btn-src">YouTube</span></a>`;
}

async function renderExerciseDetail(ex, homeInfo, sets, reps, variant, useAlt) {
  // Separate histories so loads don't mix: machine-busy alternative and home
  // variants each get their own key (the library's weight only follows the gym one).
  const logId = useAlt ? `${ex.id}__alt` : variant === 'gym' ? ex.id : `${ex.id}__casa`;
  const otherNote = useAlt || homeInfo
    ? `<p class="muted-note" style="margin:0 0 8px;">La imatge i els punts clau són de l'exercici original (${ex.name}); el moviment és el mateix patró. El vídeo és el d'aquesta versió.</p>` : '';
  return `
    <div class="card" style="margin-top:8px">
      ${variant === 'gym' ? altToggleHtml(ex, useAlt) : ''}
      ${otherNote}
      ${await setLoggerHtml(logId, sets, reps, { deload: currentDeload })}
      ${renderExerciseVisual(ex)}
      ${homeInfo ? `
        <p style="display:flex; align-items:center; gap:6px;">${icon('casa', 16)}<strong>${homeInfo.name}:</strong> ${homeInfo.notes}</p>
        <p><strong>Punts clau (adapta-ho amb el que tinguis a mà):</strong></p>
        <ul>${ex.cues.map((c) => `<li>${c}</li>`).join('')}</ul>
      ` : `
        <p><strong>Com fer-ho:</strong></p>
        <ul>${ex.cues.map((c) => `<li>${c}</li>`).join('')}</ul>
        <p><strong>Errors comuns:</strong></p>
        <ul>${ex.commonMistakes.map((c) => `<li>${c}</li>`).join('')}</ul>
      `}
      ${videoButtonHtml((useAlt ? ex.gymAlt : homeInfo)?.videoUrl ?? ex.videoUrl)}
    </div>
  `;
}

const WARMUP_ICONS = ['recovery', 'cames', 'gym'];

function warmupSection() {
  return `
    <div class="card">
      <h3>Escalfament</h3>
      ${GYM_WARMUP.map((w, i) => {
        const expanded = state.expandedWarmup === i;
        return `
          <div class="checkbox-row" style="align-items:flex-start;">
            <div data-expand-warmup="${i}" style="cursor:pointer; display:flex; gap:10px; align-items:flex-start; flex:1;">
              <div style="width:36px; height:36px; flex-shrink:0; background:var(--color-surface-2); border-radius:8px; display:flex; align-items:center; justify-content:center; color:var(--color-primary);">
                ${icon(WARMUP_ICONS[i] ?? 'check', 20)}
              </div>
              <div style="flex:1;">
                <p style="margin:0;"><strong>${w.phase}</strong> (${w.duration}): ${w.description}</p>
                ${expanded ? `<ul style="margin:10px 0 0;">${w.steps.map((s) => `<li>${s}</li>`).join('')}</ul>` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function cooldownSection() {
  return `
    <div class="card">
      <h3>Tornada a la calma</h3>
      ${COOLDOWN_STRETCH.map((s, i) => {
        const expanded = state.expandedCooldown === i;
        return `
          <div class="checkbox-row" style="align-items:flex-start;">
            <div data-expand-cooldown="${i}" style="cursor:pointer; display:flex; gap:10px; align-items:flex-start; flex:1;">
              <div style="width:36px; height:36px; flex-shrink:0; background:var(--color-surface-2); border-radius:8px; display:flex; align-items:center; justify-content:center; color:var(--color-primary);">
                ${icon(s.icon, 20)}
              </div>
              <div style="flex:1;">
                <p style="margin:0;"><strong>${s.name}</strong> (${s.duration}): ${s.description}</p>
                ${expanded ? `<ul style="margin:10px 0 0;">${s.steps.map((st) => `<li>${st}</li>`).join('')}</ul>` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function strengthSessionHtml(letter, status, alreadyDone, variant, extraToggle) {
  const template = WORKOUTS[letter][variant];
  const rows = await Promise.all(template.map((item) => exerciseRow(item, status.phase, variant)));
  return `
    <h2 class="session-title">Sessió ${letter} — ${status.phase} (setmana ${status.week})</h2>
    <p class="muted-note" style="margin-top:-4px;">Vista de llista: per apuntar o corregir sèries a mà. Per entrenar, fes servir «Començar entrenament».</p>
    ${extraToggle}
    ${warmupSection()}
    <div class="card">
      <h3>Exercicis</h3>
      ${rows.join('')}
    </div>
    ${variant === 'gym' ? techniquesSection() : ''}
    ${cooldownSection()}
    <button class="primary" id="mark-done" ${alreadyDone ? 'disabled' : ''}>${icon('check')}${alreadyDone ? 'Sessió feta' : 'Marcar sessió com a feta'}</button>
  `;
}

function techniquesSection() {
  const open = state.techniquesOpen;
  return `
    <div class="card">
      <div data-toggle-techniques style="cursor:pointer; display:flex; align-items:center; justify-content:space-between;">
        <h3 style="margin:0;">Tècniques d'intensitat</h3><span>${open ? '▲' : '▼'}</span>
      </div>
      ${open ? `
        <p style="font-size:13px; color:var(--color-text-muted);">Fes-les servir només quan el coach les indiqui a l'exercici, normalment a l'última sèrie.</p>
        ${INTENSITY_TECHNIQUES.map((t) => `
          <div class="checkbox-row" style="align-items:flex-start;">
            <div style="flex:1;">
              <p style="margin:0;"><strong>${t.name}:</strong> ${t.how}</p>
              <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
                <a class="video-btn small" href="${t.videoUrl}" target="_blank" rel="noopener">${icon('play', 14)}Veure com es fa</a>
                ${t.timerSeconds ? `<button type="button" class="secondary" data-technique-timer="${t.timerSeconds}">Compte enrere de ${t.timerSeconds} s</button>` : ''}
              </div>
            </div>
          </div>
        `).join('')}
      ` : ''}
    </div>
  `;
}

function casaEquipmentTip() {
  return `
    <div class="card" style="border-left: 4px solid var(--color-accent); display:flex; gap:10px; align-items:flex-start;">
      ${icon('info', 20)}
      <p style="margin:0; font-size:13px;"><strong>Consell:</strong> unes peses ajustables (10-25€) i una banda elàstica de resistència (5-10€) et permeten fer gairebé els mateixos exercicis que al gimnàs, sense dependre només de cadires, motxilles o garrafes. Cada exercici de casa (marcat amb ${icon('casa', 12)}) porta la seva alternativa amb el que ja tinguis a mà.</p>
    </div>
  `;
}

function casaVariantToggle() {
  return `
    ${casaEquipmentTip()}
    <div class="segmented">
      <button data-casa-variant="casaCurt" class="${state.casaVariant === 'casaCurt' ? 'selected' : ''}">Curt (dia de nens)</button>
      <button data-casa-variant="casaComplet" class="${state.casaVariant === 'casaComplet' ? 'selected' : ''}">Complet (vacances)</button>
    </div>
  `;
}

function optionCard(o, selected, nameAttr, dataAttr) {
  return `
    <div class="card">
      <label class="checkbox-row" style="border-bottom:none; padding-bottom:0;">
        <input type="radio" name="${nameAttr}" data-${dataAttr}="${o.id}" ${selected ? 'checked' : ''}>
        <div style="flex:1">
          <strong>${o.name}</strong><br>
          <span style="color:var(--color-text-muted); font-size:13px;">${o.duration} — ${o.intensity}</span>
        </div>
      </label>
      ${selected && (o.warmup || o.circuit || o.cooldown) ? `
        ${o.warmup ? `<p style="margin-top:10px;"><strong>Escalfament:</strong> ${o.warmup}</p>` : ''}
        ${o.circuit ? `<ul>${o.circuit.map((c) => `<li>${c.exercise} — ${c.sets}×${c.reps}</li>`).join('')}</ul>` : ''}
        ${o.cooldown ? `<p><strong>Tornada a la calma:</strong> ${o.cooldown}</p>` : ''}
      ` : ''}
    </div>
  `;
}

function outdoorHtml(alreadyDone) {
  return `
    <h2 class="session-title">Aire lliure</h2>
    ${OUTDOOR_OPTIONS.map((o) => optionCard(o, state.outdoorOptionId === o.id, 'outdoor', 'outdoor')).join('')}
    <button class="primary" id="mark-done" ${isMarkDoneDisabled(state, alreadyDone) ? 'disabled' : ''}>${icon('check')}${alreadyDone ? 'Sessió feta' : 'Marcar sessió com a feta'}</button>
  `;
}

function recoveryHtml(alreadyDone) {
  return `
    <h2 class="session-title">Recuperació activa</h2>
    <p>Màquina de cardio suau al gimnàs — ideal per caps de setmana lliures o dies extra.</p>
    ${RECOVERY_OPTIONS.map((o) => optionCard(o, state.recoveryOptionId === o.id, 'recovery', 'recovery')).join('')}
    <button class="primary" id="mark-done" ${isMarkDoneDisabled(state, alreadyDone) ? 'disabled' : ''}>${icon('check')}${alreadyDone ? 'Sessió feta' : 'Marcar sessió com a feta'}</button>
  `;
}

function searchDashboard(term) {
  if (!term) return [];
  const t = term.toLowerCase();
  const exerciseMatches = EXERCISES
    .filter((ex) => `${ex.name} ${ex.muscleGroup}`.toLowerCase().includes(t))
    .map((ex) => ({ kind: 'exercise', id: ex.id, name: ex.name, label: ex.muscleGroup }));
  const foodMatches = [];
  for (const group of FOOD_GROUPS) {
    for (const food of group.foods) {
      if (food.name.toLowerCase().includes(t)) {
        foodMatches.push({ kind: 'food', groupId: group.id, name: food.name, label: group.label });
      }
    }
  }
  return [...exerciseMatches, ...foodMatches].slice(0, 6);
}

function searchBarHtml(term) {
  return `
    <div class="search-bar">
      ${icon('search')}
      <input type="search" id="dashboard-search" placeholder="Cerca un exercici o un aliment..." value="${term}">
    </div>
  `;
}

function searchResultsHtml(term) {
  if (!term) return '';
  const results = searchDashboard(term);
  if (results.length === 0) {
    return `<div class="card"><p style="margin:0; color:var(--color-text-muted);">Cap resultat.</p></div>`;
  }
  return `
    <div class="card">
      ${results.map((r) => `
        <div class="search-result-row" data-search-kind="${r.kind}" data-search-id="${r.kind === 'exercise' ? r.id : r.groupId}" data-search-name="${r.name}">
          ${r.kind === 'exercise' ? iconForMuscleGroup(r.label, 20) : icon(r.groupId, 20)}
          <div style="flex:1;"><strong>${r.name}</strong><br><span class="badge">${r.label}</span></div>
        </div>
      `).join('')}
    </div>
  `;
}

function categoryIconFor(category) {
  return category === 'casa' ? 'gym' : category;
}

async function todaySummaryCardHtml(currentState, letter, alreadyDone) {
  const profile = await getCurrentProfile();
  const targets = calculateTargets(profile);
  const categoryLabels = {
    gym: `Gimnàs — Sessió ${letter}`,
    casa: `Casa — Sessió ${letter}`,
    outdoor: 'Aire lliure',
    recovery: 'Recuperació',
  };
  const dateText = new Date().toLocaleDateString('ca-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const isStrength = currentState.category === 'gym' || currentState.category === 'casa';
  const variant = currentState.category === 'gym' ? 'gym' : currentState.casaVariant;
  const saved = savedWorkout();
  const resuming = isStrength && saved && saved.letter === letter && saved.variant === variant;
  return `
    <section class="hero-card">
      <div class="eyebrow">Avui · ${dateText}</div>
      <div class="hero-title" style="display:flex; align-items:center; gap:10px;">${icon(categoryIconFor(currentState.category), 24)}${categoryLabels[currentState.category]}</div>
      <div class="pill-row">
        <span class="pill">${icon('flame', 14)}${targets.targetKcal} kcal</span>
        <span class="pill">${targets.proteinG} g proteïna</span>
        ${alreadyDone ? `<span class="pill pill-gold">${icon('check', 14)}Sessió feta</span>` : ''}
      </div>
      <p class="hero-sub" style="margin-bottom:0;">${alreadyDone ? 'Bona feina. Avui ja està.' : isStrength ? 'El coach et guia sèrie a sèrie: objectiu, descans i resum final.' : 'Quan acabis, marca-la com a feta.'}</p>
      ${isStrength ? `<button type="button" class="primary hero-cta" id="wp-start">${icon('play', 18)}${resuming ? "Continua l'entrenament" : alreadyDone ? 'Torna a obrir l\'entrenament' : 'Començar entrenament'}</button>` : ''}
    </section>
  `;
}

async function coachCardHtml(letter, variant, status) {
  const items = await sessionPreview({ letter, variant, status, deload: currentDeload });
  const ups = items.filter((it) => it.rx.action === 'increase').length;
  const firstTime = items.every((it) => it.rx.action === 'new');
  const { list } = await loadGoals();
  const goals = list.filter((g) => g.kind === 'short').sort((a, b) => b.progress - a.progress).slice(0, 2);
  const line = currentDeload
    ? 'Setmana suau: una sèrie menys i una mica menys de pes. Recuperes i la setmana que ve tornes més fort.'
    : firstTime ? 'Primera vegada amb aquesta sessió: avui busquem el pes de cada exercici. Després, jo m\'encarrego de pujar-lo.'
      : ups ? `Avui puges pes en ${ups} exercici${ups > 1 ? 's' : ''}. En la resta, una repetició més per sèrie.`
        : 'Avui toca sumar repeticions amb el mateix pes. Així es prepara la pujada següent.';
  return `
    <section class="coach-card">
      <div class="coach-head">
        <span class="coach-avatar">${icon('target', 18)}</span>
        <div><div class="card-title" style="margin:0;">El teu coach</div><div style="font-size:13px; color:var(--color-text-muted);">${status.phase} · setmana ${status.week}${currentDeload ? ' · descàrrega' : ''}</div></div>
      </div>
      <p style="margin:0 0 8px; font-size:14px;">${line}</p>
      ${items.map((it) => `
        <div class="coach-row">
          <span class="name">${it.name}</span>
          <span class="tgt">${it.setCount} × ${it.rx.headline || it.repsText}</span>
          <span class="wp-badge wp-badge-${it.rx.action}">${ACTION_LABEL[it.rx.action]}</span>
        </div>`).join('')}
      ${goals.length ? `
        <p class="section-label" style="margin-top:14px;">Fites a 4 setmanes</p>
        ${goals.map((g) => `
          <div class="goal-row">
            <div class="goal-top"><span>${g.name}</span><span class="tgt">${fmtKg(g.weight)} kg × ${g.reps}</span></div>
            <div class="goal-bar"><span style="width:${Math.round(g.progress * 100)}%"></span></div>
          </div>`).join('')}` : ''}
    </section>
  `;
}

export async function renderTodayScreen(container) {
  const start = await getOrCreateProgramStart();
  const today = new Date();
  const sessionType = getSessionTypeForDate(today, start);
  const status = getProgramStatus(today, start);
  currentDeload = isDeloadWeek(status);
  const alreadyDone = await isTodayLogged();
  const sessionLogRows = await getAll('sessionLog');
  const banner = motivationalBanner(daysSinceLastSession(sessionLogRows, today));

  if (state.category === null) {
    state.category = defaultCategoryFor(sessionType);
  }

  // On days the fixed schedule wouldn't naturally assign a gym letter (e.g.
  // browsing "Gimnàs" manually on a Tuesday), default to A.
  const letter = getGymLetterForDate(today, start) ?? 'A';

  let body;
  if (state.category === 'gym') {
    body = await strengthSessionHtml(letter, status, alreadyDone, 'gym', '');
  } else if (state.category === 'casa') {
    body = await strengthSessionHtml(letter, status, alreadyDone, state.casaVariant, casaVariantToggle());
  } else if (state.category === 'outdoor') {
    body = outdoorHtml(alreadyDone);
  } else {
    body = recoveryHtml(alreadyDone);
  }

  const summaryCard = await todaySummaryCardHtml(state, letter, alreadyDone);
  const isStrength = state.category === 'gym' || state.category === 'casa';
  const variant = state.category === 'gym' ? 'gym' : state.casaVariant;
  const coach = isStrength ? await coachCardHtml(letter, variant, status) : '';
  container.innerHTML = `${banner}${searchBarHtml(dashboardSearchTerm)}${searchResultsHtml(dashboardSearchTerm)}${summaryCard}${categorySelector()}${coach}${body}`;
  attachTodayListeners(container);
  const startBtn = container.querySelector('#wp-start');
  if (startBtn) {
    startBtn.addEventListener('click', () => openWorkoutPlayer({
      letter, variant, status, deload: currentDeload,
      onDone: async () => { await markTodayDone(getMarkDonePayload(state)); renderTodayScreen(container); },
      onClose: () => renderTodayScreen(container),
    }));
  }
}

function attachTodayListeners(container) {
  container.querySelectorAll('[data-category]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.category = btn.dataset.category;
      renderTodayScreen(container);
    });
  });
  const searchInput = container.querySelector('#dashboard-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      dashboardSearchTerm = e.target.value;
      const cursorPos = e.target.selectionStart;
      renderTodayScreen(container).then(() => {
        const newInput = container.querySelector('#dashboard-search');
        newInput.focus();
        newInput.setSelectionRange(cursorPos, cursorPos);
      });
    });
  }
  container.querySelectorAll('[data-search-kind]').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.dataset.searchKind === 'exercise') {
        presetExerciseSearch(el.dataset.searchId, el.dataset.searchName);
        document.querySelector('.tab-btn[data-tab="exercises"]').click();
      } else {
        presetFoodGroup(el.dataset.searchId);
        document.querySelector('.tab-btn[data-tab="diet"]').click();
      }
    });
  });
  container.querySelectorAll('[data-casa-variant]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.casaVariant = btn.dataset.casaVariant;
      renderTodayScreen(container);
    });
  });
  container.querySelectorAll('[data-outdoor]').forEach((el) => {
    el.addEventListener('change', () => {
      state.outdoorOptionId = el.dataset.outdoor;
      renderTodayScreen(container);
    });
  });
  container.querySelectorAll('[data-recovery]').forEach((el) => {
    el.addEventListener('change', () => {
      state.recoveryOptionId = el.dataset.recovery;
      renderTodayScreen(container);
    });
  });
  container.querySelectorAll('[data-expand-id]').forEach((el) => {
    el.addEventListener('click', () => {
      state.expandedId = state.expandedId === el.dataset.expandId ? null : el.dataset.expandId;
      renderTodayScreen(container);
    });
  });
  container.querySelectorAll('[data-expand-warmup]').forEach((el) => {
    el.addEventListener('click', () => {
      const idx = Number(el.dataset.expandWarmup);
      state.expandedWarmup = state.expandedWarmup === idx ? null : idx;
      renderTodayScreen(container);
    });
  });
  container.querySelectorAll('[data-expand-cooldown]').forEach((el) => {
    el.addEventListener('click', () => {
      const idx = Number(el.dataset.expandCooldown);
      state.expandedCooldown = state.expandedCooldown === idx ? null : idx;
      renderTodayScreen(container);
    });
  });
  attachSetLoggerListeners(container);
  container.querySelectorAll('[data-alt-toggle]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.altToggle;
      if (state.altOn.has(id)) state.altOn.delete(id);
      else state.altOn.add(id);
      renderTodayScreen(container);
    });
  });
  const techToggle = container.querySelector('[data-toggle-techniques]');
  if (techToggle) {
    techToggle.addEventListener('click', () => {
      state.techniquesOpen = !state.techniquesOpen;
      renderTodayScreen(container);
    });
  }
  container.querySelectorAll('[data-technique-timer]').forEach((btn) => {
    btn.addEventListener('click', () => startRestTimer(Number(btn.dataset.techniqueTimer)));
  });
  const markBtn = container.querySelector('#mark-done');
  if (markBtn) {
    markBtn.addEventListener('click', async () => {
      await markTodayDone(getMarkDonePayload(state));
      renderTodayScreen(container);
    });
  }
}
