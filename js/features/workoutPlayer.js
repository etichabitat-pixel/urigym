// Guided workout: full screen, one set at a time. Shows the coach's target
// for the set, logs kg × reps × effort with one tap, runs the rest countdown
// and ends with a summary (records, goals reached, volume).
// Sets are saved in the same setLog rows as the list view, so both stay in
// step and an interrupted session resumes where it was.
import { getAllByIndex, put } from '../db.js';
import { WORKOUTS, getSetsForPhase } from '../data/workouts.js';
import { getExerciseById } from '../data/exercises.js';
import { parseRepRange, fmtKg } from '../data/progression.js';
import {
  prescribe, adjustNextSet, trainingSessions, loadStepFor, ACTION_LABEL,
  sessionRecords, sessionVolume, restSecondsFor,
} from '../data/coach.js';
import { loadGoals } from './strengthGoals.js';
import { renderExerciseVisual } from './exerciseVisual.js';
import { icon } from '../data/icons.js';
import { todayIso } from '../utils/date.js';

const STORE_KEY = 'urigym-workout';
const RPE = [
  { v: 6, t: 'Fàcil' },
  { v: 7, t: 'En quedaven 3' },
  { v: 8, t: 'En quedaven 2' },
  { v: 9, t: 'En quedava 1' },
  { v: 10, t: 'Al límit' },
];

let wp = null; // running session
let timerId = null;

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function persist() {
  if (!wp) return;
  localStorage.setItem(STORE_KEY, JSON.stringify({
    date: wp.date, letter: wp.letter, variant: wp.variant, startedAt: wp.startedAt,
    idx: wp.idx, alt: [...wp.alt], skipped: [...wp.skipped],
  }));
}

export function savedWorkout() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    return s && s.date === todayIso() ? s : null;
  } catch {
    return null;
  }
}

function clearSaved() {
  localStorage.removeItem(STORE_KEY);
}

function logIdFor(ex, variant, useAlt) {
  if (variant !== 'gym') return `${ex.id}__casa`;
  return useAlt ? `${ex.id}__alt` : ex.id;
}

async function buildItem(item, variant, phase, deload, useAlt) {
  const ex = getExerciseById(item.exerciseId);
  const alt = variant === 'gym' && useAlt && ex.gymAlt ? ex.gymAlt : null;
  const version = variant === 'casaCurt' ? ex.homeShort : variant === 'casaComplet' ? ex.homeFull : alt;
  const logId = logIdFor(ex, variant, Boolean(alt));
  const baseSets = getSetsForPhase(item.baseSets, phase);
  const setCount = deload ? Math.max(2, baseSets - 1) : baseSets;
  const rows = await getAllByIndex('setLog', 'exerciseId', logId);
  const today = todayIso();
  const sessions = trainingSessions(rows, today);
  const last = sessions.at(-1);
  const step = loadStepFor(logId);
  const rx = prescribe({ lastSets: last?.sets, repsText: item.reps, setCount, step, deload });
  return {
    ex, version, logId, repsText: item.reps, range: parseRepRange(item.reps), setCount, step, rx,
    targets: rx.sets.map((s) => ({ ...s, note: '' })),
    last, history: rows,
    done: rows.filter((r) => r.date === today).sort((a, b) => a.setIndex - b.setIndex),
    name: version ? version.name : ex.name,
    videoUrl: version?.videoUrl ?? ex.videoUrl,
  };
}

function nextSetIndex(item) {
  for (let i = 0; i < item.setCount; i += 1) if (!item.done.some((d) => d.setIndex === i)) return i;
  return -1;
}

function totals() {
  const sets = wp.items.reduce((t, it) => t + it.setCount, 0);
  const done = wp.items.reduce((t, it) => t + Math.min(it.setCount, it.done.length), 0);
  return { sets, done };
}

function unitWord(item) {
  const u = item.range?.unit;
  return u === 's' ? 'segons' : u === 'm' ? 'metres' : 'repeticions';
}

// ---------- Rendering ----------

