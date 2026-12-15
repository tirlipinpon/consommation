import {
  TYPE_CIGARETTE,
  TYPE_VERRE,
  addEvents,
  countByOrigin,
  deleteEventsByOrigin,
  hydrateParcoursSession,
  setDemoVisible,
} from './db.js';
import { isCompteAdmin } from './compte-admin.js';
import { supabase } from './supabase-client.js';
import {
  registerPushSubscription,
  requestPushSendTest,
  vapidPublicKeyBytes,
} from './push-api.js';
import { bindThemeToggle } from './theme.js';
import { presentQuotaLine } from './coach-ai-quota.js';
import { requestAdminQuotas } from './admin-ai-quota.js';
import { mountAdminModelRates } from './admin-model-rates-ui.js';
import { presentEmbeddingsOptIn } from './coach-memory-index.js';
import { requestMemoryIndex } from './admin-memory-optin.js';
import {
  fetchParcoursCatalogue,
  loadParcours,
  parcoursSessionStatus,
  unloadParcours,
} from './parcours-load.js';

hydrateParcoursSession();

const toastEl = document.getElementById('toast');
const refusEl = document.getElementById('admin-refus');
const refusMsg = document.getElementById('admin-refus-msg');
const hubEl = document.getElementById('admin-hub');
const blurbEl = document.getElementById('admin-blurb');
const demoCountEl = document.getElementById('admin-demo-count');
const demoAddBtn = /** @type {HTMLButtonElement | null} */ (
  document.getElementById('admin-demo-add')
);
const demoRollbackBtn = /** @type {HTMLButtonElement | null} */ (
  document.getElementById('admin-demo-rollback')
);
const pushEnableBtn = /** @type {HTMLButtonElement | null} */ (
  document.getElementById('admin-push-enable')
);
const pushSendBtn = /** @type {HTMLButtonElement | null} */ (
  document.getElementById('admin-push-send')
);
const pushStatus = document.getElementById('admin-push-status');
const parcoursListEl = document.getElementById('admin-parcours-list');
const parcoursStatusEl = document.getElementById('admin-parcours-status');
const parcoursUnloadBtn = /** @type {HTMLButtonElement | null} */ (
  document.getElementById('admin-parcours-unload')
);

/** @type {import('./parcours-load.js').ParcoursEntry[] | null} */
let parcoursCatalogue = null;

/** @param {string} msg */
function toast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

/** @param {string} msg */
function setPushStatus(msg) {
  if (pushStatus) pushStatus.textContent = msg;
}

async function syncDemoControls() {
  if (!demoAddBtn || !demoRollbackBtn || !demoCountEl) return;
  const n = await countByOrigin('demo');
  demoCountEl.textContent = String(n);
  demoAddBtn.disabled = n > 0;
  demoRollbackBtn.disabled = n === 0;
}

async function addDemo() {
  if ((await countByOrigin('demo')) > 0) {
    toast('Démo déjà présente');
    await syncDemoControls();
    return;
  }
  try {
    const res = await fetch('./data/demo-6mois.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    const rows = Array.isArray(payload?.smokes) ? payload.smokes : [];
    if (!rows.length) throw new Error('fichier démo vide');
    const prepared = rows.map((row) => ({
      ts: Number(row.ts),
      type: row.type === TYPE_VERRE ? TYPE_VERRE : TYPE_CIGARETTE,
      origin: /** @type {'demo'} */ ('demo'),
    }));
    const n = await addEvents(prepared);
    await syncDemoControls();
    toast(`Démo ajoutée · ${n} événements (local only)`);
  } catch (err) {
    console.error(err);
    toast('Impossible d’ajouter la démo');
  }
}

async function rollbackDemo() {
  const n = await deleteEventsByOrigin('demo');
  await syncDemoControls();
  toast(n ? `Démo retirée · ${n} événements` : 'Aucune démo à retirer');
}

function showTab(id) {
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    const on = btn.getAttribute('data-admin-tab') === id;
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.admin-panel').forEach((panel) => {
    const on = panel.id === `panel-${id}`;
    /** @type {HTMLElement} */ (panel).hidden = !on;
  });
  if (id === 'tokens') {
    loadQuotaTable().catch(() => {});
    modelRatesUi?.load().catch(() => {});
  }
  if (id === 'optin') {
    loadOptInPanel().catch(() => {});
  }
  if (id === 'parcours') {
    renderParcoursPanel().catch(() => {});
  }
}

