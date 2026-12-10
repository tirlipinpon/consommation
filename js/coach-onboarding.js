/**
 * Onboarding Coach minimal (CONSO-21 / 48) — création profil sans UI.
 */
import { upsertProfile } from './coach-profile.js';

/** @typedef {import('./coach-profile.js').CoachSubstance} CoachSubstance */
/** @typedef {import('./coach-profile.js').CoachMode} CoachMode */
/** @typedef {import('./coach-profile.js').ProfileStore} ProfileStore */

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
