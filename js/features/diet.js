import { calculateTargets, getCurrentProfile } from '../data/profile.js';
import { FOOD_GROUPS, MEAL_TEMPLATES, COOKING_TIPS } from '../data/foods.js';
import { BASE_PLAN } from '../data/coachPlan.js';
import { icon } from '../data/icons.js';
import { getActivePlan, renderCoachView, bindCoachView, resetCoachMenu, cookedCalculator, bindCookedCalculator } from './coachMenu.js';

const state = {
  view: 'menu', // 'menu' | 'shopping' | 'foods'
  expandedGroup: null,
};

export function resetDietView() {
  resetCoachMenu();
}

export function presetFoodGroup(groupId) {
  state.view = 'foods';
  state.expandedGroup = groupId;
}

function templatesSection() {
  return `
    <div class="card">
      <div class="eyebrow">Guia</div>
      <div class="card-title">Com combinar cada àpat</div>
      ${MEAL_TEMPLATES.map((t) => `
        <p style="margin:12px 0 0;">
          <strong>${t.meal}:</strong> ${t.template}<br>
          <span class="muted-inline">Exemple: ${t.example}</span>
        </p>
      `).join('')}
    </div>
  `;
}

function cookingTipsSection() {
  return `
    <details class="card">
      <summary><strong>Trucs de cuina eficient</strong></summary>
      ${COOKING_TIPS.map((t) => `<p style="margin:12px 0 0;"><strong>${t.title}:</strong> ${t.text}</p>`).join('')}
    </details>
  `;
}

function foodGroupCard(group) {
  const expanded = state.expandedGroup === group.id;
  return `
    <div class="card list-card">
      <button type="button" class="row-toggle" data-expand-group="${group.id}" aria-expanded="${expanded}">
        <span style="display:flex; align-items:center; gap:10px; font-weight:700;">${icon(group.id, 18)}${group.label}</span>
        <span class="pill">${group.foods.length}</span>
      </button>
      ${expanded ? `
        <p class="muted-note">${group.portionGuide}</p>
        <table class="data-table">
          <thead><tr><th>Aliment (100 g)</th><th>Kcal</th><th>Prot</th><th>Greix</th><th>Hidr.</th></tr></thead>
          <tbody>
            ${group.foods.map((f) => `<tr><td>${f.name}</td><td>${f.kcal}</td><td>${f.protein}</td><td>${f.fat}</td><td>${f.carbs}</td></tr>`).join('')}
          </tbody>
        </table>
      ` : ''}
    </div>
  `;
}

async function foodsView(plan) {
  const targets = calculateTargets(await getCurrentProfile());
  return `
    <div class="stat-strip">
      <div><strong>${targets.targetKcal}</strong><span>kcal/dia</span></div>
      <div><strong>${targets.proteinG} g</strong><span>proteïna</span></div>
      <div><strong>${targets.carbsG} g</strong><span>hidrats</span></div>
    </div>
    <p class="muted-note" style="margin:-4px 0 14px;">Calculat amb la teva fitxa. ${plan.base ? '' : `El pla del coach marca ≈${plan.kcal} kcal: mana el pla.`}</p>
    ${cookedCalculator(plan)}
    ${templatesSection()}
    ${cookingTipsSection()}
    <div class="section-label">Base de dades d'aliments</div>
    ${FOOD_GROUPS.map(foodGroupCard).join('')}
  `;
}

export async function renderDietScreen(container) {
  const plan = (await getActivePlan()) ?? BASE_PLAN;
  const body = state.view === 'foods' ? await foodsView(plan) : await renderCoachView(state.view, plan);
  container.innerHTML = `
    <h2 class="screen-title">Dieta</h2>
    <div class="segmented">
      <button type="button" data-view="menu" class="${state.view === 'menu' ? 'selected' : ''}">Menú</button>
      <button type="button" data-view="shopping" class="${state.view === 'shopping' ? 'selected' : ''}">Compra</button>
      <button type="button" data-view="foods" class="${state.view === 'foods' ? 'selected' : ''}">Aliments</button>
    </div>
    ${body}
  `;
  container.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      renderDietScreen(container);
    });
  });
  container.querySelectorAll('[data-expand-group]').forEach((el) => {
    el.addEventListener('click', () => {
      state.expandedGroup = state.expandedGroup === el.dataset.expandGroup ? null : el.dataset.expandGroup;
      renderDietScreen(container);
    });
  });
  bindCoachView(container, plan, () => renderDietScreen(container));
  bindCookedCalculator(container, plan);
}
