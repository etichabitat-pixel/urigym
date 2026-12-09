import { getAll, put, get, del } from '../db.js';
import { getProgramStatus, getExpectedSessionsForWeek, WEEKDAY_SCHEDULE } from '../data/program.js';
import { icon } from '../data/icons.js';
import { calculateTargets, getCurrentProfile, saveWeighIn, ACTIVITY_OPTIONS, PHASE_OPTIONS, phaseById, parseKidsAges } from '../data/profile.js';
import { dailyWeights, weightSummary, weighInDue, bmi, daysBetween } from '../data/weightStats.js';
import { OUTDOOR_OPTIONS } from '../data/outdoor.js';
import { exerciseProgress, weeklyVolume } from '../data/strengthStats.js';
import { loadGoals } from './strengthGoals.js';
import { fmtKg } from '../data/progression.js';
import { getExerciseById } from '../data/exercises.js';
import { getWorkoutUsagesForExercise } from '../data/workouts.js';
import { parseRepRange } from '../data/progression.js';
import { RECOVERY_OPTIONS } from '../data/recovery.js';
import { isoDate } from '../utils/date.js';

// What can be logged for a past day, built from the activity data so new
// options appear here automatically.
const LOG_OPTIONS = [
  { value: 'gym|gym', label: 'Gimnàs' },
  { value: 'gym|casaCurt', label: 'Casa (curt)' },
  { value: 'gym|casaComplet', label: 'Casa (complet)' },
  ...OUTDOOR_OPTIONS.map((o) => ({ value: `outdoor|${o.id}`, label: `Aire lliure — ${o.name}` })),
  ...RECOVERY_OPTIONS.map((o) => ({ value: `recovery|${o.id}`, label: `Recuperació — ${o.name}` })),
];

// 'summary' | 'weight' | 'strength' | 'sheet'
let view = 'summary';

export function presetProgressView(v) {
  view = v;
}


function startOfWeekDate(date) {
  const day = date.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(date);
  monday.setDate(date.getDate() + diffToMonday);
  monday.setHours(0, 0, 0, 0);
  return monday;
}

async function getWeekCompletion(startDate) {
  const rows = await getAll('sessionLog');
  const today = new Date();
  const weekStart = isoDate(startOfWeekDate(today));
  const expected = getExpectedSessionsForWeek(today, startDate);
  const todayIsoStr = isoDate(today);
  // Count distinct days, not rows: duplicates (double tap, merged backups) count once.
  const doneThisWeek = new Set(rows.filter((r) => r.completed && r.date >= weekStart && r.date <= todayIsoStr).map((r) => r.date)).size;
  const streak = getWeekStreak(rows, startDate, today);
  return { doneThisWeek, expected, streak };
}

function getWeekStreak(rows, startDate, today = new Date()) {
  const completedDates = new Set(rows.filter((r) => r.completed).map((r) => r.date));
  let streak = 0;
  const weekStart = startOfWeekDate(today);
  weekStart.setDate(weekStart.getDate() - 7); // start from the most recent FULLY elapsed week, not the in-progress one
  for (let i = 0; i < 52; i++) {
    let count = 0;
    for (let d = 0; d < 7; d++) {
      const day = new Date(weekStart);
      day.setDate(weekStart.getDate() + d);
      if (completedDates.has(isoDate(day))) count += 1;
    }
    const expectedThisWeek = getExpectedSessionsForWeek(weekStart, startDate);
    if (count < expectedThisWeek) break;
    streak += 1;
    weekStart.setDate(weekStart.getDate() - 7);
  }
  return streak;
}

function fmt(n, digits = 1) {
  return Number(n).toFixed(digits).replace('.', ',');
}

function signed(n, digits = 1) {
  if (n === null || n === undefined) return '—';
  const v = fmt(Math.abs(n), digits);
  return n > 0 ? `+${v}` : n < 0 ? `−${v}` : v;
}

function shortDate(iso) {
  const [, m, d] = iso.split('-');
  return `${Number(d)}/${Number(m)}`;
}

function longDate(iso) {
  const months = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
  const [y, m, d] = iso.split('-').map(Number);
  const mon = months[m - 1];
  return `${d} ${/^[aeiouà]/.test(mon) ? "d'" : 'de '}${mon} de ${y}`;
}

