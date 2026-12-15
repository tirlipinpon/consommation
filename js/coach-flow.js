/**
 * Envie / Proposition IA / Plan — entités distinctes, IDs catalogue seulement.
 */
import {
  createMemoryCollectionStore,
  queuePendingDelete,
  readPendingDeletes,
  syncCollection,
  writePendingDeletes,
} from './coach-collection.js';
import {
  COACH_ENVIE_STORE,
  COACH_PLAN_STORE,
  COACH_PROP_STORE,
  openConsommationDb,
} from './db.js';

/** @typedef {'ouverte'|'abandonnee'|'validee'} EnvieStatus */

/**
 * @typedef {object} CoachEnvie
 * @property {string} id
 * @property {EnvieStatus} status
 * @property {string} [texteValide]
 * @property {'chez_toi'|'dehors'|'passe'} [lieuDecision]
 * @property {number} openedAt
 * @property {number} updatedAt
 */

/**
 * @typedef {'edge'|'catalogue'|'quota_replay'} PropositionSource
 *
 * @typedef {object} CoachProposition
 * @property {string} id
 * @property {string} envieId
 * @property {string[]} catalogueIds
 * @property {string[]} persoIds
 * @property {PropositionSource} [source]
 * @property {string} [localDate]
 * @property {string} [substance]
 * @property {Array<{ actionId: string, essaiLocalDate?: string|null, envieLocalDate?: string|null, envieHour?: number|null, retour?: string|null }>} [justifications]
 * @property {'ok'|'empty'|'opt_in_off'|'skipped'} [similarStatus]
 * @property {number} updatedAt
 */

/**
 * @typedef {object} CoachPlan
 * @property {string} id
 * @property {string} [envieId]
 * @property {string} [propositionId]
 * @property {string} actionId
 * @property {string} libelle
 * @property {number} [rappelAt]
 * @property {number} dureeJours
 * @property {number} updatedAt
 */

const P_ENVIE = 'coach-envie-pending-deletes';
const P_PROP = 'coach-prop-pending-deletes';
const P_PLAN = 'coach-plan-pending-deletes';