function shell(inner, { progress = true } = {}) {
  const t = totals();
  const segs = wp.items.map((it, i) => {
    const frac = Math.min(1, it.done.length / it.setCount);
    const cls = wp.skipped.has(i) ? 'skip' : i === wp.idx && wp.view !== 'summary' ? 'now' : '';
    return `<span class="wp-seg ${cls}"><span style="width:${Math.round(frac * 100)}%"></span></span>`;
  }).join('');
  return `
    <div class="wp-top">
      <button type="button" class="wp-icon-btn" data-wp="close" aria-label="Surt de l'entrenament (es guarda on ets)">${icon('close', 20)}</button>
      <div class="wp-top-title">Sessió ${wp.letter} · ${wp.variantLabel}</div>
      <div class="wp-top-count">${t.done}/${t.sets}</div>
    </div>
    ${progress ? `<div class="wp-segs">${segs}</div>` : ''}
    <div class="wp-body">${inner}</div>
  `;
}

function intro() {
  const est = Math.round(15 + wp.items.reduce((t, it) => t + it.setCount * (1 + restSecondsFor(it.repsText) / 60), 0));
  const t = totals();
  const resume = t.done > 0;
  return shell(`
    <div class="wp-hero">
      <div class="eyebrow">${wp.deload ? 'Setmana suau · ' : ''}${wp.phase} · setmana ${wp.week}</div>
      <h1 class="wp-h1">Sessió ${wp.letter}</h1>
      <div class="pill-row">
        <span class="pill">${icon('clock', 14)}~${est} min</span>
        <span class="pill">${wp.items.length} exercicis</span>
        <span class="pill">${t.sets} sèries</span>
      </div>
      ${wp.deload ? `<div class="wp-coach"><strong>Setmana de descàrrega.</strong> Avui toca una sèrie menys i una mica menys de pes. No és perdre el temps: és quan el cos fixa el que has guanyat.</div>` : ''}
    </div>
    <p class="section-label">El pla d'avui</p>
    <div class="wp-plan">
      ${wp.items.map((it, i) => `
        <div class="wp-plan-row${it.done.length >= it.setCount ? ' done' : ''}">
          <span class="wp-plan-n">${i + 1}</span>
          <div style="flex:1; min-width:0;">
            <div class="wp-plan-name">${esc(it.name)}</div>
            <div class="wp-plan-target">${it.setCount} × ${esc(it.rx.headline || it.repsText)}</div>
          </div>
          <span class="wp-badge wp-badge-${it.rx.action}">${ACTION_LABEL[it.rx.action] ?? ''}</span>
        </div>`).join('')}
    </div>
    <details class="wp-warm">
      <summary>${icon('recovery', 16)}Escalfament (15 min)</summary>
      <ol>
        <li>10 min de bici, cinta o el·líptica, de suau a moderat.</li>
        <li>5 min de mobilitat: malucs, espatlles, esquats sense pes.</li>
        <li>1–2 sèries suaus del primer exercici abans de la primera de veritat.</li>
      </ol>
    </details>
  `) + `
    <div class="wp-foot">
      <button type="button" class="primary wp-big" data-wp="start">${icon('play', 18)}${resume ? 'Continua on ho has deixat' : 'Comença'}</button>
    </div>`;
}

function stepper(field, value, label, step) {
  return `
    <div class="wp-step">
      <div class="wp-step-label">${label}</div>
      <div class="wp-step-row">
        <button type="button" class="wp-step-btn" data-wp-step="${field}" data-d="-${step}" aria-label="Menys ${label}">−</button>
        <input class="wp-step-val" type="number" inputmode="decimal" step="any" min="0" data-wp-field="${field}" value="${value ?? ''}" placeholder="—" aria-label="${label}">
        <button type="button" class="wp-step-btn" data-wp-step="${field}" data-d="${step}" aria-label="Més ${label}">+</button>
      </div>
    </div>`;
}

