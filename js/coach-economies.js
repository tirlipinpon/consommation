/**
 * Économies — éligibilité 7/7 Jours zéro + montant floor (CONSO-35 / ADR 0013).
 */
import { canConfirmZeroDay } from './coach-days.js';
import { addCalendarDays, formatLocalDate } from './coach-settings.js';

/** @typedef {import('./coach-profile.js').CoachSubstance} CoachSubstance */
/** @typedef {import('./coach-days.js').CoachZeroDay} CoachZeroDay */

/**
 * @typedef {object} EconomiesView
 * @property {number} confirmedCount
 * @property {boolean} eligible
 * @property {number|null} euros
 * @property {string} emptyLabel
 */

/**
 * @param {string} timeZone
 * @param {number} [now]
 * @returns {string[]}
 */
export function windowLocalDates(timeZone, now = Date.now()) {
  const today = formatLocalDate(now, timeZone);
  /** @type {string[]} */
  const days = [];
  for (let i = 6; i >= 0; i--) {
    days.push(addCalendarDays(today, -i));
  }
  return days;
}

/**
 * @param {number} consoHabituelleJour
 * @param {number} prixUnitaire
 * @returns {number}
 */
export function computeEconomiesEuros(consoHabituelleJour, prixUnitaire) {
  const c = Number(consoHabituelleJour);
  const p = Number(prixUnitaire);
  if (!Number.isFinite(c) || !Number.isFinite(p) || c < 0 || p < 0) return 0;
  return Math.floor(7 * c * p);
}

/**
 * Compte les Jours zéro encore compatibles dans la Fenêtre 7 j.
 *
 * @param {CoachZeroDay[]|null|undefined} zeros
 * @param {{ type?: string, ts: number }[]} events
 * @param {CoachSubstance|string} substance
 * @param {string} timeZone
 * @param {number} [now]
 * @returns {number}
 */
export function countConfirmedZerosInWindow(
  zeros,
  events,
  substance,
  timeZone,
  now = Date.now(),
) {
  const track = substance === 'verre' ? 'verre' : 'cigarette';
  /** @type {Map<string, CoachZeroDay>} */
  const byDate = new Map();
  for (const z of zeros || []) {
    if (!z || z.substance !== track) continue;
    byDate.set(z.localDate, z);
  }
  let n = 0;
  for (const day of windowLocalDates(timeZone, now)) {
    if (!byDate.has(day)) continue;
    if (!canConfirmZeroDay(events, track, timeZone, day)) continue;
    n += 1;
  }
  return n;
}

/**
 * Vue dérivée pour le slot Économies (pas de persistence).
 *
 * @param {{
 *   zeros: CoachZeroDay[]|null|undefined,
 *   events: { type?: string, ts: number }[],
 *   substance: CoachSubstance|string,
 *   timeZone: string,
 *   consoHabituelleJour: number,
 *   prixUnitaire: number,
 *   now?: number,
 * }} input
 * @returns {EconomiesView}
 */
export function getEconomiesView(input) {
  const now = input.now ?? Date.now();
  const confirmedCount = countConfirmedZerosInWindow(
    input.zeros,
    input.events,
    input.substance,
    input.timeZone,
    now,
  );
  const eligible = confirmedCount >= 7;
  return {
    confirmedCount,
    eligible,
    euros: eligible
      ? computeEconomiesEuros(input.consoHabituelleJour, input.prixUnitaire)
      : null,
    emptyLabel:
      confirmedCount <= 0
        ? 'Dès 7/7 confirmés'
        : `${confirmedCount}/7 jours confirmés`,
  };
}
