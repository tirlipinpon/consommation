/**
 * UI tableau de bord mince Coach — direction proto C (CONSO-24 / CONSO-57).
 */
import { createIdbProfileStore, getProfile } from './coach-profile.js';
import { isCoachComplete } from './coach-onboarding.js';
import { getEffectiveProfile } from './coach-settings.js';
import { coachConsoUnitLabel, countCoachConso7d } from './coach-dashboard.js';
import { getAllSmokes } from './db.js';

/**
 * @param {{
 *   mount: HTMLElement,
 * }} opts
 */
export async function bindCoachDashboardUi({ mount }) {
  if (!mount) return;

  async function refresh() {
    const store = createIdbProfileStore();
    const profile = await getProfile(store);
    mount.innerHTML = '';
    if (!profile || !isCoachComplete(profile)) return;

    const eff = getEffectiveProfile(profile) || profile;
    const events = await getAllSmokes();
    const conso7 = countCoachConso7d(
      events,
      eff.substance,
      eff.timezone || 'UTC',
      Date.now(),
    );
    mount.appendChild(buildDashboard(eff, conso7));
  }

  /**
   * @param {import('./coach-profile.js').CoachProfile} eff
   * @param {number} conso7
   */
  function buildDashboard(eff, conso7) {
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
      slots.appendChild(slot('Objectif', 'À venir (plafond semaine)', true));
    }
    slots.appendChild(slot('Économies', 'Dès 7/7 confirmés', true));

    grid.append(whyPanel, slots);
    return grid;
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
