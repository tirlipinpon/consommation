/**
 * UI tableau de bord mince Coach — Objectif réduction direction B (CONSO-25 / CONSO-59).
 */
import { createIdbProfileStore, getProfile } from './coach-profile.js';
import { isCoachComplete } from './coach-onboarding.js';
import { applyPendingIfDue, getEffectiveProfile } from './coach-settings.js';
import { coachConsoUnitLabel, countCoachConso7d } from './coach-dashboard.js';
import {
  applyPendingObjectifIfDue,
  cancelPendingObjectif,
  ensureObjectif,
  getEffectiveObjectif,
  schedulePendingObjectif,
} from './coach-objectif.js';
import { getAllSmokes } from './db.js';

/**
 * @param {{
 *   mount: HTMLElement,
 * }} opts
 */
export async function bindCoachDashboardUi({ mount }) {
  if (!mount) return;

  /** @type {HTMLElement | null} */
  let sheetRoot = null;

  async function refresh() {
    closeSheet();
    const store = createIdbProfileStore();
    let profile = await getProfile(store);
    mount.innerHTML = '';
    if (!profile || !isCoachComplete(profile)) return;

    // Un seul store : réglages puis objectif (évite écrasement LWW concurrent)
    await applyPendingIfDue(store);
    await applyPendingObjectifIfDue(store);
    profile = (await ensureObjectif(store)) || (await getProfile(store));
    if (!profile) return;

    const eff = getEffectiveProfile(profile) || profile;
    const events = await getAllSmokes();
    const conso7 = countCoachConso7d(
      events,
      eff.substance,
      eff.timezone || 'UTC',
      Date.now(),
    );
    mount.appendChild(buildDashboard(profile, eff, conso7, store));
  }

  /**
   * @param {import('./coach-profile.js').CoachProfile} profile
   * @param {import('./coach-profile.js').CoachProfile} eff
   * @param {number} conso7
   * @param {import('./coach-profile.js').ProfileStore} store
   */
  function buildDashboard(profile, eff, conso7, store) {
    const grid = document.createElement('div');
    grid.className = 'coach-dash';
    grid.setAttribute('role', 'region');
    grid.setAttribute('aria-label', 'Tableau de bord Coach');

    const whyPanel = document.createElement('div');
    whyPanel.className = 'coach-dash-why';
    const why = document.createElement('p');
    const text = String(eff.pourquoi || '').trim();
    why.textContent = text ? '« ' + text + ' »' : '';
    whyPanel.appendChild(why);

    const slots = document.createElement('div');
    slots.className = 'coach-dash-slots';

    slots.appendChild(
      slot(
        '7 jours',
        `${conso7} ${coachConsoUnitLabel(eff.substance, conso7)}`,
        false,
        true,
      ),
    );

    if (eff.mode === 'arret') {
      slots.appendChild(slot('Compteur', 'À venir (temps d’arrêt)', true));
    } else {
      slots.appendChild(buildObjectifSlot(profile, conso7, store));
    }
    slots.appendChild(slot('Économies', 'Dès 7/7 confirmés', true));

    grid.append(whyPanel, slots);
    return grid;
  }

  /**
   * @param {import('./coach-profile.js').CoachProfile} profile
   * @param {number} conso7
   * @param {import('./coach-profile.js').ProfileStore} store
   */
  function buildObjectifSlot(profile, conso7, store) {
    const active = getEffectiveObjectif(profile);
    const pending =
      typeof profile.pendingObjectifPlafond === 'number' &&
      Number.isFinite(profile.pendingObjectifPlafond)
        ? profile.pendingObjectifPlafond
        : null;
    const shown = pending != null ? pending : active;

    const obj = document.createElement('div');
    obj.className =
      'coach-dash-slot coach-obj-slot' + (pending != null ? ' is-pending' : '');

    const top = document.createElement('div');
    top.className = 'coach-obj-top';
    const name = document.createElement('span');
    name.className = 'coach-dash-name';
    name.textContent = 'Objectif';

    const controls = document.createElement('div');
    controls.className = 'coach-obj-controls';

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'coach-obj-round';
    minus.setAttribute('aria-label', 'Baisser le plafond');
    minus.textContent = '−';
    minus.addEventListener('click', () => {
      void nudge(store, (pending ?? active ?? 0) - 1);
    });

    const ratioHit = document.createElement('button');
    ratioHit.type = 'button';
    ratioHit.className = 'coach-obj-ratio';
    ratioHit.title = 'Ajuster le plafond';
    const left = document.createElement('span');
    left.textContent = String(conso7);
    const slash = document.createElement('span');
    slash.className = 'coach-obj-slash';
    slash.textContent = '/';
    const right = document.createElement('span');
    right.className =
      'coach-obj-ceiling' + (pending != null ? ' is-pending' : '');
    right.textContent = shown == null ? '—' : String(shown);
    ratioHit.append(left, slash, right);
    ratioHit.addEventListener('click', () => {
      openSheet(store, shown ?? 0, active ?? 0);
    });

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'coach-obj-round';
    plus.setAttribute('aria-label', 'Augmenter le plafond');
    plus.textContent = '+';
    plus.addEventListener('click', () => {
      void nudge(store, (pending ?? active ?? 0) + 1);
    });

    controls.append(minus, ratioHit, plus);
    top.append(name, controls);
    obj.appendChild(top);

    if (pending != null) {
      const hint = document.createElement('div');
      hint.className = 'coach-obj-hint';
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.textContent = 'Annuler';
      undo.setAttribute('aria-label', 'Annuler le plafond prévu pour demain');
      undo.addEventListener('click', () => {
        void (async () => {
          await cancelPendingObjectif(store);
          document.dispatchEvent(new Event('conso:coach-changed'));
        })();
      });
      hint.appendChild(undo);
      obj.appendChild(hint);
    }

    return obj;
  }

  /**
   * @param {import('./coach-profile.js').ProfileStore} store
   * @param {number} nextPlafond
   */
  async function nudge(store, nextPlafond) {
    const value = Math.max(0, Math.floor(Number(nextPlafond)));
    await schedulePendingObjectif(store, value);
    document.dispatchEvent(new Event('conso:coach-changed'));
  }

  /**
   * @param {import('./coach-profile.js').ProfileStore} store
   * @param {number} draft
   * @param {number} active
   */
  function openSheet(store, draft, active) {
    closeSheet();
    let current = Math.max(0, Math.floor(Number(draft)));

    const backdrop = document.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'coach-obj-sheet-backdrop';
    backdrop.setAttribute('aria-label', 'Fermer');
    backdrop.addEventListener('click', closeSheet);

    const sheet = document.createElement('div');
    sheet.className = 'coach-obj-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Plafond semaine');

    const h2 = document.createElement('h2');
    h2.textContent = 'Plafond semaine';
    const muted = document.createElement('p');
    muted.className = 'muted';
    muted.textContent =
      'Effet demain. Aujourd’hui reste à ' + active + '.';

    const big = document.createElement('div');
    big.className = 'coach-obj-sheet-big';
    big.textContent = String(current);

    const step = document.createElement('div');
    step.className = 'coach-obj-sheet-stepper';
    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'coach-obj-round';
    minus.setAttribute('aria-label', 'Baisser');
    minus.textContent = '−';
    minus.addEventListener('click', () => {
      current = Math.max(0, current - 1);
      big.textContent = String(current);
    });
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'coach-obj-round';
    plus.setAttribute('aria-label', 'Augmenter');
    plus.textContent = '+';
    plus.addEventListener('click', () => {
      current += 1;
      big.textContent = String(current);
    });
    step.append(minus, plus);

    const actions = document.createElement('div');
    actions.className = 'coach-obj-sheet-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'btn btn-primary';
    save.textContent = 'Enregistrer pour demain';
    save.addEventListener('click', () => {
      void (async () => {
        await schedulePendingObjectif(store, current);
        closeSheet();
        document.dispatchEvent(new Event('conso:coach-changed'));
      })();
    });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn';
    cancel.textContent = 'Fermer';
    cancel.addEventListener('click', closeSheet);
    actions.append(save, cancel);

    sheet.append(h2, muted, big, step, actions);

    sheetRoot = document.createElement('div');
    sheetRoot.className = 'coach-obj-sheet-root';
    sheetRoot.append(backdrop, sheet);
    document.body.appendChild(sheetRoot);
  }

  function closeSheet() {
    if (sheetRoot) {
      sheetRoot.remove();
      sheetRoot = null;
    }
  }

  /**
   * @param {string} name
   * @param {string} main
   * @param {boolean} empty
   * @param {boolean} [primary]
   */
  function slot(name, main, empty, primary) {
    const s = document.createElement('div');
    s.className = 'coach-dash-slot' + (primary ? ' is-primary' : '');
    const n = document.createElement('span');
    n.className = 'coach-dash-name';
    n.textContent = name;
    const v = document.createElement('span');
    v.className = empty ? 'coach-dash-empty' : 'coach-dash-num';
    v.textContent = main;
    s.append(n, v);
    return s;
  }

  await refresh();
  document.addEventListener('conso:synced', () => {
    void refresh();
  });
  document.addEventListener('conso:coach-changed', () => {
    void refresh();
  });
}
