import { TYPE_CIGARETTE, addSmoke, countForDay, deleteSmoke, getEventById } from './db.js';
import { deleteRemoteEventBackground, pushEventBackground } from './sync.js';

const UNDO_MS = 15_000;
const params = new URLSearchParams(location.search);
const statusEl = document.getElementById('status');
const countEl = document.getElementById('count');
const undoBtn = document.getElementById('undo');
const hintEl = document.getElementById('hint');

let lastId = null;
let undoTimer = null;

function setStatus(text, ok = true) {
  statusEl.textContent = text;
  statusEl.dataset.state = ok ? 'ok' : 'err';
}

async function refreshCount() {
  const n = await countForDay(new Date(), TYPE_CIGARETTE);
  countEl.textContent = String(n);
  countEl.parentElement.hidden = false;
}

async function logOne() {
  try {
    const smoke = await addSmoke();
    lastId = smoke.id;
    pushEventBackground(smoke);
    setStatus('Enregistré');
    await refreshCount();
    undoBtn.hidden = false;
    undoBtn.disabled = false;
    hintEl.textContent = 'Tu peux annuler pendant 15 secondes.';
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => {
      undoBtn.hidden = true;
      lastId = null;
      hintEl.textContent = '';
    }, UNDO_MS);
  } catch (err) {
    console.error(err);
    setStatus('Erreur d’enregistrement', false);
    hintEl.textContent = 'Réessaie ou ouvre l’app principale.';
  }
}

undoBtn.addEventListener('click', async () => {
  if (lastId == null) return;
  undoBtn.disabled = true;
  try {
    const snapshot = await getEventById(lastId);
    await deleteSmoke(lastId);
    if (snapshot) deleteRemoteEventBackground(snapshot);
    lastId = null;
    clearTimeout(undoTimer);
    undoBtn.hidden = true;
    setStatus('Annulé');
    await refreshCount();
    hintEl.textContent = 'Dernière cigarette retirée.';
  } catch (err) {
    console.error(err);
    setStatus('Impossible d’annuler', false);
    undoBtn.disabled = false;
  }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

if (params.get('dry') === '1') {
  setStatus('Mode test');
  refreshCount();
} else {
  logOne();
}
