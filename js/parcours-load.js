/**
 * Charge / retire un jeu de données happy path (origin: parcours).
 * Ne touche jamais aux lignes réelles ni demo.
 */
import {
  COACH_CHECKIN_STORE,
  COACH_ENVIE_STORE,
  COACH_ESSAI_FIN_STORE,
  COACH_ESSAI_STORE,
  COACH_PLAN_STORE,
  COACH_PROFILE_STORE,
  COACH_PROP_STORE,
  COACH_RAPPEL_STORE,
  COACH_RETOUR_STORE,
  COACH_ZERO_STORE,
  TYPE_VERRE,
  addEvents,
  countByOrigin,
  dayKey,
  deleteCoachRowsByParcoursOrigin,
  deleteEventsByOrigin,
  getActiveParcoursId,
  putCoachRowRaw,
  setActiveParcoursId,
} from './db.js';

const CATALOGUE_URL = './data/parcours/catalogue.json';

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   domain: string,
 *   file: string,
 *   verified: boolean,
 *   steps: string[],
 * }} ParcoursEntry
 */

/**
 * @returns {Promise<{ version: number, parcours: ParcoursEntry[] }>}
 */
export async function fetchParcoursCatalogue() {
  const res = await fetch(`${CATALOGUE_URL}?t=${Date.now()}`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`catalogue HTTP ${res.status}`);
  const payload = await res.json();
  if (!Array.isArray(payload?.parcours)) throw new Error('catalogue invalide');
  return payload;
}

/**
 * @param {number} dayOffset
 * @param {number} [hour]
 * @param {number} [minute]
 */
function tsFromDayOffset(dayOffset, hour = 12, minute = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + Number(dayOffset || 0));
  d.setHours(Number(hour) || 0, Number(minute) || 0, 0, 0);
  return d.getTime();
}

/**
 * @param {number} dayOffset
 */
function localDateFromOffset(dayOffset) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + Number(dayOffset || 0));
  return dayKey(d);
}

