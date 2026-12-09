// Per-set logging (kg × reps × RPE) inside an expanded exercise, with the
// load suggestion and stagnation warning from js/data/progression.js.
import { getAllByIndex, put } from '../db.js';
import { parseRepRange, groupByDate, isStagnant, fmtKg, platesPerSide } from '../data/progression.js';
import { prescribe, trainingSessions, loadStepFor, ACTION_LABEL, restSecondsFor as coachRest } from '../data/coach.js';
import { startRestTimer } from './restTimer.js';
import { todayIso } from '../utils/date.js';

const RPE_OPTIONS = [6, 7, 8, 9, 10];

// Values typed but not yet saved with ✓, so a re-render of the screen (opening
// another exercise, the warm-up, the alternative…) doesn't wipe them.
// Key: `${date}|${logId}|${setIndex}` → { weight, reps, rpe } as strings.
const drafts = new Map();

function draftKey(date, logId, setIndex) {
  return `${date}|${logId}|${setIndex}`;
}


function shortDate(iso) {
  const [, m, d] = iso.split('-');
  return `${Number(d)}/${Number(m)}`;
}

// Heavier, low-rep work gets a longer default rest.
export function restSecondsFor(range) {
  if (!range || range.unit !== 'reps') return 60;
  return coachRest(`${range.min}-${range.max}`);
}

function unitLabel(range) {
  if (!range || range.unit === 'reps') return 'reps';
  return range.unit === 's' ? 'seg' : 'm';
}

function fmtSet(s, range) {
  const amount = `${s.reps}${range && range.unit !== 'reps' ? ` ${unitLabel(range)}` : ''}`;
  return s.weight ? `${fmtKg(s.weight)}×${amount}` : amount;
}

const SUGGESTION_STYLE = {
  increase: 'border-left-color: var(--color-success, #4caf50);',
  harder: 'border-left-color: var(--color-success, #4caf50);',
  decrease: 'border-left-color: var(--color-danger, #e57373);',
  deload: 'border-left-color: #a9c4ee;',
  new: 'border-left-color: var(--color-border);',
};

const BARS = [
  { kg: 20, label: 'Barra olímpica (20 kg)' },
  { kg: 10, label: 'Barra EZ (10 kg)' },
  { kg: 8, label: 'Barra EZ (8 kg)' },
];

function platesText(total, bar) {
  const r = platesPerSide(total, bar);
  if (!r) return total ? `Menys que la barra (${bar} kg)` : 'Escriu els kg de la sèrie';
  const plates = r.plates.length ? r.plates.map(fmtKg).join(' + ') : 'cap disc';
  const rest = r.remainder > 0 ? ` (falten ${fmtKg(r.remainder)} kg per costat)` : '';
  return `A cada costat: <strong>${plates}</strong>${rest}`;
}

// `exerciseId` is the log key: the original exercise id, or `${id}__alt` when
// the "machine busy" alternative is in use, so the two keep separate loads.
export async function setLoggerHtml(exerciseId, setCount, repsText, { deload = false } = {}) {
  const range = parseRepRange(repsText);
  const today = todayIso();
  const allRows = await getAllByIndex('setLog', 'exerciseId', exerciseId);
  const sessions = groupByDate(allRows);
  const todaySession = sessions.find((s) => s.date === today);
  const previous = sessions.filter((s) => s.date < today).at(-1);
  const lastTraining = trainingSessions(allRows, today).at(-1);
  const rx = prescribe({ lastSets: lastTraining?.sets, repsText, setCount, step: loadStepFor(exerciseId), deload });
  const suggestion = { action: rx.action, message: rx.why ? `<strong>${ACTION_LABEL[rx.action]}${rx.headline ? ` · ${rx.headline}` : ''}.</strong> ${rx.why}` : '' };
  const stagnant = isStagnant(sessions.filter((s) => s.date < today), today);
  const prefillKg = rx.sets[0]?.weight ?? (previous ? Math.max(...previous.sets.map((s) => s.weight || 0)) : '');

  const rows = [];
  for (let i = 0; i < setCount; i += 1) {
    const logged = todaySession?.sets.find((s) => s.setIndex === i);
    const draft = drafts.get(draftKey(today, exerciseId, i));
    const kg = draft?.weight ?? (logged ? logged.weight : (rx.sets[i]?.weight ?? prefillKg));
    const repsVal = draft?.reps ?? (logged ? logged.reps : '');
    const rpeVal = draft?.rpe ?? (logged?.rpe != null ? String(logged.rpe) : '');
    rows.push(`
      <div class="set-row${logged && !draft ? ' saved' : ''}" data-set-row="${i}">
        <span class="set-num">${i + 1}</span>
        <input type="number" inputmode="decimal" step="0.5" min="0" data-set-field="weight" value="${kg === 0 || kg ? kg : ''}" placeholder="kg" aria-label="Sèrie ${i + 1}, kg">
        <input type="number" inputmode="numeric" step="1" min="0" data-set-field="reps" value="${repsVal}" placeholder="${rx.sets[i]?.reps ?? (range ? range.max : '')}" aria-label="Sèrie ${i + 1}, ${unitLabel(range)}">
        <select data-set-field="rpe" aria-label="Sèrie ${i + 1}, esforç RPE">
          <option value="">RPE</option>
          ${RPE_OPTIONS.map((r) => `<option value="${r}" ${rpeVal === String(r) ? 'selected' : ''}>${r}</option>`).join('')}
        </select>
        <button type="button" class="set-save" data-set-save="${i}" aria-label="Desa la sèrie ${i + 1}">✓</button>
      </div>
    `);
  }

  return `
    <div class="set-logger" data-set-logger="${exerciseId}" data-reps-text="${repsText}"${deload ? ' data-deload="1"' : ''}>
      ${suggestion.message ? `<div class="set-suggestion" style="${SUGGESTION_STYLE[suggestion.action] ?? 'border-left-color: var(--color-primary);'}">${suggestion.message}</div>` : ''}
      ${stagnant ? `<div class="set-suggestion" style="border-left-color: var(--color-danger, #e57373);"><strong>Fa un mes que no avances en aquest exercici.</strong> Cal pujar repeticions o kg aquesta setmana.</div>` : ''}
      ${previous ? `<p class="set-previous">Última vegada (${shortDate(previous.date)}): ${previous.sets.map((s) => fmtSet(s, range)).join(' · ')}</p>` : ''}
      <div class="set-head"><span>#</span><span>kg</span><span>${unitLabel(range)}</span><span>Esforç</span><span></span></div>
      ${rows.join('')}
      ${range && range.unit === 'reps' ? `
        <details class="plate-calc">
          <summary>Calculadora de discos</summary>
          <select data-plate-bar aria-label="Barra">${BARS.map((b) => `<option value="${b.kg}">${b.label}</option>`).join('')}</select>
          <p data-plate-out>${platesText(Number(prefillKg) || 0, 20)}</p>
        </details>` : ''}
      <p class="set-help">Esforç (RPE): 7 = et queden 3 reps · 8 = 2 · 9 = 1 · 10 = no en podies fer cap més. Apunta't a 7–10.</p>
    </div>
  `;
}