function setView() {
  const it = wp.items[wp.idx];
  const si = nextSetIndex(it);
  const target = it.targets[si] ?? it.targets.at(-1);
  const unit = it.range?.unit ?? 'reps';
  const loaded = !(target.weight === 0 && (it.last?.sets ?? []).every((s) => s.weight === 0) && it.last);
  const kgVal = wp.draft.weight ?? target.weight ?? '';
  const repsVal = wp.draft.reps ?? target.reps ?? '';
  const lastTxt = it.last ? it.last.sets.map((s) => (s.weight ? `${fmtKg(s.weight)}×${s.reps}` : `${s.reps}`)).join(' · ') : '';
  const today = it.done.map((s) => `<span class="wp-chip-done">${s.weight ? `${fmtKg(s.weight)}×` : ''}${s.reps}</span>`).join('');
  const bigTarget = `${target.reps ?? '?'}<small> ${unit === 'reps' ? 'reps' : unit === 's' ? 's' : 'm'}</small>${target.weight != null && target.weight > 0 ? `<span class="wp-at">·</span>${fmtKg(target.weight)}<small> kg</small>` : target.weight == null && unit === 'reps' ? '<span class="wp-at">·</span><small>tria el pes</small>' : ''}`;
  const canAlt = wp.variant === 'gym' && it.ex.gymAlt;
  return shell(`
    <div class="wp-ex-head">
      <div class="eyebrow">Exercici ${wp.idx + 1} de ${wp.items.length} · sèrie ${si + 1} de ${it.setCount}</div>
      <h1 class="wp-h1">${esc(it.name)}</h1>
      ${it.version ? `<div class="wp-sub">Versió de: ${esc(it.ex.name)}</div>` : ''}
    </div>
    <div class="wp-target">
      <div class="wp-target-label">Objectiu d'aquesta sèrie</div>
      <div class="wp-target-big">${bigTarget}</div>
      ${target.note ? `<div class="wp-note warn">${esc(target.note)}</div>` : si === 0 && it.rx.why ? `<div class="wp-note"><span class="wp-badge wp-badge-${it.rx.action}">${ACTION_LABEL[it.rx.action]}</span> ${esc(it.rx.why)}</div>` : ''}
    </div>
    <div class="wp-steps">
      ${loaded || unit === 'reps' ? stepper('weight', kgVal, 'kg', it.step) : ''}
      ${stepper('reps', repsVal, unit === 'reps' ? 'reps' : unit === 's' ? 'segons' : 'metres', unit === 'reps' ? 1 : 5)}
    </div>
    ${unit === 's' ? `<button type="button" class="secondary wp-hold" data-wp="hold">${icon('clock', 16)}Compte enrere de ${target.reps ?? 30} s</button>` : ''}
    <div class="wp-rpe">
      <div class="wp-step-label">Com t'ha costat?</div>
      <div class="wp-rpe-row">
        ${RPE.map((r) => `<button type="button" class="wp-rpe-btn${wp.draft.rpe === r.v ? ' on' : ''}" data-wp-rpe="${r.v}"><strong>${r.v}</strong><span>${r.t}</span></button>`).join('')}
      </div>
    </div>
    ${lastTxt || today ? `<div class="wp-history">
      ${lastTxt ? `<div><span class="muted">L'última vegada:</span> ${lastTxt}</div>` : ''}
      ${today ? `<div class="wp-today"><span class="muted">Avui:</span> ${today}</div>` : ''}
    </div>` : ''}
    <div class="wp-tools">
      ${it.videoUrl ? `<a class="video-btn small" href="${it.videoUrl}" target="_blank" rel="noopener">${icon('play', 14)}Vídeo</a>` : ''}
      <button type="button" class="wp-tool" data-wp="cues">${icon('exercises', 14)}Com es fa</button>
      ${canAlt ? `<button type="button" class="wp-tool" data-wp="alt">${wp.alt.has(it.ex.id) ? `↩ ${esc(it.ex.name)}` : 'Màquina ocupada'}</button>` : ''}
      <button type="button" class="wp-tool" data-wp="skip">Salta l'exercici</button>
    </div>
    ${wp.showCues ? `<div class="wp-cues">${renderExerciseVisual(it.ex)}<ul>${it.ex.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul><p class="muted" style="margin:8px 0 0;">Evita: ${it.ex.commonMistakes.map(esc).join(' · ')}</p></div>` : ''}
  `) + `
    <div class="wp-foot">
      <button type="button" class="primary wp-big" data-wp="save">${icon('check', 20)}Sèrie feta</button>
    </div>`;
}

function ring(left, total) {
  const r = 88;
  const c = 2 * Math.PI * r;
  const frac = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return `
    <svg class="wp-ring" viewBox="0 0 200 200" aria-hidden="true">
      <circle cx="100" cy="100" r="${r}" class="wp-ring-bg"/>
      <circle cx="100" cy="100" r="${r}" class="wp-ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}"/>
    </svg>`;
}

function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function restView() {
  const it = wp.items[wp.idx];
  const si = nextSetIndex(it);
  const nextIt = si === -1 ? wp.items[nextActive(wp.idx + 1)] : it;
  const nextSi = si === -1 ? 0 : si;
  const nt = nextIt ? (nextIt.targets[nextSi] ?? nextIt.targets.at(-1)) : null;
  const left = wp.restEndsAt - Date.now();
  const label = wp.timerKind === 'hold' ? 'Aguanta' : left > 0 ? 'Descans' : 'Som-hi!';
  return shell(`
    <div class="wp-rest">
      <div class="wp-ring-wrap">
        ${ring(left, wp.restTotal)}
        <div class="wp-ring-text">
          <div class="wp-ring-label" data-wp-label>${label}</div>
          <div class="wp-ring-time" data-wp-time>${fmtClock(left)}</div>
        </div>
      </div>
      ${wp.lastMsg ? `<div class="wp-coach">${wp.lastMsg}</div>` : ''}
      ${nt && wp.timerKind !== 'hold' ? `
        <div class="wp-next">
          <div class="eyebrow">Següent</div>
          <div class="wp-next-name">${esc(nextIt.name)} · sèrie ${nextSi + 1}</div>
          <div class="wp-next-target">${nt.reps ?? '?'} ${nextIt.range?.unit === 's' ? 's' : nextIt.range?.unit === 'm' ? 'm' : 'reps'}${nt.weight ? ` · ${fmtKg(nt.weight)} kg` : ''}</div>
        </div>` : ''}
    </div>
  `) + `
    <div class="wp-foot wp-foot-2">
      <button type="button" class="secondary" data-wp="plus15">+15 s</button>
      <button type="button" class="primary" data-wp="${wp.timerKind === 'hold' ? 'holdEnd' : 'restEnd'}">${wp.timerKind === 'hold' ? 'Fet' : 'Continua'}</button>
    </div>`;
}

function summaryView() {
  const s = wp.summary;
  const mins = Math.max(1, Math.round((Date.now() - wp.startedAt) / 60000));
  return shell(`
    <div class="wp-done">
      <div class="wp-done-badge">${icon('check', 40)}</div>
      <h1 class="wp-h1" style="text-align:center;">Sessió ${wp.letter} completada</h1>
      <p class="wp-sub" style="text-align:center;">${esc(s.coachLine)}</p>
      <div class="stat-strip">
        <div><strong>${mins}</strong><span>minuts</span></div>
        <div><strong>${s.sets}</strong><span>sèries</span></div>
        <div><strong>${s.volume.toLocaleString('ca-ES')}</strong><span>kg moguts</span></div>
      </div>
      ${s.goals.length ? `<p class="section-label">Fites aconseguides</p>${s.goals.map((g) => `
        <div class="wp-win gold">${icon('check', 18)}<div><strong>${esc(g.name)}: ${fmtKg(g.weight)} kg × ${g.reps}</strong><span>Fita de ${g.kind === 'long' ? '12' : '4'} setmanes. Ja en tens una de nova.</span></div></div>`).join('')}` : ''}
      ${s.records.length ? `<p class="section-label">Rècords</p>${s.records.map((r) => `
        <div class="wp-win">${icon('progress', 18)}<div><strong>${esc(r.name)}</strong><span>${r.kind === 'e1rm' ? `Màxim estimat a 1 repetició: ${fmtKg(r.value)} kg (abans ${fmtKg(r.before)} kg)` : `${r.value} (abans ${r.before})`}</span></div></div>`).join('')}` : ''}
      ${s.improved.length ? `<p class="section-label">Has superat l'última vegada</p><div class="wp-improved">${s.improved.map((n) => `<span class="pill">${esc(n)}</span>`).join('')}</div>` : ''}
      <div class="wp-coach"><strong>Ara:</strong> estiraments 5 min i proteïna en el proper àpat. La propera sessió ja tindrà els objectius actualitzats.</div>
    </div>
  `, { progress: false }) + `
    <div class="wp-foot">
      <button type="button" class="primary wp-big" data-wp="finish">${icon('check', 20)}Desa i marca la sessió com a feta</button>
    </div>`;
}

function nextActive(from) {
  for (let i = from; i < wp.items.length; i += 1) {
    if (!wp.skipped.has(i) && nextSetIndex(wp.items[i]) !== -1) return i;
  }
  return -1;
}

function firstActive() {
  const i = nextActive(0);
  return i;
}

// ---------- Flow ----------

function render() {
  const el = document.getElementById('wp');
  if (!el || !wp) return;
  const html = wp.view === 'intro' ? intro() : wp.view === 'set' ? setView() : wp.view === 'rest' ? restView() : summaryView();
  el.innerHTML = html;
  el.scrollTop = 0;
  attach(el);
}

function startTimer(seconds, kind) {
  wp.view = 'rest';
  wp.timerKind = kind;
  wp.restTotal = seconds * 1000;
  wp.restEndsAt = Date.now() + seconds * 1000;
  let buzzed = false;
  if (timerId) clearInterval(timerId);
  timerId = setInterval(() => {
    const el = document.getElementById('wp');
    if (!el || !wp || wp.view !== 'rest') { clearInterval(timerId); timerId = null; return; }
    const left = wp.restEndsAt - Date.now();
    const t = el.querySelector('[data-wp-time]');
    if (t) t.textContent = fmtClock(left);
    const fg = el.querySelector('.wp-ring-fg');
    if (fg) {
      const c = 2 * Math.PI * 88;
      fg.setAttribute('stroke-dashoffset', String(c * (1 - Math.max(0, left / wp.restTotal))));
    }
    if (left <= 0 && !buzzed) {
      buzzed = true;
      el.querySelector('[data-wp-label]').textContent = kind === 'hold' ? 'Temps!' : 'Som-hi!';
      el.querySelector('.wp-ring-wrap')?.classList.add('ready');
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    }
  }, 250);
  render();
}

async function saveSet() {
  const it = wp.items[wp.idx];
  const si = nextSetIndex(it);
  if (si === -1) return;
  const root = document.getElementById('wp');
  const kg = parseFloat(root.querySelector('[data-wp-field="weight"]')?.value);
  const reps = parseFloat(root.querySelector('[data-wp-field="reps"]')?.value);
  if (!Number.isFinite(reps) || reps <= 0) {
    root.querySelector('[data-wp-field="reps"]')?.focus();
    return;
  }
  const date = todayIso();
  const row = {
    id: `${date}|${it.logId}|${si}`,
    date,
    exerciseId: it.logId,
    setIndex: si,
    weight: Number.isFinite(kg) ? kg : 0,
    reps: Math.round(reps),
    rpe: wp.draft.rpe ?? null,
    loggedAt: new Date().toISOString(),
    ...(wp.deload ? { deload: true } : {}),
  };
  await put('setLog', row);
  if (row.weight > 0 && !it.logId.includes('__')) {
    await put('exerciseWeights', { exerciseId: it.logId, weight: row.weight, updatedAt: row.loggedAt });
  }
  it.done = [...it.done.filter((d) => d.setIndex !== si), row].sort((a, b) => a.setIndex - b.setIndex);
  wp.draft = {};
  wp.showCues = false;

  // Coach feedback on the set just done, and the next set's target.
  const target = it.targets[si] ?? {};
  const nsi = nextSetIndex(it);
  wp.lastMsg = '';
  if (nsi !== -1) {
    const adj = adjustNextSet(it.targets[nsi], row, it.repsText, it.step);
    it.targets[nsi] = adj;
    if (adj.note) wp.lastMsg = adj.note;
    else if (target.reps && row.reps >= target.reps) wp.lastMsg = row.rpe && row.rpe <= 7 ? 'Objectiu fet i amb marge. Mantén la tècnica a la següent.' : 'Objectiu fet. Respira i recupera.';
    else if (target.reps && row.reps < target.reps) wp.lastMsg = `${row.reps} de ${target.reps}. Cap problema: a la següent, les mateixes ganes.`;
  } else {
    wp.lastMsg = `${it.name}: fet.`;
  }
  persist();

  const more = nsi !== -1 || nextActive(wp.idx + 1) !== -1;
  if (!more) {
    await finishSummary();
    return;
  }
  if (nsi === -1) wp.idx = nextActive(wp.idx + 1);
  startTimer(restSecondsFor(it.repsText), 'rest');
}

async function finishSummary() {
  if (timerId) clearInterval(timerId);
  timerId = null;
  const today = todayIso();
  const todayByLog = {};
  const histByLog = {};
  for (const it of wp.items) {
    if (it.done.length) todayByLog[it.logId] = it.done;
    histByLog[it.logId] = it.history;
  }
  const records = sessionRecords(todayByLog, histByLog, today).map((r) => ({
    ...r, name: wp.items.find((i) => i.logId === r.logId)?.name ?? r.logId,
  }));
  const improved = wp.items.filter((it) => {
    if (!it.last || !it.done.length) return false;
    const vol = (sets) => sets.reduce((t, s) => t + (s.weight || 0) * s.reps + s.reps * 0.01, 0);
    return vol(it.done) > vol(it.last.sets);
  }).map((it) => it.name);
  const all = wp.items.flatMap((it) => it.done);
  const { newlyAchieved, list } = await loadGoals();
  const goals = newlyAchieved.map((g) => ({ ...g, name: list.find((x) => x.logId === g.logId)?.name ?? g.logId }));
  const coachLine = goals.length ? 'Has aconseguit una fita. Això és constància de veritat.'
    : records.length ? `${records.length === 1 ? 'Un rècord nou' : `${records.length} rècords nous`} avui. Vas en la bona direcció.`
      : improved.length ? `Has superat l'última sessió en ${improved.length} exercici${improved.length > 1 ? 's' : ''}.`
        : 'Sessió feta. La constància és el que fa el canvi.';
  wp.summary = { records, improved, goals, sets: all.length, volume: sessionVolume(all), coachLine };
  wp.view = 'summary';
  render();
}

function attach(el) {
  el.querySelectorAll('[data-wp]').forEach((b) => b.addEventListener('click', async () => {
    const a = b.dataset.wp;
    if (a === 'close') return closePlayer();
    if (a === 'start') {
      const i = firstActive();
      if (i === -1) return finishSummary();
      wp.idx = i;
      wp.view = 'set';
      persist();
      return render();
    }
    if (a === 'save') return saveSet();
    if (a === 'restEnd' || a === 'holdEnd') {
      if (timerId) clearInterval(timerId);
      timerId = null;
      if (a === 'holdEnd') {
        const it = wp.items[wp.idx];
        const target = it.targets[nextSetIndex(it)];
        const elapsed = Math.round((Date.now() - (wp.restEndsAt - wp.restTotal)) / 1000);
        wp.draft.reps = Math.min(elapsed, target?.reps ?? elapsed);
      }
      wp.view = 'set';
      return render();
    }
    if (a === 'plus15') { wp.restEndsAt += 15000; wp.restTotal += 15000; return; }
    if (a === 'hold') {
      const it = wp.items[wp.idx];
      const target = it.targets[nextSetIndex(it)];
      captureDraft(el);
      return startTimer(target?.reps ?? 30, 'hold');
    }
    if (a === 'cues') { captureDraft(el); wp.showCues = !wp.showCues; return render(); }
    if (a === 'skip') {
      wp.skipped.add(wp.idx);
      wp.draft = {};
      const n = nextActive(wp.idx + 1);
      persist();
      if (n === -1) return finishSummary();
      wp.idx = n;
      return render();
    }
    if (a === 'alt') {
      const it = wp.items[wp.idx];
      if (wp.alt.has(it.ex.id)) wp.alt.delete(it.ex.id); else wp.alt.add(it.ex.id);
      wp.items[wp.idx] = await buildItem(wp.template[wp.idx], wp.variant, wp.phase, wp.deload, wp.alt.has(it.ex.id));
      wp.draft = {};
      persist();
      return render();
    }
    if (a === 'finish') {
      const done = wp.onDone;
      clearSaved();
      closePlayer(true);
      if (done) await done();
    }
  }));
  el.querySelectorAll('[data-wp-step]').forEach((b) => b.addEventListener('click', () => {
    const input = el.querySelector(`[data-wp-field="${b.dataset.wpStep}"]`);
    const cur = parseFloat(input.value);
    const d = parseFloat(b.dataset.d);
    const base = Number.isFinite(cur) ? cur : 0;
    const v = Math.max(0, Math.round((base + d) * 100) / 100);
    input.value = v;
    wp.draft[b.dataset.wpStep] = v;
  }));
  el.querySelectorAll('[data-wp-field]').forEach((inp) => inp.addEventListener('input', () => {
    const v = parseFloat(inp.value);
    wp.draft[inp.dataset.wpField] = Number.isFinite(v) ? v : null;
  }));
  el.querySelectorAll('[data-wp-rpe]').forEach((b) => b.addEventListener('click', () => {
    const v = Number(b.dataset.wpRpe);
    wp.draft.rpe = wp.draft.rpe === v ? null : v;
    el.querySelectorAll('[data-wp-rpe]').forEach((x) => x.classList.toggle('on', Number(x.dataset.wpRpe) === wp.draft.rpe));
  }));
}

function captureDraft(el) {
  for (const f of ['weight', 'reps']) {
    const v = parseFloat(el.querySelector(`[data-wp-field="${f}"]`)?.value);
    if (Number.isFinite(v)) wp.draft[f] = v;
  }
}

function closePlayer(finished = false) {
  if (timerId) clearInterval(timerId);
  timerId = null;
  if (!finished) persist();
  const onClose = wp?.onClose;
  wp = null;
  document.getElementById('wp')?.remove();
  document.body.classList.remove('wp-open');
  if (onClose) onClose();
}

const VARIANT_LABEL = { gym: 'Gimnàs', casaCurt: 'Casa curta', casaComplet: 'Casa completa' };

// Opens the guided session. `status` = { phase, week }; `deload` boolean.
export async function openWorkoutPlayer({ letter, variant, status, deload, onDone, onClose }) {
  const saved = savedWorkout();
  const same = saved && saved.letter === letter && saved.variant === variant;
  const template = WORKOUTS[letter][variant];
  const alt = new Set(same ? saved.alt : []);
  const items = await Promise.all(template.map((item) => buildItem(item, variant, status.phase, deload, alt.has(item.exerciseId))));
  wp = {
    date: todayIso(), letter, variant, variantLabel: VARIANT_LABEL[variant], template, items,
    phase: status.phase, week: status.week, deload,
    startedAt: same ? saved.startedAt : Date.now(),
    idx: same ? saved.idx : 0,
    skipped: new Set(same ? saved.skipped ?? [] : []),
    alt, view: 'intro', draft: {}, onDone, onClose,
  };
  let el = document.getElementById('wp');
  if (!el) {
    el = document.createElement('div');
    el.id = 'wp';
    el.className = 'wp';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', `Entrenament: sessió ${letter}`);
    document.body.appendChild(el);
  }
  document.body.classList.add('wp-open');
  persist();
  render();
}

// Targets for a session without opening the player (Today / Home cards).
export async function sessionPreview({ letter, variant, status, deload }) {
  const saved = savedWorkout();
  const alt = new Set(saved && saved.letter === letter && saved.variant === variant ? saved.alt : []);
  return Promise.all(WORKOUTS[letter][variant].map((item) => buildItem(item, variant, status.phase, deload, alt.has(item.exerciseId))));
}