// Losing weight is good here, so a drop is green and a rise is red.
function deltaClass(n) {
  if (n === null || n === undefined || Math.abs(n) < 0.05) return '';
  return n < 0 ? 'delta-down' : 'delta-up';
}

function progressBar(current, total) {
  const pct = Math.min(100, Math.round((current / total) * 100));
  return `<div class="progress-bar"><div class="progress-bar-fill" style="width:${pct}%"></div></div>`;
}

// SVG chart with real dates on the x axis: a dot per weigh-in, the weekly
// average as a line and the goal as a dashed line.
function weightChart(daily, weekly, goalKg) {
  if (daily.length < 2) return '<p class="muted-note">Afegeix almenys 2 pesades per veure la gràfica.</p>';
  const W = 320, H = 170, L = 34, R = 8, T = 10, B = 24;
  const first = daily[0].date;
  const span = Math.max(1, daysBetween(first, daily.at(-1).date));
  const values = daily.map((e) => e.weight);
  if (Number.isFinite(goalKg) && Math.abs(goalKg - values.at(-1)) <= 15) values.push(goalKg);
  let min = Math.min(...values), max = Math.max(...values);
  if (max - min < 2) { const mid = (max + min) / 2; min = mid - 1; max = mid + 1; }
  min = Math.floor(min * 2) / 2; max = Math.ceil(max * 2) / 2;
  const x = (iso) => L + (Math.min(span, Math.max(0, daysBetween(first, iso))) / span) * (W - L - R);
  const y = (kg) => T + (1 - (kg - min) / (max - min)) * (H - T - B);
  const mid = (wk) => { const d = new Date(wk + 'T00:00:00'); d.setDate(d.getDate() + 3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const avgPts = weekly.map((w) => `${x(mid(w.weekStart)).toFixed(1)},${y(w.avg).toFixed(1)}`).join(' ');
  const goalLine = values.includes(goalKg) && Number.isFinite(goalKg)
    ? `<line x1="${L}" x2="${W - R}" y1="${y(goalKg)}" y2="${y(goalKg)}" style="stroke:var(--color-accent); stroke-dasharray:4 4; stroke-width:1.5"/>
       <text x="${W - R}" y="${y(goalKg) - 4}" text-anchor="end" class="chart-label">objectiu ${fmt(goalKg)}</text>` : '';
  return `
    <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Gràfica del pes de ${shortDate(first)} a ${shortDate(daily.at(-1).date)}">
      <line x1="${L}" x2="${W - R}" y1="${y(max)}" y2="${y(max)}" class="chart-grid"/>
      <line x1="${L}" x2="${W - R}" y1="${y(min)}" y2="${y(min)}" class="chart-grid"/>
      <text x="${L - 4}" y="${y(max) + 4}" text-anchor="end" class="chart-label">${fmt(max)}</text>
      <text x="${L - 4}" y="${y(min) + 4}" text-anchor="end" class="chart-label">${fmt(min)}</text>
      <text x="${L}" y="${H - 6}" class="chart-label">${shortDate(first)}</text>
      <text x="${W - R}" y="${H - 6}" text-anchor="end" class="chart-label">${shortDate(daily.at(-1).date)}</text>
      ${goalLine}
      ${weekly.length > 1 ? `<polyline points="${avgPts}" fill="none" style="stroke:var(--color-primary); stroke-width:2.5"/>` : ''}
      ${daily.map((e) => `<circle cx="${x(e.date).toFixed(1)}" cy="${y(e.weight).toFixed(1)}" r="3" style="fill:var(--color-text-muted)"/>`).join('')}
    </svg>
    <p class="chart-legend"><span class="dot"></span> pesada &nbsp; <span class="bar"></span> mitjana setmanal${goalLine ? ' &nbsp; <span class="dash"></span> objectiu' : ''}</p>
  `;
}

async function summaryView() {
  const programRow = await get('program', 'main');
  const start = programRow ? new Date(programRow.startDate + 'T00:00:00') : new Date();
  const status = getProgramStatus(new Date(), start);
  const { doneThisWeek, expected, streak } = await getWeekCompletion(start);
  const goalMet = doneThisWeek >= expected;
  return `
    <div class="stat-row">
      <div class="card">
        <div class="stat-number" style="display:flex; align-items:center; justify-content:center; gap:6px;">${goalMet ? icon('target', 22) : ''}${doneThisWeek}/${expected}</div>
        <div class="stat-label">Sessions aquesta setmana</div>
      </div>
      <div class="card">
        <div class="stat-number" style="display:flex; align-items:center; justify-content:center; gap:6px;">${streak > 0 ? icon('flame', 22) : ''}${streak}</div>
        <div class="stat-label">${streak === 1 ? 'Setmana completa seguida' : 'Setmanes completes seguides'}</div>
      </div>
    </div>
    <div class="card">
      <h3>Aquesta setmana</h3>
      ${progressBar(doneThisWeek, expected)}
      <h3 style="margin-top:16px;">Fase ${status.phase} — setmana ${status.week} de 12</h3>
      ${progressBar(status.week, 12)}
    </div>
    <div class="card">
      <h3>Registrar un dia</h3>
      <p class="muted-note" style="margin-top:0;">Apunta un entrenament d'un dia que vas oblidar marcar (o corregeix-lo).</p>
      <div class="sheet-form">
        <label>Data<input type="date" id="log-date" value="${isoDate()}" max="${isoDate()}"></label>
        <label>Què vas fer
          <select id="log-type">${LOG_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join('')}</select>
        </label>
      </div>
      <button class="secondary" id="save-log-btn" style="margin-top:10px; width:100%; justify-content:center;">${icon('check', 16)}Marcar com a fet aquell dia</button>
      <p id="log-status" class="muted-note" aria-live="polite"></p>
    </div>
  `;
}

async function weightView() {
  const profile = await getCurrentProfile();
  const rows = await getAll('weightLog');
  const daily = dailyWeights(rows);
  const today = isoDate();
  const sum = weightSummary(daily, profile.goalWeightKg, today);
  const due = weighInDue(daily, today);

  const alertHtml = !sum?.alert ? '' : sum.alert === 'fast'
    ? `<div class="card note-card warn">Baixes més de l'1 % del pes cada setmana (${signed(sum.rate, 2)} kg/setm.). És massa ràpid: pots perdre múscul. Menja una mica més o comenta-ho amb el coach.</div>`
    : `<div class="card note-card warn">Fa 3 setmanes que la mitjana no baixa. Revisa si compleixes la dieta 6 de 7 dies i les 10.000 passes, i comenta-ho amb el coach.</div>`;

  const cards = !sum ? '' : `
    <div class="stat-grid">
      <div class="card"><div class="stat-number">${fmt(sum.current)}</div><div class="stat-label">kg ara (${shortDate(sum.currentDate)})</div></div>
      <div class="card"><div class="stat-number ${deltaClass(sum.lastWeekDelta)}">${signed(sum.lastWeekDelta)}</div><div class="stat-label">kg vs setmana anterior</div></div>
      <div class="card"><div class="stat-number ${deltaClass(sum.changeTotal)}">${signed(sum.changeTotal)}</div><div class="stat-label">kg des del ${shortDate(sum.startDate)}</div></div>
      <div class="card"><div class="stat-number">${sum.toGoal === null ? '—' : sum.toGoal <= 0 ? '✓' : fmt(sum.toGoal)}</div><div class="stat-label">${sum.toGoal === null ? 'Sense objectiu' : sum.toGoal <= 0 ? 'Objectiu assolit' : 'kg per a l\'objectiu'}</div></div>
    </div>
    <div class="card">
      <p style="margin:0;"><strong>Ritme:</strong> ${sum.rate === null ? 'calen pesades de 2 setmanes com a mínim.' : `${signed(sum.rate, 2)} kg per setmana (mitjana de les últimes setmanes).`}</p>
      ${sum.etaIso ? `<p style="margin:6px 0 0;">A aquest ritme arribaràs a ${fmt(profile.goalWeightKg)} kg cap al <strong>${longDate(sum.etaIso)}</strong>.</p>` : ''}
    </div>
  `;

  const weeks = sum ? [...sum.weekly].reverse().slice(0, 8) : [];
  const table = weeks.length === 0 ? '' : `
    <div class="card">
      <h3>Per setmanes</h3>
      <table class="week-table">
        <thead><tr><th>Setmana</th><th>Dl</th><th>Dv</th><th>Mitjana</th><th>Canvi</th></tr></thead>
        <tbody>
          ${weeks.map((w) => `<tr>
            <td>${shortDate(w.weekStart)}</td>
            <td>${w.monday === null ? '—' : fmt(w.monday)}</td>
            <td>${w.friday === null ? '—' : fmt(w.friday)}</td>
            <td><strong>${fmt(w.avg)}</strong></td>
            <td class="${deltaClass(w.delta)}">${signed(w.delta)}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      <p class="muted-note">El que compta és la mitjana: el pes d'un sol dia puja i baixa amb l'aigua i la sal.</p>
    </div>
  `;

  const recent = [...daily].reverse().slice(0, 10);
  return `
    ${due ? `<div class="card note-card">Avui és ${due}: toca pesar-te, en dejú i després d'anar al lavabo.</div>` : ''}
    <div class="card">
      <h3>Nova pesada</h3>
      <div class="weigh-form">
        <label>Data<input type="date" id="weigh-date" value="${today}" max="${today}"></label>
        <label>Kg<input type="number" inputmode="decimal" step="0.1" min="20" max="300" id="weight-input" placeholder="${sum ? fmt(sum.current) : 'kg'}"></label>
        <button class="primary" id="add-weight">Desar</button>
      </div>
      <p class="muted-note">Pesa't dilluns i divendres. Si ja hi ha una pesada aquell dia, la substitueix.</p>
    </div>
    ${alertHtml}
    ${cards}
    ${sum ? `<div class="card"><h3>Evolució</h3>${weightChart(daily, sum.weekly, profile.goalWeightKg)}</div>` : '<div class="card"><p class="muted-note">Encara no hi ha cap pesada.</p></div>'}
    ${table}
    ${recent.length ? `
      <div class="card">
        <h3>Últimes pesades</h3>
        ${recent.map((e) => `
          <div class="weigh-row">
            <span>${longDate(e.date)}</span>
            <strong>${fmt(e.weight)} kg</strong>
            <button type="button" class="icon-btn" data-del-weight="${e.date}" aria-label="Esborra la pesada del ${shortDate(e.date)}">✕</button>
          </div>`).join('')}
      </div>` : ''}
  `;
}

function countSchedule(type) {
  return Object.values(WEEKDAY_SCHEDULE).filter((t) => t === type).length;
}

function logIdLabel(logId) {
  const [id, kind] = logId.split('__');
  const ex = getExerciseById(id);
  if (!ex) return id;
  if (kind === 'alt') return `${ex.gymAlt?.name ?? ex.name} <span class="badge">alternativa</span>`;
  if (kind === 'casa') return `${ex.name} <span class="badge">casa</span>`;
  return ex.name;
}

function miniTrend(values) {
  if (values.length < 2) return '';
  const W = 90, H = 28;
  const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (W - 4) + 2).toFixed(1)},${(H - 2 - ((v - min) / range) * (H - 4)).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><polyline points="${pts}" fill="none" style="stroke:var(--color-primary); stroke-width:2"/></svg>`;
}

// Unit of the "reps" field for an exercise: reps, seconds (plank) or metres.
function repUnit(logId) {
  const usage = getWorkoutUsagesForExercise(logId.split('__')[0])[0];
  const unit = usage ? parseRepRange(usage.reps)?.unit : 'reps';
  return unit === 's' ? 'seg' : unit === 'm' ? 'm' : 'reps';
}

function setText(best, bodyweight, maxReps, unit = 'reps') {
  if (bodyweight) return `${maxReps} ${unit}`;
  return `${fmt(best.weight, best.weight % 1 ? 1 : 0)} kg × ${best.reps}`;
}

function goalsCardHtml({ list, achieved }) {
  if (!list.length && !achieved.length) {
    return `<div class="coach-card"><div class="card-title">Fites</div><p style="margin:0; font-size:14px; color:var(--color-text-muted);">Quan portis 2 sessions d'un exercici principal, el coach et proposarà fites a 4 i 12 setmanes.</p></div>`;
  }
  const row = (g) => {
    const daysLeft = Math.round((new Date(g.due + 'T00:00:00') - new Date(isoDate() + 'T00:00:00')) / 86400000);
    return `
      <div class="goal-row">
        <div class="goal-top"><span>${g.name}</span><span class="tgt">${fmtKg(g.weight)} kg × ${g.reps}</span></div>
        <div class="goal-bar"><span style="width:${Math.round(g.progress * 100)}%"></span></div>
        <div class="goal-meta"><span>${Math.round(g.progress * 100)} %</span><span>${daysLeft >= 0 ? `queden ${daysLeft} dies` : 'fora de termini: el coach la recalcularà'}</span></div>
      </div>`;
  };
  const short = list.filter((g) => g.kind === 'short');
  const long = list.filter((g) => g.kind === 'long');
  return `
    <div class="coach-card">
      <div class="coach-head"><span class="coach-avatar">${icon('trophy', 18)}</span><div><div class="card-title" style="margin:0;">Fites</div><div style="font-size:13px; color:var(--color-text-muted);">${achieved.length} aconseguides fins ara</div></div></div>
      ${short.length ? `<p class="section-label">A 4 setmanes</p>${short.map(row).join('')}` : ''}
      ${long.length ? `<p class="section-label" style="margin-top:14px;">A 12 setmanes</p>${long.map(row).join('')}` : ''}
      <p class="muted-note" style="margin-bottom:0;">Les calcula el coach a partir del teu nivell actual. Quan n'aconsegueixes una, en posa una de nova més amunt.</p>
    </div>`;
}

async function strengthView() {
  const rows = await getAll('setLog');
  const today = isoDate();
  const list = exerciseProgress(rows, today);
  if (list.length === 0) {
    return `<div class="card"><p style="margin:0;">Encara no hi ha sèries apuntades. Quan les desis amb ✓ a <strong>Avui → Gimnàs</strong>, aquí veuràs com millores a cada exercici.</p></div>`;
  }
  const vol = weeklyVolume(rows, today);
  const volDelta = vol.lastWeek ? Math.round(((vol.thisWeek - vol.lastWeek) / vol.lastWeek) * 100) : null;
  const stagnant = list.filter((x) => x.stagnant);
  const goals = await loadGoals();
  return `
    ${goalsCardHtml(goals)}
    <div class="stat-grid">
      <div class="card"><div class="stat-number">${new Intl.NumberFormat('ca-ES').format(vol.thisWeek)}</div><div class="stat-label">kg mobilitzats aquesta setmana (${vol.daysThisWeek} ${vol.daysThisWeek === 1 ? 'dia' : 'dies'})</div></div>
      <div class="card"><div class="stat-number">${new Intl.NumberFormat('ca-ES').format(vol.lastWeek)}</div><div class="stat-label">la setmana passada${volDelta !== null && vol.daysThisWeek ? ` (${volDelta >= 0 ? '+' : '−'}${Math.abs(volDelta)} %)` : ''}</div></div>
    </div>
    ${stagnant.length ? `<div class="card note-card warn">Fa un mes que no avances a: <strong>${stagnant.map((x) => logIdLabel(x.logId).replace(/<[^>]+>/g, '')).join(', ')}</strong>. Aquesta setmana cal pujar repeticions o kg.</div>` : ''}
    <div class="card">
      <h3>Per exercici</h3>
      ${list.map((x) => {
        const metric = (s) => (x.bodyweight ? s.maxReps : s.best.e1rm);
        const ru = repUnit(x.logId);
        const unit = x.bodyweight ? ru : 'kg';
        const trendTxt = x.trend === null ? 'Primera sessió'
          : `${x.trend > 0 ? '▲' : x.trend < 0 ? '▼' : '='} ${x.trend > 0 ? '+' : x.trend < 0 ? '−' : ''}${fmt(Math.abs(x.trend), x.bodyweight ? 0 : 1)} ${unit} des del ${shortDate(x.trendSince)}`;
        return `
          <div class="strength-row">
            <div style="flex:1; min-width:0;">
              <strong>${logIdLabel(x.logId)}</strong>${x.isRecordToday ? ' <span class="badge record">Rècord!</span>' : ''}
              <div class="muted-note" style="margin-top:2px;">Última (${shortDate(x.last.date)}): ${setText(x.last.best, x.bodyweight, x.last.maxReps, ru)} · Millor: ${setText(x.record.best, x.bodyweight, x.record.maxReps, ru)}</div>
              <div class="strength-trend ${x.trend > 0 ? 'delta-down' : x.trend < 0 ? 'delta-up' : ''}">${trendTxt}</div>
            </div>
            ${miniTrend(x.sessions.map(metric))}
          </div>`;
      }).join('')}
      <p class="muted-note">La tendència compara la força estimada (el pes que podries aixecar una vegada, calculat amb els kg i les repeticions de la millor sèrie). En exercicis sense pes compara les repeticions.</p>
    </div>
  `;
}

async function sheetView() {
  const p = await getCurrentProfile();
  const t = calculateTargets(p);
  const phase = phaseById(p.phase);
  const b = bmi(p.weightKg, p.heightCm);
  const daily = dailyWeights(await getAll('weightLog'));
  const sum = weightSummary(daily, p.goalWeightKg, isoDate());
  const healthyLow = fmt(p.weightKg * 0.005), healthyHigh = fmt(p.weightKg * 0.01);
  const activity = ACTIVITY_OPTIONS.find((a) => a.value === p.activityMultiplier) ?? ACTIVITY_OPTIONS[1];
  const gym = countSchedule('gym'), outdoor = countSchedule('outdoor');

  return `
    <div class="card">
      <h3>La meva fitxa</h3>
      <div class="sheet-form">
        <label>Edat<input type="number" inputmode="numeric" id="sheet-age" value="${p.age}" min="14" max="99"></label>
        <label>Alçada (cm)<input type="number" inputmode="numeric" id="sheet-height" value="${p.heightCm}" min="120" max="230"></label>
        <label>Pes objectiu (kg)<input type="number" inputmode="decimal" step="0.5" id="sheet-goal" value="${p.goalWeightKg ?? ''}" placeholder="p. ex. 72"></label>
        <label>Activitat
          <select id="sheet-activity">${ACTIVITY_OPTIONS.map((a) => `<option value="${a.value}" ${a.value === p.activityMultiplier ? 'selected' : ''}>${a.label}</option>`).join('')}</select>
        </label>
        <label class="span-2">Edats dels fills (per a les racions dels dies que hi són)
          <input type="text" inputmode="numeric" id="sheet-kids" value="${(p.kidsAges ?? []).join(', ')}" placeholder="p. ex. 12, 9">
        </label>
        <label class="span-2">Fase
          <select id="sheet-phase">${PHASE_OPTIONS.map((o) => `<option value="${o.id}" ${o.id === phase.id ? 'selected' : ''}>${o.label}</option>`).join('')}</select>
        </label>
      </div>
      <p class="muted-note">${activity.help}. ${phase.help}</p>
      <p style="margin:8px 0 0;">Pes actual: <strong>${fmt(p.weightKg)} kg</strong> ${p.weightDate ? `(pesada del ${shortDate(p.weightDate)})` : '(encara no t\'has pesat: apunta-ho a la pestanya Pes)'}</p>
      ${b ? `<p style="margin:4px 0 0;">IMC: <strong>${fmt(b.value)}</strong> (${b.band}). És orientatiu: no distingeix múscul de greix.</p>` : ''}
      <button class="primary" id="save-sheet" style="margin-top:12px;">Desar la fitxa</button>
      <p id="sheet-status" class="muted-note" aria-live="polite"></p>
    </div>

    <div class="card">
      <h3>Què has de fer</h3>
      <ul class="todo-list">
        <li><strong>Menja unes ${t.targetKcal} kcal al dia.</strong> Gastes unes ${t.maintenanceKcal} kcal${phase.deficitKcal ? `; en menges ${phase.deficitKcal} menys per perdre greix` : ' i en menges les mateixes'}.</li>
        <li><strong>${t.proteinG} g de proteïna al dia</strong> (1,9 g per kg de pes), repartida en els 3 àpats.</li>
        <li>La resta: unes ${t.fatG} g de greix i ${t.carbsG} g d'hidrats.</li>
        <li><strong>${gym} sessions de força i ${outdoor} d'aire lliure</strong> cada setmana (mínim el 95 %).</li>
        <li><strong>10.000 passes cada dia</strong>; 15.000 els dies que fas un àpat lliure.</li>
        <li><strong>Pesa't dilluns i divendres</strong>, en dejú. Fotos i mesures de cintura cada 2 setmanes, en divendres.</li>
        ${phase.id === 'perdua' ? `<li>Ritme sa: baixar entre ${healthyLow} i ${healthyHigh} kg per setmana.</li>` : ''}
      </ul>
      <p class="muted-note">Els objectius es recalculen sols cada vegada que et peses.</p>
    </div>

    ${p.goalWeightKg ? `
      <div class="card">
        <h3>Previsió</h3>
        ${!sum || sum.rate === null ? '<p style="margin:0;">Calen pesades de 2 setmanes com a mínim per calcular-la.</p>'
          : sum.toGoal <= 0 ? `<p style="margin:0;">Ja has arribat a l'objectiu de ${fmt(p.goalWeightKg)} kg. Pots passar a recomposició.</p>`
          : sum.etaIso ? `<p style="margin:0;">Et falten <strong>${fmt(sum.toGoal)} kg</strong>. Al ritme actual (${signed(sum.rate, 2)} kg/setmana) hi arribaràs cap al <strong>${longDate(sum.etaIso)}</strong>, d'aquí a unes ${sum.weeksToGoal} setmanes.</p>`
          : `<p style="margin:0;">Et falten <strong>${fmt(sum.toGoal)} kg</strong>, però ara el pes no baixa. Revisa la dieta i les passes.</p>`}
      </div>` : ''}
  `;
}

export async function renderProgressScreen(container) {
  const tabs = [
    { id: 'summary', label: 'Resum' },
    { id: 'weight', label: 'Pes' },
    { id: 'strength', label: 'Força' },
    { id: 'sheet', label: 'Fitxa' },
  ];
  const body = view === 'weight' ? await weightView()
    : view === 'strength' ? await strengthView()
    : view === 'sheet' ? await sheetView()
    : await summaryView();
  container.innerHTML = `
    <h2 class="screen-title">Progrés</h2>
    <div class="segmented">
      ${tabs.map((tb) => `<button data-progress-view="${tb.id}" class="${view === tb.id ? 'selected' : ''}">${tb.label}</button>`).join('')}
    </div>
    ${body}
  `;

  container.querySelectorAll('[data-progress-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      view = btn.dataset.progressView;
      renderProgressScreen(container);
    });
  });

  container.querySelector('#save-log-btn')?.addEventListener('click', async () => {
    const date = container.querySelector('#log-date').value;
    const [type, variant] = container.querySelector('#log-type').value.split('|');
    if (!date) return;
    // One row per day: correct that day's row instead of adding another.
    const existing = (await getAll('sessionLog')).find((r) => r.date === date);
    await put('sessionLog', { ...(existing ? { id: existing.id } : {}), date, type, variant, completed: true });
    await renderProgressScreen(container);
    container.querySelector('#log-status').textContent = `Registrat el ${shortDate(date)}.`;
  });

  container.querySelector('#add-weight')?.addEventListener('click', async () => {
    const weight = parseFloat(String(container.querySelector('#weight-input').value).replace(',', '.'));
    const date = container.querySelector('#weigh-date').value || isoDate();
    if (!Number.isFinite(weight) || weight < 20 || weight > 300) {
      container.querySelector('#weight-input').focus();
      return;
    }
    await saveWeighIn(date, weight);
    renderProgressScreen(container);
  });

  container.querySelectorAll('[data-del-weight]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const date = btn.dataset.delWeight;
      if (!confirm(`Vols esborrar la pesada del ${shortDate(date)}?`)) return;
      for (const r of (await getAll('weightLog')).filter((r) => r.date === date)) await del('weightLog', r.id);
      renderProgressScreen(container);
    });
  });

  container.querySelector('#save-sheet')?.addEventListener('click', async () => {
    const num = (id) => parseFloat(String(container.querySelector(id).value).replace(',', '.'));
    const age = Math.round(num('#sheet-age'));
    const heightCm = num('#sheet-height');
    const goal = num('#sheet-goal');
    const status = container.querySelector('#sheet-status');
    if (!(age >= 14 && age <= 99) || !(heightCm >= 120 && heightCm <= 230)) {
      status.textContent = "Revisa l'edat i l'alçada.";
      return;
    }
    // Store only real profile fields (weightDate/deficitKcal are derived).
    const { weightDate, deficitKcal, ...current } = await getCurrentProfile();
    await put('profile', {
      ...current,
      id: 'main',
      age,
      heightCm,
      goalWeightKg: Number.isFinite(goal) && goal > 20 ? goal : null,
      activityMultiplier: Number(container.querySelector('#sheet-activity').value),
      phase: container.querySelector('#sheet-phase').value,
      kidsAges: parseKidsAges(container.querySelector('#sheet-kids').value),
      updatedAt: new Date().toISOString(),
    });
    await renderProgressScreen(container);
    container.querySelector('#sheet-status').textContent = 'Fitxa desada. Els objectius de dieta ja estan actualitzats.';
  });
}
