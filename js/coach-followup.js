/**
 * Retours d'essai et rappels — data only (pas de push / notif).
 */
import {
  createMemoryCollectionStore,
  queuePendingDelete,
  readPendingDeletes,
  syncCollection,
  writePendingDeletes,
} from './coach-collection.js';
import { COACH_RAPPEL_STORE, COACH_RETOUR_STORE, openConsommationDb } from './db.js';

/**
 * @typedef {object} CoachRetour
 * @property {string} id
 * @property {string} texte
 * @property {string} [planId]
 * @property {string} [envieId]
 * @property {number} updatedAt
 */

/**
 * @typedef {object} CoachRappel
 * @property {string} id
 * @property {string} label
 * @property {number} minuteOfDay
 * @property {boolean} enabled
 * @property {number} updatedAt
 */

const P_RETOUR = 'coach-retour-pending-deletes';
const P_RAPPEL = 'coach-rappel-pending-deletes';

export function newCoachId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `coach-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createMemoryRetourStore() {
  return createMemoryCollectionStore();
}
export function createMemoryRappelStore() {
  return createMemoryCollectionStore();
}

function idbStore(name) {
  return {
    async list() {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db.transaction(name, 'readonly').objectStore(name).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },
    async put(row) {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db.transaction(name, 'readwrite').objectStore(name).put(row);
        req.onsuccess = () => resolve(row);
        req.onerror = () => reject(req.error);
      });
    },
    async remove(id) {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db.transaction(name, 'readwrite').objectStore(name).delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    },
  };
}

export function createIdbRetourStore() {
  return idbStore(COACH_RETOUR_STORE);
}
export function createIdbRappelStore() {
  return idbStore(COACH_RAPPEL_STORE);
}

/**
 * @param {ReturnType<typeof createMemoryRetourStore>} store
 * @param {{ texte: string, planId?: string, envieId?: string }} input
 */
export async function upsertRetour(store, input, now = Date.now()) {
  /** @type {CoachRetour} */
  const row = {
    id: input.id || newCoachId(),
    texte: String(input.texte || ''),
    updatedAt: now,
  };
  if (input.planId) row.planId = input.planId;
  if (input.envieId) row.envieId = input.envieId;
  return store.put(row);
}

/**
 * @param {ReturnType<typeof createMemoryRappelStore>} store
 * @param {{ label: string, minuteOfDay: number, enabled?: boolean, id?: string }} input
 */
export async function upsertRappel(store, input, now = Date.now()) {
  const minute = Number(input.minuteOfDay);
  if (!Number.isFinite(minute) || minute < 0 || minute >= 1440) {
    throw new Error('minuteOfDay invalide');
  }
  /** @type {CoachRappel} */
  const row = {
    id: input.id || newCoachId(),
    label: String(input.label || ''),
    minuteOfDay: minute,
    enabled: input.enabled !== false,
    updatedAt: now,
  };
  return store.put(row);
}

export const syncRetours = syncCollection;
export const syncRappels = syncCollection;

export function followupForExport(retours, rappels) {
  return { retours, rappels };
}

export function takeRetourPending() {
  return readPendingDeletes(P_RETOUR);
}
export function clearRetourPending() {
  writePendingDeletes(P_RETOUR, []);
}
export function takeRappelPending() {
  return readPendingDeletes(P_RAPPEL);
}
export function clearRappelPending() {
  writePendingDeletes(P_RAPPEL, []);
}

export async function deleteRetourTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(P_RETOUR, id);
}
export async function deleteRappelTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(P_RAPPEL, id);
}
