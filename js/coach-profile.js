/**
 * Profil coach — seam data (CRUD + LWW + sync + export).
 *
 * <p><b>Métier :</b> une seule substance coachée, réglages d'accompagnement.
 * <p><b>Business :</b> singleton local-first ; sync seulement avec un Compte.
 * <p><b>Technique :</b> logique pure + store injecté (mémoire ou IndexedDB).
 */

import {
  COACH_PROFILE_STORE,
  getActiveParcoursId,
  listCoachStoreRaw,
  openConsommationDb,
  stampParcoursFields,
  syncableRows,
  visibleCoachRows,
} from './db.js';

/** @typedef {'cigarette'|'verre'} CoachSubstance */
/** @typedef {'reduction'|'arret'} CoachMode */

const PENDING_DELETES_KEY = 'coach-profile-pending-deletes';

/**
 * @typedef {object} CoachPendingSettings
 * @property {CoachSubstance} substance
 * @property {CoachMode} mode
 * @property {number} consoHabituelleJour
 * @property {number} prixUnitaire
 * @property {string} pourquoi
 * @property {number} [debutAbstinence]
 */

/**
 * @typedef {object} CoachProfile
 * @property {string} id
 * @property {CoachSubstance} substance
 * @property {CoachMode} mode
 * @property {number} consoHabituelleJour
 * @property {number} prixUnitaire
 * @property {string} pourquoi
 * @property {string} timezone
 * @property {number} [debutAbstinence]
 * @property {CoachPendingSettings} [pending]
 * @property {number} [pendingSince]
 * @property {string} [pendingScheduledFor]
 * @property {number} [objectifPlafondSemaine]
 * @property {number} [pendingObjectifPlafond]
 * @property {number} [pendingObjectifSince]
 * @property {string} [pendingObjectifScheduledFor]
 * @property {number} updatedAt
 */

/**
 * @typedef {object} ProfileStore
 * @property {() => Promise<CoachProfile|null>} get
 * @property {(row: CoachProfile) => Promise<CoachProfile>} put
 * @property {() => Promise<void>} clear
 */

/**
 * @typedef {object} ProfileRemote
 * @property {(row: CoachProfile) => Promise<void>} upsert
 * @property {(id: string) => Promise<void>} remove
 * @property {() => Promise<CoachProfile[]>} list
 */

