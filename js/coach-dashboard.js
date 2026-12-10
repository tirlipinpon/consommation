/**
 * Tableau de bord mince Coach — helpers purs (CONSO-24 / CONSO-56).
 */
import { addCalendarDays, formatLocalDate } from './coach-settings.js';

/** @typedef {import('./coach-profile.js').CoachSubstance} CoachSubstance */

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
 * Total d'événements de la substance coachée sur un Jour local précis.
 *
 * @param {{ type?: string, ts: number }[]} events
 * @param {CoachSubstance|string} substance
 * @param {string} timeZone
 * @param {string} localDate YYYY-MM-DD
 * @returns {number}
 */
export function countCoachConsoOnLocalDay(events, substance, timeZone, localDate) {
  const track = substance === 'verre' ? 'verre' : 'cigarette';
  let n = 0;
  for (const e of events || []) {
    if (e?.type !== track) continue;
    if (formatLocalDate(Number(e.ts), timeZone) === localDate) n += 1;
  }
  return n;
}

/**
 * Un Jour zéro n’est confirmable que si aucune conso de la substance ce jour-là.
 *
 * @param {{ type?: string, ts: number }[]} events
 * @param {CoachSubstance|string} substance
 * @param {string} timeZone
 * @param {string} localDate
 */
export function canConfirmZeroDay(events, substance, timeZone, localDate) {
  return countCoachConsoOnLocalDay(events, substance, timeZone, localDate) === 0;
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