/** @param {string} msg */
function setParcoursStatus(msg) {
  if (parcoursStatusEl) parcoursStatusEl.textContent = msg;
}

async function syncParcoursControls() {
  const status = await parcoursSessionStatus();
  if (parcoursUnloadBtn) {
    parcoursUnloadBtn.disabled = !status.activeId && status.eventCount === 0;
  }
  if (status.activeId) {
    setParcoursStatus(
      `Parcours actif : ${status.activeId} · ${status.eventCount} événement(s) local`,
    );
  } else if (status.eventCount > 0) {
    setParcoursStatus(
      `${status.eventCount} événement(s) parcours orphelins — retire-les.`,
    );
  } else {
    setParcoursStatus('Aucun parcours chargé.');
  }
  return status;
}

async function renderParcoursPanel() {
  if (!parcoursListEl) return;
  await syncParcoursControls();
  try {
    const cat = await fetchParcoursCatalogue();
    parcoursCatalogue = cat.parcours;
  } catch (err) {
    console.error(err);
    parcoursListEl.textContent = 'Impossible de charger le catalogue.';
    toast('Catalogue parcours inaccessible');
    return;
  }
  const status = await parcoursSessionStatus();
  parcoursListEl.replaceChildren();
  for (const entry of parcoursCatalogue) {
    const card = document.createElement('article');
    card.className = 'admin-parcours-card';
    card.dataset.parcoursId = entry.id;

    const title = document.createElement('h3');
    title.textContent = entry.title;
    card.appendChild(title);

    const meta = document.createElement('p');
    meta.className = 'admin-parcours-meta';
    meta.textContent = entry.verified
      ? `Vérifié · ${entry.domain} · ${entry.id}`
      : `En attente de vérification · ${entry.domain} · ${entry.id}`;
    card.appendChild(meta);

    const ol = document.createElement('ol');
    for (const step of entry.steps || []) {
      const li = document.createElement('li');
      li.textContent = step;
      ol.appendChild(li);
    }
    card.appendChild(ol);

    const active = status.activeId === entry.id;
    if (entry.verified) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = active ? 'Parcours chargé' : 'Charger ce parcours';
      btn.disabled = active;
      btn.addEventListener('click', () => {
        loadParcoursEntry(entry).catch(() => {});
      });
      card.appendChild(btn);
    } else {
      const prep = document.createElement('button');
      prep.type = 'button';
      prep.className = 'btn';
      prep.textContent = active
        ? 'Vérif en cours (chargé)'
        : 'Préparer la vérif';
      prep.disabled = active;
      prep.addEventListener('click', () => {
        loadParcoursEntry(entry, { allowUnverified: true }).catch(() => {});
      });
      card.appendChild(prep);
    }

    parcoursListEl.appendChild(card);
  }
}

/**
 * @param {import('./parcours-load.js').ParcoursEntry} entry
 * @param {{ allowUnverified?: boolean }} [opts]
 */
async function loadParcoursEntry(entry, opts = {}) {
  try {
    const result = await loadParcours(entry, opts);
    toast(
      `Parcours « ${entry.title} » · ${result.events} evt · ${result.coach} coach`,
    );
    await renderParcoursPanel();
  } catch (err) {
    console.error(err);
    toast(err?.message || 'Chargement parcours impossible');
  }
}

async function unloadParcoursEntry() {
  try {
    const result = await unloadParcours();
    toast(
      result.events || result.coach
        ? `Parcours retiré · ${result.events} evt · ${result.coach} coach`
        : 'Rien à retirer',
    );
    await renderParcoursPanel();
  } catch (err) {
    console.error(err);
    toast('Retrait parcours impossible');
  }
}

const ratesRoot = document.getElementById('admin-rates-root');
const modelRatesUi = ratesRoot
  ? mountAdminModelRates({
      root: ratesRoot,
      toast: (msg) => toast(msg),
    })
  : null;

const quotaStatus = document.getElementById('admin-quota-status');
const quotaBody = document.getElementById('admin-quota-body');
const quotaScroll = document.querySelector('.admin-quota-scroll');

function setQuotaStatus(msg) {
  if (quotaStatus) quotaStatus.textContent = msg;
}

/**
 * @param {{ featureKey: string, label: string, window: string, successes: number, max: number, costLabel: string }[]} rows
 */
