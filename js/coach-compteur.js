/**
 * Compteur d’arrêt — temps depuis debutAbstinence (CONSO-26 / CONSO-60).
 */
import { getProfile } from './coach-profile.js';

/** @typedef {import('./coach-profile.js').CoachProfile} CoachProfile */
/** @typedef {import('./coach-profile.js').ProfileStore} ProfileStore */
/** @typedef {import('./coach-profile.js').CoachSubstance} CoachSubstance */

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const MIN_MS = 60_000;

/**
 * @param {number} debut
 * @param {number} now
 * @returns {{ j: number, h: number, m: number }}
 */
export function formatElapsed(debut, now) {
  let ms = Math.max(0, Number(now) - Number(debut));
  if (!Number.isFinite(ms)) ms = 0;
  const j = Math.floor(ms / DAY_MS);
  ms -= j * DAY_MS;
  const h = Math.floor(ms / HOUR_MS);
  ms -= h * HOUR_MS;
  const m = Math.floor(ms / MIN_MS);
  return { j, h, m };
}

/**
 * @param {{ j: number, h: number, m: number }} e
 * @returns {string}
 */
export function labelElapsed(e) {
  return `${e.j}j ${e.h}h ${e.m}min`;
}

/**
 * @param {ProfileStore} store
 * @param {number} [now]
 */
export async function ensureDebutAbstinence(store, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) throw new Error('profile_missing');
  if (current.mode !== 'arret') return current;
  if (
    typeof current.debutAbstinence === 'number' &&
    Number.isFinite(current.debutAbstinence)
  ) {
    return current;
  }

  /** @type {CoachProfile} */
  const next = {
    ...current,
    debutAbstinence: now,
    updatedAt: now,
  };
  return store.put(next);
}

/**
 * @param {ProfileStore} store
 * @param {number} debutMs
 * @param {number} [now]
 */
export async function setDebutAbstinence(store, debutMs, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) throw new Error('profile_missing');
  if (current.mode !== 'arret') throw new Error('mode_not_arret');

  const value = Number(debutMs);
  if (!Number.isFinite(value)) throw new Error('debut_invalid');
  if (value > now) throw new Error('debut_in_future');

  /** @type {CoachProfile} */
  const next = {
    ...current,
    debutAbstinence: value,
    updatedAt: now,
  };
  return store.put(next);
}

/**
 * @param {ProfileStore} store
 * @param {CoachSubstance | string} eventType
 * @param {number} [now]
 */
export async function resetOnCoachPlus(store, eventType, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) return current;
  if (current.mode !== 'arret') return current;
  if (eventType !== current.substance) return current;

  /** @type {CoachProfile} */
  const next = {
    ...current,
    debutAbstinence: now,
    updatedAt: now,
  };
  return store.put(next);
}

/**
 * Ajuste le début via une unité affichée (▲ allonge le temps écoulé).
 * @param {ProfileStore} store
 * @param {'j'|'h'|'m'} unit
 * @param {1|-1} delta
 * @param {number} [now]
 */
export async function nudgeElapsedUnit(store, unit, delta, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) throw new Error('profile_missing');
  if (current.mode !== 'arret') throw new Error('mode_not_arret');
  const debut =
    typeof current.debutAbstinence === 'number' &&
    Number.isFinite(current.debutAbstinence)
      ? current.debutAbstinence
      : now;
  const step = unit === 'j' ? DAY_MS : unit === 'h' ? HOUR_MS : MIN_MS;
  let next = debut - Number(delta) * step;
  if (next > now) next = now;
  return setDebutAbstinence(store, next, now);
}
