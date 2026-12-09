import { icon } from '../data/icons.js';
import { presetCategory } from './today.js';
import { presetProgressView } from './progress.js';
import { get } from '../db.js';
import { todayIso } from '../utils/date.js';
import { getSessionTypeForDate, getGymLetterForDate, getProgramStatus } from '../data/program.js';
import { isDeloadWeek } from '../data/coach.js';
import { sessionPreview } from './workoutPlayer.js';
import { getCurrentProfile } from '../data/profile.js';
import { resolveDay, BASE_PLAN } from '../data/coachPlan.js';
import { seasonOf, SEASON_LABEL } from '../data/recipes.js';

const CHOICES = [
  { label: 'Gimnàs', iconName: 'gym', tab: 'today', category: 'gym' },
  { label: 'Casa', iconName: 'casa', tab: 'today', category: 'casa' },
  { label: 'Aire lliure', iconName: 'outdoor', tab: 'today', category: 'outdoor' },
  { label: 'Recuperació', iconName: 'recovery', tab: 'today', category: 'recovery' },
  { label: 'Dieta', iconName: 'diet', tab: 'diet', category: null },
  { label: 'Exercicis', iconName: 'exercises', tab: 'exercises', category: null },
  { label: 'Progrés', iconName: 'progress', tab: 'progress', category: null },
  { label: 'Fitxa', iconName: 'target', tab: 'progress', category: null, progressView: 'sheet' },
];

const SESSION_TEXT = {
  gym: { title: 'Gimnàs', sub: 'Sessió de força', cat: 'gym' },
  outdoor: { title: 'Aire lliure', sub: 'Cardio i mobilitat', cat: 'outdoor' },
  recovery: { title: 'Recuperació activa', sub: 'Caminar, bici suau o rem', cat: 'recovery' },
  rest: { title: 'Descans', sub: 'Avui toca recuperar', cat: 'recovery' },
};

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return 'Bona nit';
  if (h < 14) return 'Bon dia';
  if (h < 20) return 'Bona tarda';
  return 'Bon vespre';
}

function nextSlot() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 12) return 'mid';
  if (h < 16) return 'lunch';
  return 'dinner';
}

async function todayInfo() {
  const today = todayIso();
  const [main, plan, log, profile] = await Promise.all([get('program', 'main'), get('program', 'mealPlan'), get('mealLog', today), getCurrentProfile()]);
  let session = null;
  if (main?.startDate) {
    const now = new Date(today + 'T00:00:00');
    const start = new Date(main.startDate + 'T00:00:00');
    const type = getSessionTypeForDate(now, start);
    session = { ...SESSION_TEXT[type], letter: type === 'gym' ? getGymLetterForDate(now, start) : null };
    if (session.letter) {
      const status = getProgramStatus(now, start);
      const deload = isDeloadWeek(status);
      const items = await sessionPreview({ letter: session.letter, variant: 'gym', status, deload });
      const ups = items.filter((it) => it.rx.action === 'increase').map((it) => it.name);
      session.coach = deload ? 'Setmana suau: menys pes, més recuperació.'
        : items.every((it) => it.rx.action === 'new') ? 'Avui busquem el teu pes a cada exercici.'
          : ups.length ? `Coach: puges pes a ${ups.slice(0, 2).join(' i ').toLowerCase()}${ups.length > 2 ? ` i ${ups.length - 2} més` : ''}.`
            : 'Coach: mateix pes, una repetició més per sèrie.';
    }
  }
  const day = resolveDay(plan?.plan ?? BASE_PLAN, today, log);
  const want = nextSlot();
  const meal = day.find((m) => m.slot.id === want && m.option && !m.status) ?? day.find((m) => m.option && !m.status) ?? null;
  const done = day.filter((m) => m.status).length;
  return { today, session, meal, done, total: day.length, profile, hasMenu: day.some((m) => m.option) };
}

export async function renderStartScreen(container) {
  const info = await todayInfo();
  const d = new Date(info.today + 'T00:00:00');
  const dateText = d.toLocaleDateString('ca-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const s = info.session;
  const w = info.profile;
  container.innerHTML = `
    <div class="home">
      <header class="home-head">
        <div>
          <div class="eyebrow">${dateText}</div>
          <h1 class="home-title">${greeting()}</h1>
        </div>
        <img src="icons/icon-192.png" alt="" class="home-logo">
      </header>

      <button type="button" class="hero-card home-card" data-go="today" ${s ? `data-cat="${s.cat}"` : ''}>
        <div class="eyebrow">Entrenament d'avui</div>
        <div class="hero-title">${s ? `${s.title}${s.letter ? ` · Sessió ${s.letter}` : ''}` : 'Comença el programa'}</div>
        <p class="hero-sub">${s ? (s.coach ?? s.sub) : 'Entra a Gimnàs per posar en marxa les 12 setmanes.'}</p>
        <span class="cta">${s && s.cat !== 'recovery' ? 'Començar' : 'Veure'} →</span>
      </button>

      <button type="button" class="card home-card" data-go="diet">
        <div class="home-card-row">
          <div style="min-width:0;">
            <div class="eyebrow">${info.meal ? `${info.meal.slot.label}${info.meal.slot.time ? ` · ${info.meal.slot.time}` : ''}` : 'Menú'}</div>
            <div class="card-title">${info.meal ? info.meal.option.title : info.hasMenu ? 'Menjades d\'avui fetes' : 'Organitza el menú de la setmana'}</div>
            <div class="muted-inline">${info.hasMenu ? `${info.done} de ${info.total} menjades fetes` : `Plats mediterranis · ${SEASON_LABEL[seasonOf(info.today)].toLowerCase()}`}</div>
          </div>
          <span class="home-icon">${icon('diet', 24)}</span>
        </div>
      </button>

      <button type="button" class="card home-card" data-go="progress" data-view="weight">
        <div class="home-card-row">
          <div>
            <div class="eyebrow">Pes</div>
            <div class="card-title">${String(w.weightKg).replace('.', ',')} kg</div>
            <div class="muted-inline">${w.weightDate ? `Última pesada: ${w.weightDate.slice(8)}/${w.weightDate.slice(5, 7)}` : 'Encara no t\'has pesat'}${w.goalWeightKg ? ` · objectiu ${String(w.goalWeightKg).replace('.', ',')} kg` : ''}</div>
          </div>
          <span class="home-icon">${icon('progress', 24)}</span>
        </div>
      </button>

      <div class="section-label">Tot</div>
      <div class="start-grid">
        ${CHOICES.map((c) => `
          <button class="start-tile" data-start-tab="${c.tab}" ${c.category ? `data-start-category="${c.category}"` : ''} ${c.progressView ? `data-start-progress="${c.progressView}"` : ''}>
            <span class="start-icon">${icon(c.iconName, 22)}</span>
            <span>${c.label}</span>
          </button>
        `).join('')}
      </div>
    </div>
  `;
  container.querySelectorAll('[data-start-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.startCategory) presetCategory(btn.dataset.startCategory);
      if (btn.dataset.startTab === 'progress') presetProgressView(btn.dataset.startProgress || 'summary');
      document.querySelector(`.tab-btn[data-tab="${btn.dataset.startTab}"]`).click();
    });
  });
  container.querySelectorAll('[data-go]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.cat) presetCategory(btn.dataset.cat);
      if (btn.dataset.go === 'progress') presetProgressView(btn.dataset.view || 'summary');
      document.querySelector(`.tab-btn[data-tab="${btn.dataset.go}"]`).click();
    });
  });
}