/** @returns {string} */
export function newProfileId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `coach-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** @returns {ProfileStore} */
export function createMemoryProfileStore() {
  /** @type {CoachProfile|null} */
  let row = null;
  return {
    async get() {
      return row;
    },
    async put(next) {
      row = next;
      return next;
    },
    async clear() {
      row = null;
    },
  };
}

/**
 * IndexedDB adapter — one visible profile (real XOR active parcours).
 * Never clears the other bucket.
 */
export function createIdbProfileStore() {
  return {
    async get() {
      const rows = /** @type {(CoachProfile & { origin?: string, parcoursId?: string })[]} */ (
        await listCoachStoreRaw(COACH_PROFILE_STORE)
      );
      return visibleCoachRows(rows)[0] || null;
    },
    async put(next) {
      const stamped = /** @type {CoachProfile & { origin?: string, parcoursId?: string }} */ (
        stampParcoursFields(next)
      );
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(COACH_PROFILE_STORE, 'readwrite');
        const os = tx.objectStore(COACH_PROFILE_STORE);
        const req = os.getAll();
        req.onsuccess = () => {
          const all = /** @type {(CoachProfile & { origin?: string, parcoursId?: string })[]} */ (
            req.result || []
          );
          const pid = getActiveParcoursId();
          for (const row of all) {
            const isParcours = row.origin === 'parcours';
            if (pid) {
              if (isParcours && row.parcoursId === pid) os.delete(row.id);
            } else if (!isParcours) {
              os.delete(row.id);
            }
          }
          os.put(stamped);
        };
        tx.oncomplete = () => resolve(stamped);
        tx.onerror = () => reject(tx.error);
      });
    },
    async clear() {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(COACH_PROFILE_STORE, 'readwrite');
        const os = tx.objectStore(COACH_PROFILE_STORE);
        const req = os.getAll();
        req.onsuccess = () => {
          const visible = visibleCoachRows(
            /** @type {(CoachProfile & { origin?: string, parcoursId?: string })[]} */ (
              req.result || []
            ),
          );
          for (const row of visible) os.delete(row.id);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };
}

/** Sync adapter: real profile only, never parcours. */
export function createIdbProfileStoreForSync() {
  return {
    async get() {
      const rows = /** @type {(CoachProfile & { origin?: string })[]} */ (
        await listCoachStoreRaw(COACH_PROFILE_STORE)
      );
      return /** @type {CoachProfile|null} */ (syncableRows(rows)[0] || null);
    },
    async put(next) {
      const clean = { ...next };
      delete /** @type {{ origin?: string }} */ (clean).origin;
      delete /** @type {{ parcoursId?: string }} */ (clean).parcoursId;
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(COACH_PROFILE_STORE, 'readwrite');
        const os = tx.objectStore(COACH_PROFILE_STORE);
        const req = os.getAll();
        req.onsuccess = () => {
          const all = /** @type {(CoachProfile & { origin?: string })[]} */ (
            req.result || []
          );
          for (const row of all) {
            if (row.origin !== 'parcours') os.delete(row.id);
          }
          os.put(clean);
        };
        tx.oncomplete = () => resolve(clean);
        tx.onerror = () => reject(tx.error);
      });
    },
    async clear() {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(COACH_PROFILE_STORE, 'readwrite');
        const os = tx.objectStore(COACH_PROFILE_STORE);
        const req = os.getAll();
        req.onsuccess = () => {
          const all = /** @type {(CoachProfile & { origin?: string })[]} */ (
            req.result || []
          );
          for (const row of all) {
            if (row.origin !== 'parcours') os.delete(row.id);
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };
}

function storageAvailable() {
  try {
    return typeof localStorage !== 'undefined' && localStorage != null;
  } catch {
    return false;
  }
}

/** @returns {string[]} */
export function readPendingProfileDeletes() {
  if (!storageAvailable()) return [];
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_DELETES_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** @param {string[]} ids */
export function writePendingProfileDeletes(ids) {
  if (!storageAvailable()) return;
  localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(ids));
}

/** @param {string} id */
export function queueProfileDelete(id) {
  const ids = readPendingProfileDeletes();
  if (!ids.includes(id)) ids.push(id);
  writePendingProfileDeletes(ids);
}

export function clearPendingProfileDeletes() {
  writePendingProfileDeletes([]);
}

/**
 * @param {Partial<CoachProfile> & {
 *   substance: CoachSubstance,
 *   mode: CoachMode,
 *   consoHabituelleJour: number,
 *   prixUnitaire: number,
 *   pourquoi: string,
 *   timezone: string,
 * }} input
 * @param {number} now
 * @param {string} [existingId]
 * @param {CoachProfile|null} [current]
 */
function normalizeInput(input, now, existingId, current = null) {
  const substance = input.substance === 'verre' ? 'verre' : 'cigarette';
  const mode = input.mode === 'arret' ? 'arret' : 'reduction';
  /** @type {CoachProfile} */
  const row = {
    id: existingId || input.id || newProfileId(),
    substance,
    mode,
    consoHabituelleJour: Number(input.consoHabituelleJour),
    prixUnitaire: Number(input.prixUnitaire),
    pourquoi: String(input.pourquoi || ''),
    timezone: String(input.timezone || 'UTC'),
    updatedAt: now,
  };
  if (typeof input.debutAbstinence === 'number' && Number.isFinite(input.debutAbstinence)) {
    row.debutAbstinence = input.debutAbstinence;
  }
  const pendingSource =
    input.pending !== undefined ? input.pending : current?.pending;
  if (pendingSource && typeof pendingSource === 'object') {
    row.pending = /** @type {CoachPendingSettings} */ ({ ...pendingSource });
  }
  const pendingSince =
    input.pendingSince !== undefined ? input.pendingSince : current?.pendingSince;
  if (typeof pendingSince === 'number' && Number.isFinite(pendingSince)) {
    row.pendingSince = pendingSince;
  }
  const pendingScheduledFor =
    input.pendingScheduledFor !== undefined
      ? input.pendingScheduledFor
      : current?.pendingScheduledFor;
  if (typeof pendingScheduledFor === 'string' && pendingScheduledFor) {
    row.pendingScheduledFor = pendingScheduledFor;
  }

  const objectifPlafond =
    input.objectifPlafondSemaine !== undefined
      ? input.objectifPlafondSemaine
      : current?.objectifPlafondSemaine;
  if (typeof objectifPlafond === 'number' && Number.isFinite(objectifPlafond)) {
    row.objectifPlafondSemaine = objectifPlafond;
  }
  const pendingObjectifPlafond =
    input.pendingObjectifPlafond !== undefined
      ? input.pendingObjectifPlafond
      : current?.pendingObjectifPlafond;
  if (
    typeof pendingObjectifPlafond === 'number' &&
    Number.isFinite(pendingObjectifPlafond)
  ) {
    row.pendingObjectifPlafond = pendingObjectifPlafond;
  }
  const pendingObjectifSince =
    input.pendingObjectifSince !== undefined
      ? input.pendingObjectifSince
      : current?.pendingObjectifSince;
  if (typeof pendingObjectifSince === 'number' && Number.isFinite(pendingObjectifSince)) {
    row.pendingObjectifSince = pendingObjectifSince;
  }
  const pendingObjectifScheduledFor =
    input.pendingObjectifScheduledFor !== undefined
      ? input.pendingObjectifScheduledFor
      : current?.pendingObjectifScheduledFor;
  if (
    typeof pendingObjectifScheduledFor === 'string' &&
    pendingObjectifScheduledFor
  ) {
    row.pendingObjectifScheduledFor = pendingObjectifScheduledFor;
  }
  return row;
}

/**
 * @param {ProfileStore} store
 * @param {Parameters<typeof normalizeInput>[0]} input
 * @param {number} [now]
 */
export async function upsertProfile(store, input, now = Date.now()) {
  const current = await store.get();
  const row = normalizeInput(input, now, current?.id, current);
  return store.put(row);
}

/** @param {ProfileStore} store */
export async function getProfile(store) {
  return store.get();
}

/** @param {ProfileStore} store */
export async function deleteProfile(store) {
  await store.clear();
}

/**
 * Delete local profile and remember the id for cloud sync.
 * @param {ProfileStore} store
 */
export async function deleteProfileTracking(store) {
  const current = await store.get();
  await store.clear();
  if (current?.id) queueProfileDelete(current.id);
}

/**
 * @param {CoachProfile|null|undefined} a
 * @param {CoachProfile|null|undefined} b
 * @returns {CoachProfile|null}
 */
export function pickLwwProfile(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return b.updatedAt >= a.updatedAt ? b : a;
}

/**
 * @param {CoachProfile|null} profile
 */
export function profileForExport(profile) {
  return { profile: profile || null };
}

/**
 * @param {{
 *   store: ProfileStore,
 *   remote: ProfileRemote,
 *   userId: string|null|undefined,
 *   deletedIds?: string[],
 * }} opts
 */
export async function syncProfile({ store, remote, userId, deletedIds = [] }) {
  if (!userId) {
    return { pushed: false, pulled: false, deleted: false };
  }

  let deleted = false;
  for (const id of deletedIds) {
    await remote.remove(id);
    deleted = true;
  }

  const local = await store.get();
  const remotes = await remote.list();
  const remoteRow = remotes[0] || null;

  let pushed = false;
  let pulled = false;

  if (local && remoteRow) {
    if (local.updatedAt > remoteRow.updatedAt) {
      await remote.upsert({ ...local });
      pushed = true;
    } else if (remoteRow.updatedAt > local.updatedAt) {
      await store.put({ ...remoteRow });
      pulled = true;
    } else {
      await remote.upsert({ ...local });
      pushed = true;
    }
  } else if (local && !remoteRow) {
    await remote.upsert({ ...local });
    pushed = true;
  } else if (!local && remoteRow) {
    await store.put({ ...remoteRow });
    pulled = true;
  }

  return { pushed, pulled, deleted };
}
