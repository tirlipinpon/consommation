/**
 * Objectif réduction — plafond semaine floor −10 % + pending J+1 (CONSO-25 / CONSO-58).
 */
import { getProfile } from './coach-profile.js';
import { addCalendarDays, formatLocalDate } from './coach-settings.js';

/** @typedef {import('./coach-profile.js').CoachProfile} CoachProfile */
/** @typedef {import('./coach-profile.js').ProfileStore} ProfileStore */

/**
 * @param {number} consoHabituelleJour
 * @returns {number}
 */
export function defaultCeilingFromHabitual(consoHabituelleJour) {
  const n = Number(consoHabituelleJour);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n * 7 * 0.9);
}

/**
 * Plafond actif — ignore le pending objectif.
 * @param {CoachProfile|null|undefined} profile
 * @returns {number|null}
 */
export function getEffectiveObjectif(profile) {
  if (!profile) return null;
  if (
    typeof profile.objectifPlafondSemaine === 'number' &&
    Number.isFinite(profile.objectifPlafondSemaine)
  ) {
    return profile.objectifPlafondSemaine;
  }
  return null;
}

/**
 * @param {ProfileStore} store
 * @param {number} [now]
 */
export async function ensureObjectif(store, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) throw new Error('profile_missing');
  if (current.mode !== 'reduction') return current;
  if (
    typeof current.objectifPlafondSemaine === 'number' &&
    Number.isFinite(current.objectifPlafondSemaine)
  ) {
    return current;
  }

  /** @type {CoachProfile} */
  const next = {
    ...current,
    objectifPlafondSemaine: defaultCeilingFromHabitual(current.consoHabituelleJour),
    updatedAt: now,
  };
  return store.put(next);
}

/**
 * @param {ProfileStore} store
 * @param {number} plafond
 * @param {number} [now]
 */
export async function schedulePendingObjectif(store, plafond, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) throw new Error('profile_missing');
  if (current.mode !== 'reduction') throw new Error('mode_not_reduction');

  const value = Number(plafond);
  if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
    throw new Error('plafond_invalid');
  }

  const active = getEffectiveObjectif(current);
  if (active != null && value === active) {
    return cancelPendingObjectif(store, now);
  }

  const today = formatLocalDate(now, current.timezone);
  const scheduledFor = addCalendarDays(today, 1);

  /** @type {CoachProfile} */
  const next = {
    ...current,
    pendingObjectifPlafond: value,
    pendingObjectifSince: now,
    pendingObjectifScheduledFor: scheduledFor,
    updatedAt: now,
  };
  return store.put(next);
}

/**
 * @param {ProfileStore} store
 * @param {number} [now]
 */
export async function cancelPendingObjectif(store, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) throw new Error('profile_missing');

  /** @type {CoachProfile} */
  const next = { ...current, updatedAt: now };
  delete next.pendingObjectifPlafond;
  delete next.pendingObjectifSince;
  delete next.pendingObjectifScheduledFor;
  return store.put(next);
}

/**
 * @param {ProfileStore} store
 * @param {number} [now]
 */
export async function applyPendingObjectifIfDue(store, now = Date.now()) {
  const current = await getProfile(store);
  if (
    current == null ||
    typeof current.pendingObjectifPlafond !== 'number' ||
    !Number.isFinite(current.pendingObjectifPlafond) ||
    !current.pendingObjectifScheduledFor
  ) {
    return current;
  }

  const today = formatLocalDate(now, current.timezone);
  if (today < current.pendingObjectifScheduledFor) {
    return current;
  }

  /** @type {CoachProfile} */
  const next = { ...current, updatedAt: now };
  if (current.mode === 'reduction') {
    next.objectifPlafondSemaine = current.pendingObjectifPlafond;
  }
  delete next.pendingObjectifPlafond;
  delete next.pendingObjectifSince;
  delete next.pendingObjectifScheduledFor;
  return store.put(next);
}
