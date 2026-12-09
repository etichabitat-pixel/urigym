// Floating rest timer. The guide says rest times are a guide, not a rule
// ("if you need 15–20 s more, fine"), hence the +15 s button.

let intervalId = null;
let endsAt = 0;

function bar() {
  let el = document.getElementById('rest-timer');
  if (!el) {
    el = document.createElement('div');
    el.id = 'rest-timer';
    el.className = 'rest-timer';
    el.innerHTML = `
      <span class="rest-timer-label">Descans</span>
      <span class="rest-timer-time" id="rest-timer-time">0:00</span>
      <button type="button" class="secondary" id="rest-timer-plus">+15 s</button>
      <button type="button" class="secondary" id="rest-timer-close" aria-label="Tanca el temporitzador">✕</button>
    `;
    document.body.appendChild(el);
    el.querySelector('#rest-timer-plus').addEventListener('click', () => { endsAt += 15000; tick(); });
    el.querySelector('#rest-timer-close').addEventListener('click', stopRestTimer);
  }
  return el;
}

function format(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function tick() {
  const el = bar();
  const left = endsAt - Date.now();
  el.querySelector('#rest-timer-time').textContent = format(left);
  el.classList.toggle('done', left <= 0);
  if (left <= 0 && intervalId) {
    clearInterval(intervalId);
    intervalId = null;
    el.querySelector('.rest-timer-label').textContent = 'Som-hi!';
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }
}

export function startRestTimer(seconds) {
  const el = bar();
  el.querySelector('.rest-timer-label').textContent = 'Descans';
  el.classList.add('visible');
  document.body.classList.add('timer-on');
  endsAt = Date.now() + seconds * 1000;
  if (intervalId) clearInterval(intervalId);
  intervalId = setInterval(tick, 250);
  tick();
}

export function stopRestTimer() {
  if (intervalId) clearInterval(intervalId);
  intervalId = null;
  const el = document.getElementById('rest-timer');
  if (el) el.classList.remove('visible', 'done');
  document.body.classList.remove('timer-on');
}