function newId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `parcours-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Retire toutes les lignes origin:parcours et désactive la session.
 * @returns {Promise<{ events: number, coach: number }>}
 */
export async function unloadParcours() {
  const events = await deleteEventsByOrigin('parcours');
  const coach = await deleteCoachRowsByParcoursOrigin();
  setActiveParcoursId(null);
  return { events, coach };
}

/**
 * @param {ParcoursEntry} entry
 * @param {{ allowUnverified?: boolean }} [opts]
 * @returns {Promise<{ events: number, coach: number }>}
 */
export async function loadParcours(entry, opts = {}) {
  if (!entry?.id || !entry?.file) throw new Error('parcours invalide');
  if (!entry.verified && !opts.allowUnverified) {
    throw new Error('parcours non vérifié');
  }

  await unloadParcours();

  const res = await fetch(`./data/parcours/${entry.file}`);
  if (!res.ok) throw new Error(`données HTTP ${res.status}`);
  const data = await res.json();

  setActiveParcoursId(entry.id);
  const now = Date.now();
  let coach = 0;

  const smokeRows = Array.isArray(data.smokes) ? data.smokes : [];
  const preparedSmokes = smokeRows.map((row) => {
    const ts =
      typeof row.ts === 'number'
        ? row.ts
        : tsFromDayOffset(row.dayOffset, row.hour, row.minute);
    return {
      ts,
      type: row.type === 'verre' ? TYPE_VERRE : 'cigarette',
      origin: /** @type {'parcours'} */ ('parcours'),
      parcoursId: entry.id,
    };
  });
  const events = await addEvents(preparedSmokes);

  /**
   * @param {string} storeName
   * @param {Record<string, unknown>[]} rows
   * @param {(raw: Record<string, unknown>) => Record<string, unknown> & { id: string }} mapRow
   */
  async function putMany(storeName, rows, mapRow) {
    for (const raw of rows) {
      const mapped = mapRow(raw);
      await putCoachRowRaw(storeName, {
        ...mapped,
        origin: 'parcours',
        parcoursId: entry.id,
      });
      coach += 1;
    }
  }

  const profiles = Array.isArray(data.coach_profile)
    ? data.coach_profile
    : data.coach_profile
      ? [data.coach_profile]
      : [];
  await putMany(COACH_PROFILE_STORE, profiles, (raw) => {
    const debut =
      typeof raw.debutAbstinence === 'number'
        ? raw.debutAbstinence
        : typeof raw.debutAbstinenceOffsetHours === 'number'
          ? now + Number(raw.debutAbstinenceOffsetHours) * 3600_000
          : undefined;
    /** @type {Record<string, unknown> & { id: string }} */
    const row = {
      id: typeof raw.id === 'string' ? raw.id : newId(),
      substance: raw.substance === 'verre' ? 'verre' : 'cigarette',
      mode: raw.mode === 'arret' ? 'arret' : 'reduction',
      consoHabituelleJour: Number(raw.consoHabituelleJour) || 0,
      prixUnitaire: Number(raw.prixUnitaire) || 0,
      pourquoi: String(raw.pourquoi || ''),
      timezone: String(raw.timezone || 'Europe/Paris'),
      updatedAt: now,
    };
    if (typeof debut === 'number' && Number.isFinite(debut)) {
      row.debutAbstinence = debut;
    }
    if (
      typeof raw.objectifPlafondSemaine === 'number' &&
      Number.isFinite(raw.objectifPlafondSemaine)
    ) {
      row.objectifPlafondSemaine = raw.objectifPlafondSemaine;
    }
    return row;
  });

  await putMany(
    COACH_CHECKIN_STORE,
    Array.isArray(data.coach_checkins) ? data.coach_checkins : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      substance: raw.substance === 'verre' ? 'verre' : 'cigarette',
      localDate:
        typeof raw.localDate === 'string'
          ? raw.localDate
          : localDateFromOffset(Number(raw.dayOffset) || 0),
      level: String(raw.level || 'moyen'),
      updatedAt: now,
      ...(typeof raw.note === 'string' && raw.note ? { note: raw.note } : {}),
    }),
  );

  await putMany(
    COACH_ZERO_STORE,
    Array.isArray(data.coach_zero_days) ? data.coach_zero_days : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      substance: raw.substance === 'verre' ? 'verre' : 'cigarette',
      localDate:
        typeof raw.localDate === 'string'
          ? raw.localDate
          : localDateFromOffset(Number(raw.dayOffset) || 0),
      updatedAt: now,
    }),
  );

  await putMany(
    COACH_ENVIE_STORE,
    Array.isArray(data.coach_envies) ? data.coach_envies : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      status: String(raw.status || 'ouverte'),
      openedAt: typeof raw.openedAt === 'number' ? raw.openedAt : now,
      updatedAt: now,
      ...(typeof raw.texteValide === 'string'
        ? { texteValide: raw.texteValide }
        : {}),
    }),
  );

  await putMany(
    COACH_PROP_STORE,
    Array.isArray(data.coach_propositions) ? data.coach_propositions : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      envieId: String(raw.envieId || ''),
      catalogueIds: Array.isArray(raw.catalogueIds) ? raw.catalogueIds : [],
      persoIds: Array.isArray(raw.persoIds) ? raw.persoIds : [],
      updatedAt: now,
    }),
  );

  await putMany(
    COACH_PLAN_STORE,
    Array.isArray(data.coach_plans) ? data.coach_plans : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      actionId: String(raw.actionId || ''),
      libelle: String(raw.libelle || ''),
      dureeJours: Number(raw.dureeJours) || 1,
      updatedAt: now,
      ...(typeof raw.envieId === 'string' ? { envieId: raw.envieId } : {}),
    }),
  );

  await putMany(
    COACH_RETOUR_STORE,
    Array.isArray(data.coach_retours) ? data.coach_retours : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      updatedAt: now,
      ...raw,
      id: typeof raw.id === 'string' ? raw.id : newId(),
    }),
  );

  await putMany(
    COACH_ESSAI_STORE,
    Array.isArray(data.coach_essais) ? data.coach_essais : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      updatedAt: now,
      ...raw,
      id: typeof raw.id === 'string' ? raw.id : newId(),
    }),
  );

  await putMany(
    COACH_RAPPEL_STORE,
    Array.isArray(data.coach_rappels) ? data.coach_rappels : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      updatedAt: now,
      ...raw,
      id: typeof raw.id === 'string' ? raw.id : newId(),
    }),
  );

  await putMany(
    COACH_ESSAI_FIN_STORE,
    Array.isArray(data.coach_essai_fin_rappels)
      ? data.coach_essai_fin_rappels
      : [],
    (raw) => ({
      id: typeof raw.id === 'string' ? raw.id : newId(),
      updatedAt: now,
      ...raw,
      id: typeof raw.id === 'string' ? raw.id : newId(),
    }),
  );

  return { events, coach };
}

/** @returns {Promise<{ activeId: string|null, eventCount: number }>} */
export async function parcoursSessionStatus() {
  return {
    activeId: getActiveParcoursId(),
    eventCount: await countByOrigin('parcours'),
  };
}
