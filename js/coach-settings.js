/**
 * Réglages coach — pending effet J+1 (CONSO-23 / CONSO-54).
 */
import { getProfile } from './coach-profile.js';

/** @typedef {import('./coach-profile.js').CoachProfile} CoachProfile */
/** @typedef {import('./coach-profile.js').ProfileStore} ProfileStore */
/** @typedef {import('./coach-profile.js').CoachSubstance} CoachSubstance */
/** @typedef {import('./coach-profile.js').CoachMode} CoachMode */

/**
 * @typedef {object} CoachPendingDraft
 * @property {CoachSubstance} substance
 * @property {CoachMode} mode
 * @property {number} consoHabituelleJour
 * @property {number} prixUnitaire
 * @property {string} pourquoi
 * @property {number} [debutAbstinence]
 */

/**
 * @param {number} ms
 * @param {string} timeZone
 * @returns {string} YYYY-MM-DD
 */
export function formatLocalDate(ms, timeZone) {
  const tz = timeZone && String(timeZone).trim() ? String(timeZone) : 'UTC';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  if (!y || !m || !d) return '1970-01-01';
  return `${y}-${m}-${d}`;
}

/**
 * Minutes depuis minuit sur le Jour local (fuseau du Profil).
 * @param {number} ms
 * @param {string} timeZone
 * @returns {number}
 */
export function localMinuteOfDay(ms, timeZone) {
  const tz = timeZone && String(timeZone).trim() ? String(timeZone) : 'UTC';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return 0;
  // en-GB peut rendre 24:xx à minuit dans certains fuseaux
  const h = hour === 24 ? 0 : hour;
  return h * 60 + minute;
}

/**
 * @param {string} yyyyMmDd
 * @param {number} days
 * @returns {string}
 */
export function addCalendarDays(yyyyMmDd, days) {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Cadre actif du jour — ignore le pending.
 * @param {CoachProfile|null|undefined} profile
 * @returns {CoachProfile|null}
 */
export function getEffectiveProfile(profile) {
  if (!profile) return null;
  /** @type {CoachProfile} */
  const out = {
    id: profile.id,
    substance: profile.substance,
    mode: profile.mode,
    consoHabituelleJour: profile.consoHabituelleJour,
    prixUnitaire: profile.prixUnitaire,
    pourquoi: profile.pourquoi,
    timezone: profile.timezone,
    updatedAt: profile.updatedAt,
  };
  if (typeof profile.debutAbstinence === 'number') {
    out.debutAbstinence = profile.debutAbstinence;
  }
  if (typeof profile.objectifPlafondSemaine === 'number') {
    out.objectifPlafondSemaine = profile.objectifPlafondSemaine;
  }
  return out;
}

/**
 * @param {object} input
 * @param {number} now
 * @returns {CoachPendingDraft}
 */
function normalizeDraft(input, now) {
  /** @type {CoachSubstance | null} */
  let substance = null;
  if (input.substance === 'cigarette' || input.substance === 'verre') {
    substance = input.substance;
  }
  if (!substance) throw new Error('substance_invalid');

  /** @type {CoachMode | null} */
  let mode = null;
  if (input.mode === 'reduction' || input.mode === 'arret') {
    mode = input.mode;
  }
  if (!mode) throw new Error('mode_invalid');

  const conso = Number(input.consoHabituelleJour);
  if (!Number.isFinite(conso) || conso <= 0) throw new Error('conso_invalid');

  const prix = Number(input.prixUnitaire);
  if (!Number.isFinite(prix) || prix < 0) throw new Error('prix_invalid');

  const pourquoi = String(input.pourquoi ?? '').trim();
  if (!pourquoi) throw new Error('pourquoi_invalid');

  /** @type {CoachPendingDraft} */
  const draft = {
    substance,
    mode,
    consoHabituelleJour: conso,
    prixUnitaire: prix,
    pourquoi,
  };
  if (mode === 'arret') {
    draft.debutAbstinence = now;
  }
  return draft;
}

/**
 * @param {ProfileStore} store
 * @param {{
 *   substance: string,
 *   mode: string,
 *   consoHabituelleJour: number,
 *   prixUnitaire: number,
 *   pourquoi: string,
 * }} input
 * @param {number} [now]
 */
export async function schedulePending(store, input, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) throw new Error('profile_missing');

  const draft = normalizeDraft(input, now);
  const today = formatLocalDate(now, current.timezone);
  const scheduledFor = addCalendarDays(today, 1);

  /** @type {CoachProfile} */
  const next = {
    ...current,
    pending: draft,
    pendingSince: now,
    pendingScheduledFor: scheduledFor,
    updatedAt: now,
  };
  return store.put(next);
}

/**
 * @param {ProfileStore} store
 * @param {number} [now]
 */
export async function cancelPending(store, now = Date.now()) {
  const current = await getProfile(store);
  if (!current) throw new Error('profile_missing');

  /** @type {CoachProfile} */
  const next = { ...current, updatedAt: now };
  delete next.pending;
  delete next.pendingSince;
  delete next.pendingScheduledFor;
  return store.put(next);
}

/**
 * @param {ProfileStore} store
 * @param {number} [now]
 */
export async function applyPendingIfDue(store, now = Date.now()) {
  const current = await getProfile(store);
  if (!current?.pending || !current.pendingScheduledFor) {
    return current;
  }

  const today = formatLocalDate(now, current.timezone);
  if (today < current.pendingScheduledFor) {
    return current;
  }

  const p = current.pending;
  /** @type {CoachProfile} */
  const next = {
    ...current,
    substance: p.substance === 'verre' ? 'verre' : 'cigarette',
    mode: p.mode === 'arret' ? 'arret' : 'reduction',
    consoHabituelleJour: Number(p.consoHabituelleJour),
    prixUnitaire: Number(p.prixUnitaire),
    pourquoi: String(p.pourquoi || ''),
    timezone: current.timezone,
    updatedAt: now,
  };
  if (typeof p.debutAbstinence === 'number' && Number.isFinite(p.debutAbstinence)) {
    next.debutAbstinence = p.debutAbstinence;
  } else {
    delete next.debutAbstinence;
  }
  delete next.pending;
  delete next.pendingSince;
  delete next.pendingScheduledFor;
  return store.put(next);
}
