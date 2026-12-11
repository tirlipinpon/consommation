/**
 * Tableau de bord mince Coach — helpers purs (CONSO-24 / CONSO-56).
 */
import { addCalendarDays, formatLocalDate } from './coach-settings.js';
import {
  canConfirmZeroDay,
  countCoachConsoOnLocalDay,
} from './coach-days.js';

/** @typedef {import('./coach-profile.js').CoachSubstance} CoachSubstance */

export { canConfirmZeroDay, countCoachConsoOnLocalDay };

/**
 * Total d'événements de la substance coachée sur 7 jours locaux glissants
 * (aujourd'hui inclus + 6 jours avant), fuseau du profil.
 *
 * @param {{ type?: string, ts: number }[]} events
 * @param {CoachSubstance|string} substance
 * @param {string} timeZone
 * @param {number} [now]
 * @returns {number}
 */
export function countCoachConso7d(events, substance, timeZone, now = Date.now()) {
  const track = substance === 'verre' ? 'verre' : 'cigarette';
  const today = formatLocalDate(now, timeZone);
  const start = addCalendarDays(today, -6);
  let n = 0;
  for (const e of events || []) {
    if (e?.type !== track) continue;
    const day = formatLocalDate(Number(e.ts), timeZone);
    if (day >= start && day <= today) n += 1;
  }
  return n;
}

/**
 * ADR 0005 — un Jour zéro ne « compte » à l’affichage que s’il reste compatible
 * avec la conso du jour (sinon on le traite comme absent).
 *
 * @param {import('./coach-days.js').CoachZeroDay | null | undefined} zero
 * @param {boolean} canZero
 */
export function effectiveZeroDay(zero, canZero) {
  return zero && canZero ? zero : null;
}

/**
 * Libellé unité pour affichage.
 * @param {CoachSubstance|string} substance
 * @param {number} n
 */
export function coachConsoUnitLabel(substance, n) {
  if (substance === 'verre') return n === 1 ? 'verre' : 'verres';
  return n === 1 ? 'cigarette' : 'cigarettes';
}