export function newCoachId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `coach-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createMemoryEnvieStore() {
  return createMemoryCollectionStore();
}
export function createMemoryPropStore() {
  return createMemoryCollectionStore();
}
export function createMemoryPlanStore() {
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

export function createIdbEnvieStore() {
  return idbStore(COACH_ENVIE_STORE);
}
export function createIdbPropStore() {
  return idbStore(COACH_PROP_STORE);
}
export function createIdbPlanStore() {
  return idbStore(COACH_PLAN_STORE);
}

/** @param {ReturnType<typeof createMemoryEnvieStore>} store */
export async function openEnvie(store, now = Date.now()) {
  /** @type {CoachEnvie} */
  const row = {
    id: newCoachId(),
    status: 'ouverte',
    openedAt: now,
    updatedAt: now,
  };
  return store.put(row);
}

/**
 * @param {ReturnType<typeof createMemoryEnvieStore>} store
 * @param {string} id
 */
export async function abandonEnvie(store, id, now = Date.now()) {
  const all = await store.list();
  const cur = all.find((r) => r.id === id);
  if (!cur) return null;
  /** @type {CoachEnvie} */
  const row = { ...cur, status: 'abandonnee', updatedAt: now };
  delete row.texteValide;
  return store.put(row);
}

/**
 * Abandonne toute Envie encore `ouverte` (une seule ouverte à la fois).
 * @param {ReturnType<typeof createMemoryEnvieStore>} store
 */
export async function abandonOpenEnvies(store, now = Date.now()) {
  const all = await store.list();
  /** @type {CoachEnvie[]} */
  const out = [];
  for (const cur of all) {
    if (cur.status !== 'ouverte') continue;
    out.push(await abandonEnvie(store, cur.id, now));
  }
  return out;
}

/**
 * @param {ReturnType<typeof createMemoryEnvieStore>} store
 * @param {string} id
 * @param {string} texte
 */
export async function validateEnvie(store, id, texte, now = Date.now()) {
  const trimmed = String(texte ?? '').trim();
  if (!trimmed) return null;
  const all = await store.list();
  const cur = all.find((r) => r.id === id);
  if (!cur) return null;
  return store.put({
    ...cur,
    status: 'validee',
    texteValide: trimmed,
    updatedAt: now,
  });
}

/**
 * Retient la Question de lieu sur cette Envie (ADR 0027).
 * @param {ReturnType<typeof createMemoryEnvieStore>} store
 * @param {string} id
 * @param {'chez_toi'|'dehors'|'passe'} lieu
 */
export async function setEnvieLieu(store, id, lieu, now = Date.now()) {
  const all = await store.list();
  const cur = all.find((r) => r.id === id);
  if (!cur) return null;
  if (lieu !== 'chez_toi' && lieu !== 'dehors' && lieu !== 'passe') return cur;
  return store.put({
    ...cur,
    lieuDecision: lieu,
    updatedAt: now,
  });
}

/**
 * @param {ReturnType<typeof createMemoryPropStore>} store
 * @param {{
 *   envieId: string,
 *   catalogueIds?: string[],
 *   persoIds?: string[],
 *   source?: PropositionSource,
 *   localDate?: string,
 *   substance?: string,
 *   justifications?: CoachProposition['justifications'],
 *   similarStatus?: CoachProposition['similarStatus'],
 * }} input
 */
export async function saveProposition(store, input, now = Date.now()) {
  /** @type {CoachProposition} */
  const row = {
    id: newCoachId(),
    envieId: input.envieId,
    catalogueIds: [...(input.catalogueIds || [])].map(String),
    persoIds: [...(input.persoIds || [])].map(String),
    updatedAt: now,
  };
  if (input.source) row.source = input.source;
  if (input.localDate) row.localDate = String(input.localDate);
  if (input.substance) row.substance = String(input.substance);
  if (Array.isArray(input.justifications) && input.justifications.length) {
    row.justifications = input.justifications.map((j) => {
      const hour = Number(j.envieHour);
      return {
        actionId: String(j.actionId),
        essaiLocalDate: j.essaiLocalDate || null,
        envieLocalDate: j.envieLocalDate || null,
        retour: j.retour || null,
        ...(Number.isInteger(hour) && hour >= 0 && hour <= 23
          ? { envieHour: hour }
          : {}),
      };
    });
  }
  if (input.similarStatus) row.similarStatus = input.similarStatus;
  return store.put(row);
}

/**
 * @param {ReturnType<typeof createMemoryPlanStore>} store
 * @param {{ envieId?: string, propositionId?: string, actionId: string, libelle: string, rappelAt?: number, dureeJours?: number }} input
 */
export async function acceptPlan(store, input, now = Date.now()) {
  const actionId = String(input.actionId ?? '').trim();
  const libelle = String(input.libelle ?? '').trim();
  if (!actionId || !libelle) return null;
  /** @type {CoachPlan} */
  const row = {
    id: newCoachId(),
    actionId,
    libelle,
    dureeJours: Number.isFinite(input.dureeJours) ? Number(input.dureeJours) : 3,
    updatedAt: now,
  };
  if (input.envieId) row.envieId = input.envieId;
  if (input.propositionId) row.propositionId = input.propositionId;
  if (typeof input.rappelAt === 'number') row.rappelAt = input.rappelAt;
  return store.put(row);
}

/**
 * Plan actif = engagement le plus récemment mis à jour (ADR 0007).
 * @param {CoachPlan[]} plans
 * @returns {CoachPlan|null}
 */
export function getActivePlan(plans) {
  if (!Array.isArray(plans) || !plans.length) return null;
  return [...plans].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
}

export const syncEnvies = syncCollection;
export const syncPropositions = syncCollection;
export const syncPlans = syncCollection;

export function flowForExport(envies, propositions, plans) {
  return { envies, propositions, plans };
}

export function takeEnviePending() {
  return readPendingDeletes(P_ENVIE);
}
export function clearEnviePending() {
  writePendingDeletes(P_ENVIE, []);
}
export function takePropPending() {
  return readPendingDeletes(P_PROP);
}
export function clearPropPending() {
  writePendingDeletes(P_PROP, []);
}
export function takePlanPending() {
  return readPendingDeletes(P_PLAN);
}
export function clearPlanPending() {
  writePendingDeletes(P_PLAN, []);
}

/** Retire l’envie seulement. L’essai et le retour restent (ADR 0017). */
export async function deleteEnvieTracking(store, id) {
  await store.remove(id);
  queuePendingDelete(P_ENVIE, id);
}
