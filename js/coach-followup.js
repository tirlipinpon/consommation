/**
 * Retours d'essai, rappels récurrents et Rappel fin d'essai ponctuel.
 * ADR 0010 / 0011 / 0012.
 */
import {
  createMemoryCollectionStore,
  queuePendingDelete,
  readPendingDeletes,
  syncCollection,
  writePendingDeletes,
} from './coach-collection.js';
import {
  COACH_ESSAI_FIN_STORE,
  COACH_ESSAI_STORE,
  COACH_RAPPEL_STORE,
  COACH_RETOUR_STORE,
  openConsommationDb,
} from './db.js';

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
 * @property {string} [essaiId]
 * @property {string} [propositionId]
 * @property {string} [substance]
 * @property {string} [localDate]
 * @property {number} updatedAt
 */

/**
 * @typedef {object} CoachEssai
 * @property {string} id
 * @property {string} envieId
 * @property {string} actionId
 * @property {string} [propositionId]
 * @property {string} [substance]
 * @property {string} [localDate]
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

/** @typedef {'active'|'cancelled'|'consumed'} EssaiFinStatus */

/**
 * @typedef {object} CoachEssaiFinRappel
 * @property {string} id
 * @property {string} actionId
 * @property {string} [envieId]
 * @property {string} [essaiId]
 * @property {number} endsAt
 * @property {EssaiFinStatus} status
 * @property {boolean} [pushRequested]
 * @property {number} [pushSentAt]
 * @property {number} updatedAt
 */

const P_RETOUR = 'coach-retour-pending-deletes';
const P_RAPPEL = 'coach-rappel-pending-deletes';
const P_ESSAI_FIN = 'coach-essai-fin-pending-deletes';
const P_ESSAI = 'coach-essai-pending-deletes';
const ESSAI_FIN_STATUS = new Set(['active', 'cancelled', 'consumed']);