export function attachSetLoggerListeners(container) {
  container.querySelectorAll('[data-set-save]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const row = btn.closest('[data-set-row]');
      const logger = btn.closest('[data-set-logger]');
      const exerciseId = logger.dataset.setLogger;
      const setIndex = Number(row.dataset.setRow);
      const field = (name) => row.querySelector(`[data-set-field="${name}"]`).value;
      const weight = parseFloat(field('weight'));
      const reps = parseInt(field('reps'), 10);
      const rpe = parseInt(field('rpe'), 10);
      if (!Number.isFinite(reps) || reps <= 0) {
        row.querySelector('[data-set-field="reps"]').focus();
        return;
      }
      const date = todayIso();
      await put('setLog', {
        id: `${date}|${exerciseId}|${setIndex}`,
        date,
        exerciseId,
        setIndex,
        weight: Number.isFinite(weight) ? weight : 0,
        reps,
        rpe: Number.isFinite(rpe) ? rpe : null,
        loggedAt: new Date().toISOString(),
        ...(logger.dataset.deload ? { deload: true } : {}),
      });
      if (Number.isFinite(weight) && weight > 0 && !exerciseId.includes('__')) {
        // Keep the single "weight I use" field of the exercise library in sync.
        await put('exerciseWeights', { exerciseId, weight, updatedAt: new Date().toISOString() });
      }
      drafts.delete(draftKey(date, exerciseId, setIndex));
      row.classList.add('saved');
      // Keep the "n/total" pill on the exercise row in step.
      const pill = logger.closest('.checkbox-row')?.querySelector('.sets-pill');
      if (pill) {
        const total = logger.querySelectorAll('[data-set-row]').length;
        const savedCount = logger.querySelectorAll('[data-set-row].saved').length;
        const complete = savedCount >= total;
        pill.textContent = complete ? '✓' : `${savedCount}/${total}`;
        pill.classList.toggle('complete', complete);
        pill.setAttribute('aria-label', `${savedCount} de ${total} sèries desades`);
      }
      // Carry the load to the next empty set so only reps need typing.
      const next = logger.querySelector(`[data-set-row="${setIndex + 1}"]`);
      if (next && !next.classList.contains('saved') && Number.isFinite(weight)) {
        const nextKg = next.querySelector('[data-set-field="weight"]');
        nextKg.value = weight;
        nextKg.dispatchEvent(new Event('input'));
      }
      startRestTimer(restSecondsFor(parseRepRange(logger.dataset.repsText)));
    });
  });
  // Remember unsaved values; editing a saved set marks it unsaved again.
  container.querySelectorAll('[data-set-logger] [data-set-field]').forEach((inp) => {
    const save = () => {
      const row = inp.closest('[data-set-row]');
      const logId = inp.closest('[data-set-logger]').dataset.setLogger;
      const val = (name) => row.querySelector(`[data-set-field="${name}"]`).value;
      drafts.set(draftKey(todayIso(), logId, Number(row.dataset.setRow)), { weight: val('weight'), reps: val('reps'), rpe: val('rpe') });
      row.classList.remove('saved');
    };
    inp.addEventListener('input', save);
    inp.addEventListener('change', save);
  });
  // Plate calculator follows whichever kg box was touched last.
  container.querySelectorAll('[data-set-logger]').forEach((logger) => {
    const out = logger.querySelector('[data-plate-out]');
    const barSel = logger.querySelector('[data-plate-bar]');
    if (!out) return;
    let lastKg = parseFloat(logger.querySelector('[data-set-field="weight"]')?.value) || 0;
    const update = () => { out.innerHTML = platesText(lastKg, Number(barSel.value)); };
    barSel.addEventListener('change', update);
    logger.querySelectorAll('[data-set-field="weight"]').forEach((inp) => {
      inp.addEventListener('input', () => { lastKg = parseFloat(inp.value) || 0; update(); });
      inp.addEventListener('focus', () => { lastKg = parseFloat(inp.value) || 0; update(); });
    });
  });
  // Typing in the inputs must not toggle the exercise open/closed.
  container.querySelectorAll('.set-logger').forEach((el) => {
    el.addEventListener('click', (e) => e.stopPropagation());
  });
}
