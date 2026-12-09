import { getAll, get, put, del, putAllAtomic } from '../db.js';
import { validatePlan } from '../data/coachPlan.js';
import { presetProgressView } from './progress.js';
import { icon } from '../data/icons.js';
import { todayIso } from '../utils/date.js';

const STORES = ['profile', 'program', 'sessionLog', 'weightLog', 'exerciseWeights', 'setLog', 'mealLog'];

export async function exportBackup() {
  const data = {};
  for (const store of STORES) {
    data[store] = await getAll(store);
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `urigym-backup-${todayIso()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// keyPath each row must carry. Stores with autoIncrement ids accept rows
// without one (they are added as new rows).
const REQUIRED_KEY = {
  profile: 'id',
  program: 'id',
  sessionLog: null,
  weightLog: null,
  exerciseWeights: 'exerciseId',
  setLog: 'id',
  mealLog: 'date',
};

// Throws an Error with a message for the user if the file isn't a valid
// URIGYM backup; otherwise returns { storeName: rows } ready to write.
export function validateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error("El fitxer no és una còpia de seguretat d'URIGYM.");
  }
  const known = STORES.filter((st) => st in data);
  if (known.length === 0) {
    throw new Error("El fitxer no conté dades d'URIGYM.");
  }
  const out = {};
  for (const store of known) {
    const rows = data[store];
    if (!Array.isArray(rows)) throw new Error(`Dades malmeses a «${store}».`);
    const key = REQUIRED_KEY[store];
    rows.forEach((row, i) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(`Fila ${i + 1} de «${store}» malmesa.`);
      if (key && (row[key] === undefined || row[key] === null || row[key] === '')) throw new Error(`A la fila ${i + 1} de «${store}» hi falta «${key}».`);
    });
    out[store] = rows;
  }
  return out;
}

export async function importBackup(file) {
  const text = await file.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El fitxer no es pot llegir (no és un JSON vàlid).');
  }
  await putAllAtomic(validateBackup(data));
}


export function showBackupPanel() {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.4); display:flex; align-items:flex-start; justify-content:center; z-index:100; overflow-y:auto; padding: 24px 0;';
  overlay.innerHTML = `<div class="card" style="width:85%; max-width:340px; margin: 24px 0;" id="config-panel"></div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
  renderPanelContent(overlay.querySelector('#config-panel'), overlay);
}

async function renderPanelContent(panel, overlay) {
  const planRow = await get('program', 'mealPlan');

  panel.innerHTML = `
    <h3>Dades personals</h3>
    <p style="font-size:13px; color:var(--color-text-muted);">Edat, alçada, pes, objectiu i fase són a la teva fitxa.</p>
    <button class="secondary" id="open-sheet-btn" style="margin-bottom:8px; display:flex; align-items:center; justify-content:center; gap:6px;">Obrir la meva fitxa</button>

    <hr>
    <h3>Pla de nutrició del coach</h3>
    <p style="font-size:13px; color:var(--color-text-muted);">${planRow ? `Carregat: <strong>${planRow.plan.title}</strong>.` : 'Cap pla carregat. Tria el fitxer del pla (el que acaba en <em>.urigym.json</em>).'} El pla es queda només en aquest mòbil i a les còpies de seguretat.</p>
    <label class="secondary file-btn" style="margin-bottom:8px;">${planRow ? 'Canviar el pla' : 'Carregar el pla'}<input type="file" id="plan-input" accept=".json,application/json" hidden></label>
    ${planRow ? '<button class="secondary" id="remove-plan-btn" style="margin-bottom:8px;">Treure el pla</button>' : ''}

    <hr>
    <h3>Còpia de seguretat</h3>
    <button class="primary" id="export-btn" style="margin-bottom:8px;">Exportar (descarregar JSON)</button>
    <input type="file" id="import-input" accept="application/json" style="margin-bottom:8px;">

    <button class="secondary" id="close-btn" style="display:flex; align-items:center; justify-content:center; gap:6px;">${icon('close', 16)}Tancar</button>
  `;

  panel.querySelector('#open-sheet-btn').addEventListener('click', () => {
    overlay.remove();
    presetProgressView('sheet');
    document.querySelector('.tab-btn[data-tab="progress"]').click();
  });


  panel.querySelector('#export-btn').addEventListener('click', exportBackup);
  panel.querySelector('#import-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      await importBackup(file);
      alert('Còpia importada correctament.');
      overlay.remove();
      window.dispatchEvent(new Event('urigym:data-changed'));
    } catch (err) {
      alert(`No s'ha importat res. ${err.message}`);
    } finally {
      // Let the same file be picked again after fixing it.
      e.target.value = '';
    }
  });
  panel.querySelector('#plan-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('El fitxer no es pot llegir (no és un JSON vàlid).');
      }
      const plan = validatePlan(data);
      await put('program', { id: 'mealPlan', plan, loadedAt: todayIso() });
      alert(`Pla carregat: ${plan.title}.`);
      overlay.remove();
      window.dispatchEvent(new Event('urigym:data-changed'));
    } catch (err) {
      alert(`No s'ha carregat el pla. ${err.message}`);
    } finally {
      e.target.value = '';
    }
  });
  panel.querySelector('#remove-plan-btn')?.addEventListener('click', async () => {
    if (!confirm("Treure el pla del coach? Les menjades que ja has marcat es guarden.")) return;
    await del('program', 'mealPlan');
    overlay.remove();
    window.dispatchEvent(new Event('urigym:data-changed'));
  });
  panel.querySelector('#close-btn').addEventListener('click', () => overlay.remove());
}
