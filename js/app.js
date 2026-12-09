import { renderTodayScreen, resetTodayView } from './features/today.js';
import { renderDietScreen, resetDietView } from './features/diet.js';
import { renderExerciseLibraryScreen, resetExerciseView } from './features/exerciseLibrary.js';
import { renderProgressScreen } from './features/progress.js';
import { renderStartScreen } from './features/start.js';
import { showBackupPanel } from './features/backup.js';
import { seedProfileIfMissing } from './data/profile.js';
import { icon } from './data/icons.js';

const RENDERERS = {
  today: renderTodayScreen,
  diet: renderDietScreen,
  exercises: renderExerciseLibraryScreen,
  progress: renderProgressScreen,
};

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    // A controller already present means this is an update, not the first
    // install: tell the user a new version is ready.
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) showUpdateToast();
    });
    navigator.serviceWorker.register('./sw.js')
      .then((reg) => reg.update())
      .catch((err) => {
        console.error('SW registration failed', err);
      });
  }
}

function showUpdateToast() {
  if (document.querySelector('.update-toast')) return;
  const el = document.createElement('div');
  el.className = 'update-toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>Hi ha una versió nova d'URIGYM.</span><button type="button" class="primary">Actualitza</button>`;
  el.querySelector('button').addEventListener('click', () => location.reload());
  document.body.appendChild(el);
}

// Tapping a tab in the bar starts that section clean (no leftover search or
// sub-view); jumps from inside the app (start tiles, search results) keep
// what they preset.
const RESETS = { today: resetTodayView, diet: resetDietView, exercises: resetExerciseView };

let currentTab = null;

// Each navigation renders into a fresh element. A slow render that finishes
// after you've already moved on writes into a detached element and never
// paints over the screen you are on.
function freshView() {
  const screen = document.getElementById('screen');
  const view = document.createElement('div');
  screen.replaceChildren(view);
  return view;
}

async function setActiveTab(tab, { push = true } = {}) {
  document.body.classList.remove('start-active');
  document.getElementById('tabbar').style.display = 'flex';
  document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
    const on = btn.dataset.tab === tab;
    btn.classList.toggle('active', on);
    if (on) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  if (push && currentTab !== tab) history.pushState({ tab }, '');
  currentTab = tab;
  window.scrollTo(0, 0);
  await RENDERERS[tab](freshView());
}

// The header logo always brings you back here — the app opens on this
// picker instead of jumping straight into Gimnàs, so choosing a section is
// always an explicit step. It has no sidebar, so it gets its own layout
// (see `.start-active` in styles.css) instead of the tab-content one.
async function showStartScreen({ push = true } = {}) {
  document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
    btn.classList.remove('active');
    btn.removeAttribute('aria-current');
  });
  document.getElementById('tabbar').style.display = 'none';
  document.body.classList.add('start-active');
  if (push && currentTab !== null) history.pushState({ tab: null }, '');
  currentTab = null;
  window.scrollTo(0, 0);
  await renderStartScreen(freshView());
}

async function init() {
  registerServiceWorker();
  document.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon, 20);
  });
  await seedProfileIfMissing();
  document.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      if (e.isTrusted) RESETS[btn.dataset.tab]?.();
      setActiveTab(btn.dataset.tab);
    });
  });
  document.getElementById('settings-btn').addEventListener('click', showBackupPanel);
  const header = document.querySelector('.app-header');
  header.addEventListener('click', () => showStartScreen());
  header.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showStartScreen(); }
  });
  // Phone back button / gesture moves between screens instead of closing the app.
  window.addEventListener('popstate', (e) => {
    const tab = e.state?.tab ?? null;
    if (tab) setActiveTab(tab, { push: false });
    else showStartScreen({ push: false });
  });
  // Data changed elsewhere (e.g. a backup imported from Config): repaint.
  window.addEventListener('urigym:data-changed', () => {
    if (currentTab) setActiveTab(currentTab, { push: false });
  });
  history.replaceState({ tab: null }, '');
  await showStartScreen({ push: false });
}

init();