function renderQuotaRows(rows) {
  if (!quotaBody) return;
  quotaBody.replaceChildren();
  for (const row of rows) {
    const tr = document.createElement('tr');
    const name = document.createElement('td');
    name.textContent = row.label;
    const win = document.createElement('td');
    win.textContent = row.window;
    const ok = document.createElement('td');
    ok.textContent = String(row.successes);
    const cost = document.createElement('td');
    cost.textContent = row.costLabel;
    const maxCell = document.createElement('td');
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.max = '999';
    input.step = '1';
    input.value = String(row.max);
    input.setAttribute('aria-label', `Plafond ${row.label}`);
    input.addEventListener('change', () => {
      const next = Number(input.value);
      const previous = row.max;
      if (!Number.isInteger(next) || next < 0) {
        input.value = String(previous);
        return;
      }
      input.disabled = true;
      requestAdminQuotas('set', { featureKey: row.featureKey, quotaMax: next })
        .then(({ status, body }) => {
          if (status === 200 && Array.isArray(body?.lines)) {
            renderQuotaRows(body.lines.map(presentQuotaLine));
            setQuotaStatus('');
            toast('Plafond enregistré');
            return;
          }
          input.value = String(previous);
          setQuotaStatus('Le plafond n’a pas été enregistré.');
          toast('Enregistrement impossible');
        })
        .catch(() => {
          input.value = String(previous);
          setQuotaStatus('Hors ligne — le plafond n’a pas changé.');
          toast('Hors ligne');
        })
        .finally(() => {
          input.disabled = false;
        });
    });
    maxCell.append(input);
    tr.append(name, win, ok, cost, maxCell);
    quotaBody.append(tr);
  }
}

async function loadQuotaTable() {
  if (!quotaBody) return;
  setQuotaStatus('Lecture des plafonds…');
  quotaBody.replaceChildren();
  if (quotaScroll) quotaScroll.hidden = true;
  try {
    const { status, body } = await requestAdminQuotas('read');
    if (status === 200 && Array.isArray(body?.lines)) {
      renderQuotaRows(body.lines.map(presentQuotaLine));
      if (quotaScroll) quotaScroll.hidden = false;
      setQuotaStatus(body.lines.length ? '' : 'Aucun plafond configuré.');
      return;
    }
    setQuotaStatus(
      status === 403
        ? 'Ce compte ne peut pas lire les plafonds.'
        : 'Impossible de lire les plafonds.',
    );
  } catch {
    setQuotaStatus('Hors ligne — les plafonds ne sont pas affichés.');
  }
}

const optInStatus = document.getElementById('admin-optin-status');
const optInToggle = /** @type {HTMLInputElement | null} */ (
  document.getElementById('admin-optin-toggle')
);

function setOptInStatus(msg) {
  if (optInStatus) optInStatus.textContent = msg;
}

async function loadOptInPanel() {
  if (!optInToggle) return;
  setOptInStatus('Lecture du flag…');
  optInToggle.disabled = true;
  try {
    const { status, body } = await requestMemoryIndex('get_opt_in');
    if (status === 200) {
      const presented = presentEmbeddingsOptIn({
        embeddingsOptIn: Boolean(body?.embeddingsOptIn),
      });
      optInToggle.checked = presented.embeddingsOptIn;
      setOptInStatus(
        presented.embeddingsOptIn
          ? 'Opt-in ON pour ce Compte (données serveur).'
          : 'Opt-in OFF — aucun embedding.',
      );
      return;
    }
    setOptInStatus(
      status === 401
        ? 'Session requise.'
        : 'Impossible de lire l’opt-in.',
    );
  } catch {
    setOptInStatus('Hors ligne — opt-in non affiché.');
  } finally {
    optInToggle.disabled = false;
  }
}

