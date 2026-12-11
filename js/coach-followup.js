/**
 * Retours d'essai et rappels — data only (pas de push / notif).
 * ADR 0010 : verdict structuré → Liste personnelle.
 */
import {
  createMemoryCollectionStore,
  queuePendingDelete,
  readPendingDeletes,
  syncCollection,
  writePendingDeletes,
} from './coach-collection.js';
import { COACH_RAPPEL_STORE, COACH_RETOUR_STORE, openConsommationDb } from './db.js';

/** @typedef {'aide'|'un_peu'|'pas_aujourdhui'} RetourVerdict */

/** @type {Record<RetourVerdict, string>} */
export const VERDICT_LABELS = {
  aide: 'Ça m’a aidé',
  un_peu: 'Un peu',
  pas_aujourdhui: 'Pas aujourd’hui',
};

const VERDICT_SET = new Set(Object.keys(VERDICT_LABELS));

/**
 * @typedef {object} CoachRetour
 * @property {string} id
 * @property {string} texte
 * @property {RetourVerdict} [verdict]
 * @property {string} [actionId]
 * @property {string} [planId]
 * @property {string} [envieId]
 * @property {number} updatedAt
 */

/** @typedef {'checkin'|'habitude'|'anticipation'} RappelKind */

/** @type {RappelKind[]} */
export const RAPPEL_KINDS = ['checkin', 'habitude', 'anticipation'];

const KIND_SET = new Set(RAPPEL_KINDS);

export const MAX_RAPPELS = 3;

/**
 * @typedef {object} CoachRappel
 * @property {string} id
 * @property {RappelKind} kind
 * @property {string} label
 * @property {number} minuteOfDay
 * @property {boolean} enabled
 * @property {string} [lastAckLocalDate]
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
 * @param {{
 *   texte?: string,
 *   verdict?: string,
 *   actionId?: string,
 *   planId?: string,
 *   envieId?: string,
 *   id?: string,
 * }} input
 */
export async function upsertRetour(store, input, now = Date.now()) {
  const verdictRaw = input.verdict != null ? String(input.verdict) : '';
  /** @type {RetourVerdict|undefined} */
  let verdict;
  if (verdictRaw) {
    if (!VERDICT_SET.has(verdictRaw)) {
      throw new Error('verdict invalide');
    }
    verdict = /** @type {RetourVerdict} */ (verdictRaw);
  }
  const actionId = input.actionId != null ? String(input.actionId) : '';
  const texte =
    input.texte != null && String(input.texte)
      ? String(input.texte)
      : verdict
        ? VERDICT_LABELS[verdict]
        : '';
  /** @type {CoachRetour} */
  const row = {
    id: input.id || newCoachId(),
    texte,
    updatedAt: now,
  };
  if (verdict) row.verdict = verdict;
  if (actionId) row.actionId = actionId;
  if (input.planId) row.planId = input.planId;
  if (input.envieId) row.envieId = input.envieId;
  return store.put(row);
}

/**
 * IDs Liste personnelle dérivés des Retours positifs (aide / un_peu).
 * @param {Array<{ verdict?: string, actionId?: string, updatedAt?: number }>} retours
 * @returns {string[]}
 */
export function idsListePersoFromRetours(retours) {
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  const sorted = [...(retours || [])].sort(
    (a, b) => Number(a.updatedAt || 0) - Number(b.updatedAt || 0),
  );
  for (const r of sorted) {
    const v = String(r?.verdict || '');
    if (v !== 'aide' && v !== 'un_peu') continue;
    const id = String(r?.actionId || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * @param {ReturnType<typeof createMemoryRappelStore>} store
 * @param {{
 *   label: string,
 *   minuteOfDay: number,
 *   kind: string,
 *   enabled?: boolean,
 *   id?: string,
 *   lastAckLocalDate?: string,
 * }} input
 */
export async function upsertRappel(store, input, now = Date.now()) {
  const minute = Number(input.minuteOfDay);
  if (!Number.isFinite(minute) || minute < 0 || minute >= 1440) {
    throw new Error('minuteOfDay invalide');
  }
  const kind = String(input.kind || '');
  if (!KIND_SET.has(kind)) {
    throw new Error('kind invalide');
  }
  const id = input.id || newCoachId();
  const existing = await store.list();
  const isUpdate = existing.some((r) => r.id === id);
  if (!isUpdate && existing.length >= MAX_RAPPELS) {
    throw new Error('plafond rappels');
  }
  /** @type {CoachRappel} */
  const row = {
    id,
    kind: /** @type {RappelKind} */ (kind),
    label: String(input.label || ''),
    minuteOfDay: minute,
    enabled: input.enabled !== false,
    updatedAt: now,
  };
  const prev = existing.find((r) => r.id === id);
  const ack =
    input.lastAckLocalDate != null
      ? String(input.lastAckLocalDate)
      : prev?.lastAckLocalDate;
  if (ack) row.lastAckLocalDate = ack;
  return store.put(row);
}

/**
 * @param {Array<CoachRappel|object>} rappels
 * @param {{ minuteOfDay: number, localDate: string }} clock
 * @returns {CoachRappel[]}
 */
export function listDueRappels(rappels, clock) {
  const minute = Number(clock.minuteOfDay);
  const localDate = String(clock.localDate || '');
  return (rappels || []).filter((r) => {
    if (!r || r.enabled === false) return false;
    if (Number(r.minuteOfDay) > minute) return false;
    if (r.lastAckLocalDate && String(r.lastAckLocalDate) === localDate) return false;
    return true;
  });
}

/**
 * @param {ReturnType<typeof createMemoryRappelStore>} store
 * @param {string} id
 * @param {string} localDate
 */
export async function acknowledgeRappel(store, id, localDate, now = Date.now()) {
  const rows = await store.list();
  const cur = rows.find((r) => r.id === id);
  if (!cur) throw new Error('rappel introuvable');
  return upsertRappel(
    store,
    {
      id: cur.id,
      kind: cur.kind || 'checkin',
      label: cur.label,
      minuteOfDay: cur.minuteOfDay,
      enabled: cur.enabled,
      lastAckLocalDate: String(localDate),
    },
    now,
  );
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
