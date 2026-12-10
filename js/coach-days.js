/**
 * Check-ins et Jours zéro — dates civiles locales explicites.
 */
import {
  createMemoryCollectionStore,
  queuePendingDelete,
  readPendingDeletes,
  syncCollection,
  writePendingDeletes,
} from './coach-collection.js';
import { COACH_CHECKIN_STORE, COACH_ZERO_STORE, openConsommationDb } from './db.js';

/** @typedef {'cigarette'|'verre'} CoachSubstance */
/** @typedef {'difficile'|'moyen'|'bien'|'tres_bien'} CheckinLevel */

/**
 * @typedef {object} CoachCheckin
 * @property {string} id
 * @property {CoachSubstance} substance
 * @property {string} localDate
 * @property {CheckinLevel} level
 * @property {string} [note]
 * @property {number} updatedAt
 */

/**
 * @typedef {object} CoachZeroDay
 * @property {string} id
 * @property {CoachSubstance} substance
 * @property {string} localDate
 * @property {number} updatedAt
 */

const CHECKIN_PENDING = 'coach-checkin-pending-deletes';
const ZERO_PENDING = 'coach-zero-pending-deletes';

/** @returns {string} */
export function newCoachId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `coach-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** @param {string} value */
export function assertLocalDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('localDate invalide');
  }
  return value;
}

/**
 * @param {Partial<CoachCheckin> & { substance: CoachSubstance, localDate: string, level: CheckinLevel }} input
 * @param {number} now
 * @param {string} [existingId]
 */
export function normalizeCheckin(input, now, existingId) {
  assertLocalDate(input.localDate);
  const level =
    input.level === 'difficile' ||
    input.level === 'moyen' ||
    input.level === 'bien' ||
    input.level === 'tres_bien'
      ? input.level
      : 'moyen';
  /** @type {CoachCheckin} */
  const row = {
    id: existingId || input.id || newCoachId(),
    substance: input.substance === 'verre' ? 'verre' : 'cigarette',
    localDate: input.localDate,
    level,
    updatedAt: now,
  };
  if (typeof input.note === 'string' && input.note) row.note = input.note;
  return row;
}

/**
 * @param {Partial<CoachZeroDay> & { substance: CoachSubstance, localDate: string }} input
 * @param {number} now
 * @param {string} [existingId]
 */
export function normalizeZeroDay(input, now, existingId) {
  assertLocalDate(input.localDate);
  return {
    id: existingId || input.id || newCoachId(),
    substance: input.substance === 'verre' ? 'verre' : 'cigarette',
    localDate: input.localDate,
    updatedAt: now,
  };
}

/**
 * @param {CheckinLevel | string | null | undefined} level
 * @returns {string}
 */
export function checkinLevelLabel(level) {
  if (level === 'difficile') return 'Difficile';
  if (level === 'moyen') return 'Moyen';
  if (level === 'bien') return 'Bien';
  if (level === 'tres_bien') return 'Très bien';
  return '—';
}

/**
 * @param {ReturnType<typeof createMemoryCollectionStore>} store
 * @param {CoachSubstance | string} substance
 * @param {string} localDate
 * @returns {Promise<CoachCheckin|null>}
 */
export async function getCheckinForDay(store, substance, localDate) {
  assertLocalDate(localDate);
  const key = substance === 'verre' ? 'verre' : 'cigarette';
  const all = await store.list();
  return (
    all.find((r) => r.substance === key && r.localDate === localDate) || null
  );
}

/**
 * @param {ReturnType<typeof createMemoryCollectionStore>} store
 * @param {CoachSubstance | string} substance
 * @param {string} localDate
 * @returns {Promise<CoachZeroDay|null>}
 */
export async function getZeroForDay(store, substance, localDate) {
  assertLocalDate(localDate);
  const key = substance === 'verre' ? 'verre' : 'cigarette';
  const all = await store.list();
  return (
    all.find((r) => r.substance === key && r.localDate === localDate) || null
  );
}

/**
 * Retire le Jour zéro du jour (si présent) et file le delete sync.
 * @param {ReturnType<typeof createMemoryCollectionStore>} store
 * @param {CoachSubstance | string} substance
 * @param {string} localDate
 * @returns {Promise<CoachZeroDay|null>}
 */
export async function clearZeroDayForLocalDate(store, substance, localDate) {
  const existing = await getZeroForDay(store, substance, localDate);
  if (!existing) return null;
  await deleteZeroDayTracking(store, existing.id);
  return existing;
}

/**
 * Upsert check-in for substance+localDate (one per day).
 * `note` omitted → conserve la note existante ; `note: ''` → efface.
 * @param {ReturnType<typeof createMemoryCollectionStore>} store
 * @param {Parameters<typeof normalizeCheckin>[0]} input
 * @param {number} [now]
 */
export async function upsertCheckin(store, input, now = Date.now()) {
  const all = await store.list();
  const substance = input.substance === 'verre' ? 'verre' : 'cigarette';
  const existing = all.find(
    (r) => r.substance === substance && r.localDate === input.localDate,
  );
  /** @type {Parameters<typeof normalizeCheckin>[0]} */
  const merged = { ...input, substance };
  if (
    merged.note === undefined &&
    existing &&
    typeof existing.note === 'string' &&
    existing.note
  ) {
    merged.note = existing.note;
  }
  const row = normalizeCheckin(merged, now, existing?.id);
  return store.put(row);
}

/**
 * @param {ReturnType<typeof createMemoryCollectionStore>} store
 * @param {Parameters<typeof normalizeZeroDay>[0]} input
 * @param {number} [now]
 */
export async function upsertZeroDay(store, input, now = Date.now()) {
  const all = await store.list();
  const substance = input.substance === 'verre' ? 'verre' : 'cigarette';
  const existing = all.find(
    (r) => r.substance === substance && r.localDate === input.localDate,
  );
  const row = normalizeZeroDay(input, now, existing?.id);
  return store.put(row);
}

/**
 * @param {ReturnType<typeof createMemoryCollectionStore>} store
 * @param {string} id
 */
export async function deleteCheckinTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(CHECKIN_PENDING, id);
}

/**
 * @param {ReturnType<typeof createMemoryCollectionStore>} store
 * @param {string} id
 */
export async function deleteZeroDayTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(ZERO_PENDING, id);
}

export function createMemoryCheckinStore() {
  return createMemoryCollectionStore();
}

export function createMemoryZeroStore() {
  return createMemoryCollectionStore();
}

function createIdbCollectionStore(storeName) {
  return {
    async list() {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },
    async put(row) {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db.transaction(storeName, 'readwrite').objectStore(storeName).put(row);
        req.onsuccess = () => resolve(row);
        req.onerror = () => reject(req.error);
      });
    },
    async remove(id) {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db.transaction(storeName, 'readwrite').objectStore(storeName).delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    },
    async clear() {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db.transaction(storeName, 'readwrite').objectStore(storeName).clear();
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    },
  };
}

export function createIdbCheckinStore() {
  return createIdbCollectionStore(COACH_CHECKIN_STORE);
}

export function createIdbZeroStore() {
  return createIdbCollectionStore(COACH_ZERO_STORE);
}

export async function syncCheckins(opts) {
  return syncCollection(opts);
}

export async function syncZeroDays(opts) {
  return syncCollection(opts);
}

export function takeCheckinPendingDeletes() {
  return readPendingDeletes(CHECKIN_PENDING);
}

export function clearCheckinPendingDeletes() {
  writePendingDeletes(CHECKIN_PENDING, []);
}

export function takeZeroPendingDeletes() {
  return readPendingDeletes(ZERO_PENDING);
}

export function clearZeroPendingDeletes() {
  writePendingDeletes(ZERO_PENDING, []);
}

/**
 * @param {CoachCheckin[]} checkins
 * @param {CoachZeroDay[]} zeroDays
 */
export function daysForExport(checkins, zeroDays) {
  return { checkins, zeroDays };
}

export { createMemoryCollectionStore };