optInToggle?.addEventListener('change', () => {
  if (!optInToggle) return;
  const next = optInToggle.checked;
  const previous = !next;
  optInToggle.disabled = true;
  setOptInStatus(next ? 'Activation + rattrapage…' : 'Désactivation…');
  requestMemoryIndex('set_opt_in', { embeddingsOptIn: next })
    .then(({ status, body }) => {
      if (status === 200 && typeof body?.embeddingsOptIn === 'boolean') {
        const presented = presentEmbeddingsOptIn({
          embeddingsOptIn: body.embeddingsOptIn,
        });
        optInToggle.checked = presented.embeddingsOptIn;
        setOptInStatus(
          presented.embeddingsOptIn
            ? 'Opt-in ON — historique rattrapé si possible.'
            : 'Opt-in OFF — plus de nouvel embedding.',
        );
        toast(presented.embeddingsOptIn ? 'Opt-in activé' : 'Opt-in désactivé');
        return;
      }
      optInToggle.checked = previous;
      setOptInStatus(
        status === 403
          ? 'Compte non admin — flag inchangé.'
          : 'Le flag n’a pas été enregistré.',
      );
      toast('Enregistrement impossible');
    })
    .catch(() => {
      optInToggle.checked = previous;
      setOptInStatus('Hors ligne — flag inchangé.');
      toast('Hors ligne');
    })
    .finally(() => {
      optInToggle.disabled = false;
    });
});

/**
 * @param {string} email
 */
function renderGate(email) {
  const admin = isCompteAdmin(email);
  // Carnet policy: never reveal demo rows via this page's side effects on index.
  setDemoVisible(false);
  if (!refusEl || !hubEl) return;
  if (!admin) {
    hubEl.hidden = true;
    refusEl.hidden = false;
    if (blurbEl) blurbEl.hidden = true;
    if (refusMsg) {
      refusMsg.textContent = email
        ? 'Ce compte n’a pas accès aux outils admin.'
        : 'Connecte-toi avec le compte admin pour ouvrir les outils.';
    }
    return;
  }
  refusEl.hidden = true;
  hubEl.hidden = false;
  if (blurbEl) blurbEl.hidden = false;
  syncDemoControls().catch(() => {});
  syncParcoursControls().catch(() => {});
}

demoAddBtn?.addEventListener('click', () => {
  addDemo().catch(() => {});
});
demoRollbackBtn?.addEventListener('click', () => {
  rollbackDemo().catch(() => {});
});
parcoursUnloadBtn?.addEventListener('click', () => {
  unloadParcoursEntry().catch(() => {});
});

document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-admin-tab');
    if (id) showTab(id);
  });
});

pushEnableBtn?.addEventListener('click', async () => {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    setPushStatus('Push non supporté sur ce navigateur.');
    toast('Push non supporté');
    return;
  }
  pushEnableBtn.disabled = true;
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setPushStatus('Permission refusée — pas de push app fermée.');
      toast('Permission notifications refusée');
      return;
    }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: vapidPublicKeyBytes(),
    });
    const result = await registerPushSubscription(sub);
    if (!result.ok) {
      setPushStatus(
        result.error === 'compte_required'
          ? 'Compte requis pour le push serveur.'
          : `Échec abonnement : ${result.error}`,
      );
      toast('Abonnement push impossible');
      return;
    }
    setPushStatus('Abonnement enregistré. Tu peux envoyer un push test.');
    toast('Notifs test activées');
  } catch (err) {
    console.error(err);
    setPushStatus(err?.message || 'Échec activation push');
    toast('Activation push impossible');
  } finally {
    pushEnableBtn.disabled = false;
  }
});

pushSendBtn?.addEventListener('click', async () => {
  pushSendBtn.disabled = true;
  try {
    const { status, body } = await requestPushSendTest();
    if (status === 401) {
      setPushStatus('Compte requis.');
      toast('Connecte-toi d’abord');
      return;
    }
    if (status === 400 && body?.error === 'no_subscriptions') {
      setPushStatus('Aucun abonnement — active les notifs d’abord.');
      toast('Active les notifs d’abord');
      return;
    }
    if (status >= 200 && status < 300 && body?.ok) {
      setPushStatus(`Push envoyé (${body.sent}). Tue l’app Android pour vérifier.`);
      toast('Push test envoyé');
      return;
    }
    setPushStatus(`Échec envoi (${status}) : ${body?.error || 'inconnu'}`);
    toast('Envoi push impossible');
  } catch (err) {
    console.error(err);
    setPushStatus(err?.message || 'Échec envoi');
    toast('Envoi push impossible');
  } finally {
    pushSendBtn.disabled = false;
  }
});

bindThemeToggle();

const { data } = await supabase.auth.getSession();
const email = data.session?.user?.email || '';
renderGate(email);

supabase.auth.onAuthStateChange((_event, session) => {
  renderGate(session?.user?.email || '');
});

showTab('demo');
