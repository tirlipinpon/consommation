/**
 * Onboarding Coach — création minimale (21) + complétion pourquoi/prix (22).
 */
import { getProfile, upsertProfile } from './coach-profile.js';

/** @typedef {import('./coach-profile.js').CoachSubstance} CoachSubstance */
/** @typedef {import('./coach-profile.js').CoachMode} CoachMode */
/** @typedef {import('./coach-profile.js').CoachProfile} CoachProfile */
/** @typedef {import('./coach-profile.js').ProfileStore} ProfileStore */

/**
 * @param {CoachProfile|null|undefined} profile
 * @returns {boolean}
 */
export function isCoachComplete(profile) {
  return Boolean(profile?.pourquoi && String(profile.pourquoi).trim().length > 0);
}

/**
 * @param {typeof Intl} [intl]
 * @returns {string}
 */
export function resolveDeviceTimezone(intl = globalThis.Intl) {
  try {
    const tz = intl?.DateTimeFormat?.().resolvedOptions?.().timeZone;
    return tz && String(tz).trim() ? String(tz) : 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * @param {ProfileStore} store
 * @param {{
 *   substance: string,
 *   mode: string,
 *   consoHabituelleJour: number,
 *   timezone?: string,
 * }} input
 * @param {number} [now]
 * @param {{ timezone?: string }} [opts]
 */
export async function createOnboardingProfile(store, input, now = Date.now(), opts = {}) {
  const conso = Number(input.consoHabituelleJour);
  if (!Number.isFinite(conso) || conso <= 0) {
    throw new Error('conso_invalid');
  }

  /** @type {CoachSubstance | null} */
  let substance = null;
  if (input.substance === 'cigarette' || input.substance === 'verre') {
    substance = input.substance;
  }
  if (!substance) {
    throw new Error('substance_invalid');
  }

  /** @type {CoachMode | null} */
  let mode = null;
  if (input.mode === 'reduction' || input.mode === 'arret') {
    mode = input.mode;
  }
  if (!mode) {
    throw new Error('mode_invalid');
  }

  const timezone =
    (input.timezone && String(input.timezone).trim()) ||
    (opts.timezone && String(opts.timezone).trim()) ||
    resolveDeviceTimezone();

  /** @type {Parameters<typeof upsertProfile>[1]} */
  const payload = {
    substance,
    mode,
    consoHabituelleJour: conso,
    prixUnitaire: 0,
    pourquoi: '',
    timezone,
  };
  if (mode === 'arret') {
    payload.debutAbstinence = now;
  }

  return upsertProfile(store, payload, now);
}

/**
 * @param {ProfileStore} store
 * @param {{ pourquoi: string, prixUnitaire: number }} input
 * @param {number} [now]
 */
export async function completeOnboardingProfile(store, input, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) {
    throw new Error('profile_missing');
  }

  const pourquoi = String(input.pourquoi ?? '').trim();
  if (!pourquoi) {
    throw new Error('pourquoi_invalid');
  }

  const prix = Number(input.prixUnitaire);
  if (!Number.isFinite(prix) || prix < 0) {
    throw new Error('prix_invalid');
  }

  /** @type {Parameters<typeof upsertProfile>[1]} */
  const payload = {
    substance: current.substance,
    mode: current.mode,
    consoHabituelleJour: current.consoHabituelleJour,
    prixUnitaire: prix,
    pourquoi,
    timezone: current.timezone,
  };
  if (typeof current.debutAbstinence === 'number') {
    payload.debutAbstinence = current.debutAbstinence;
  }

  return upsertProfile(store, payload, now);
}