export function newCoachId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `coach-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createMemoryRetourStore() {
  return createMemoryCollectionStore();
}
export function createMemoryEssaiStore() {
  return createMemoryCollectionStore();
}
export function createMemoryRappelStore() {
  return createMemoryCollectionStore();
}
export function createMemoryEssaiFinStore() {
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
export function createIdbEssaiStore() {
  return idbStore(COACH_ESSAI_STORE);
}
export function createIdbRappelStore() {
  return idbStore(COACH_RAPPEL_STORE);
}
export function createIdbEssaiFinStore() {
  return idbStore(COACH_ESSAI_FIN_STORE);
}

/**
 * @param {ReturnType<typeof createMemoryRetourStore>} store
 * @param {{
 *   texte?: string,
 *   verdict?: string,
 *   actionId?: string,
 *   planId?: string,
 *   envieId?: string,
 *   essaiId?: string,
 *   propositionId?: string,
 *   substance?: string,
 *   localDate?: string,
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
  if (input.essaiId) row.essaiId = String(input.essaiId);
  if (input.propositionId) row.propositionId = String(input.propositionId);
  if (input.substance) row.substance = String(input.substance);
  if (input.localDate) row.localDate = String(input.localDate);
  return store.put(row);
}

/**
 * Essai enregistré au choix de l’action. Le résultat n’est pas stocké.
 * @param {ReturnType<typeof createMemoryEssaiStore>} store
 * @param {{
 *   envieId: string,
 *   actionId: string,
 *   propositionId?: string,
 *   substance?: string,
 *   localDate?: string,
 *   id?: string,
 * }} input
 */
export async function startEssai(store, input, now = Date.now()) {
  const envieId = input.envieId != null ? String(input.envieId) : '';
  const actionId = input.actionId != null ? String(input.actionId) : '';
  if (!envieId) throw new Error('envieId requis');
  if (!actionId) throw new Error('actionId requis');
  /** @type {CoachEssai} */
  const row = {
    id: input.id || newCoachId(),
    envieId,
    actionId,
    updatedAt: now,
  };
  if (input.propositionId) row.propositionId = String(input.propositionId);
  if (input.substance) row.substance = String(input.substance);
  if (input.localDate) row.localDate = String(input.localDate);
  return store.put(row);
}

/**
 * @param {string} essaiId
 * @param {Array<{ essaiId?: string, verdict?: string, updatedAt?: number }>} retours
 * @returns {'inconnu'|RetourVerdict}
 */
export function resultatEssai(essaiId, retours) {
  const id = String(essaiId || '');
  const hits = (retours || []).filter(
    (r) => r && r.essaiId === id && VERDICT_SET.has(String(r.verdict || '')),
  );
  if (!hits.length) return 'inconnu';
  hits.sort((a, b) => Number(a.updatedAt || 0) - Number(b.updatedAt || 0));
  return /** @type {RetourVerdict} */ (hits[hits.length - 1].verdict);
}

/**
 * Un seul retour par essai : le second dépôt met à jour la même ligne.
 * @param {ReturnType<typeof createMemoryRetourStore>} retourStore
 * @param {CoachEssai} essai
 * @param {{ verdict: string }} input
 */
export async function deposerRetourEssai(retourStore, essai, input, now = Date.now()) {
  if (!essai?.id) throw new Error('essai requis');
  const existing = (await retourStore.list()).find((r) => r.essaiId === essai.id);
  return upsertRetour(
    retourStore,
    {
      ...(existing?.id ? { id: existing.id } : {}),
      verdict: input.verdict,
      actionId: essai.actionId,
      envieId: essai.envieId,
      essaiId: essai.id,
      ...(essai.propositionId ? { propositionId: essai.propositionId } : {}),
      ...(essai.substance ? { substance: essai.substance } : {}),
      ...(essai.localDate ? { localDate: essai.localDate } : {}),
    },
    now,
  );
}

/**
 * Reprise : l’id connu d’abord, sinon le dernier essai de la même envie et de la même action.
 * @param {CoachEssai[]} essais
 * @param {{ essaiId?: string, envieId?: string, actionId?: string }} query
 * @returns {CoachEssai | null}
 */
export function retrouverEssai(essais, query) {
  const rows = essais || [];
  if (query?.essaiId) {
    const hit = rows.find((e) => e.id === query.essaiId);
    if (hit) return hit;
  }
  const envieId = query?.envieId ? String(query.envieId) : '';
  const actionId = query?.actionId ? String(query.actionId) : '';
  if (!envieId || !actionId) return null;
  const matches = rows.filter((e) => e.envieId === envieId && e.actionId === actionId);
  if (!matches.length) return null;
  matches.sort((a, b) => Number(a.updatedAt || 0) - Number(b.updatedAt || 0));
  return matches[matches.length - 1];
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

/**
 * @param {ReturnType<typeof createMemoryEssaiFinStore>} store
 * @param {{
 *   actionId: string,
 *   endsAt: number,
 *   envieId?: string,
 *   essaiId?: string,
 *   pushRequested?: boolean,
 *   id?: string,
 * }} input
 */
export async function createFinEssaiRappel(store, input, now = Date.now()) {
  const actionId = String(input.actionId || '');
  if (!actionId) throw new Error('actionId invalide');
  const endsAt = Number(input.endsAt);
  if (!Number.isFinite(endsAt)) throw new Error('endsAt invalide');
  /** @type {CoachEssaiFinRappel} */
  const row = {
    id: input.id || newCoachId(),
    actionId,
    endsAt,
    status: 'active',
    updatedAt: now,
  };
  if (input.envieId) row.envieId = String(input.envieId);
  if (input.essaiId) row.essaiId = String(input.essaiId);
  if (input.pushRequested) row.pushRequested = true;
  return store.put(row);
}

/**
 * @param {Array<CoachEssaiFinRappel|object>} rows
 * @param {number} now
 * @returns {CoachEssaiFinRappel[]}
 */
export function listDueFinEssai(rows, now = Date.now()) {
  const t = Number(now);
  return (rows || []).filter((r) => {
    if (!r || r.status !== 'active') return false;
    return Number(r.endsAt) <= t;
  });
}

/**
 * @param {ReturnType<typeof createMemoryEssaiFinStore>} store
 * @param {string} id
 * @param {EssaiFinStatus} status
 */
async function setFinEssaiStatus(store, id, status, now = Date.now()) {
  if (!ESSAI_FIN_STATUS.has(status)) throw new Error('status invalide');
  const rows = await store.list();
  const cur = rows.find((r) => r.id === id);
  if (!cur) throw new Error('rappel fin essai introuvable');
  /** @type {CoachEssaiFinRappel} */
  const next = {
    ...cur,
    status,
    updatedAt: now,
  };
  return store.put(next);
}

export function cancelFinEssaiRappel(store, id, now = Date.now()) {
  return setFinEssaiStatus(store, id, 'cancelled', now);
}

export function consumeFinEssaiRappel(store, id, now = Date.now()) {
  return setFinEssaiStatus(store, id, 'consumed', now);
}

/**
 * Annule tous les Rappels fin d'essai actifs (ex. Fermer pendant Minuteur).
 * @param {ReturnType<typeof createMemoryEssaiFinStore>} store
 */
export async function cancelActiveFinEssaiRappels(store, now = Date.now()) {
  const rows = await store.list();
  /** @type {CoachEssaiFinRappel[]} */
  const out = [];
  for (const r of rows) {
    if (r.status === 'active') {
      out.push(await cancelFinEssaiRappel(store, r.id, now));
    }
  }
  return out;
}

export const syncEssais = syncCollection;
export const syncRetours = syncCollection;
export const syncRappels = syncCollection;
export const syncEssaiFinRappels = syncCollection;

export function followupForExport(retours, rappels, essaiFin = [], essais = []) {
  return { retours, rappels, essaiFinRappels: essaiFin, essais };
}

export function takeEssaiPending() {
  return readPendingDeletes(P_ESSAI);
}
export function clearEssaiPending() {
  writePendingDeletes(P_ESSAI, []);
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
export function takeEssaiFinPending() {
  return readPendingDeletes(P_ESSAI_FIN);
}
export function clearEssaiFinPending() {
  writePendingDeletes(P_ESSAI_FIN, []);
}

export async function deleteEssaiTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(P_ESSAI, id);
}
export async function deleteRetourTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(P_RETOUR, id);
}
export async function deleteRappelTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(P_RAPPEL, id);
}
export async function deleteEssaiFinTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(P_ESSAI_FIN, id);
}
