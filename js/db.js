const DB_NAME = 'consommation';
const DB_VERSION = 8;
const STORE = 'smokes';
export const COACH_PROFILE_STORE = 'coach_profile';
export const COACH_CHECKIN_STORE = 'coach_checkins';
export const COACH_ZERO_STORE = 'coach_zero_days';
export const COACH_ENVIE_STORE = 'coach_envies';
export const COACH_PROP_STORE = 'coach_propositions';
export const COACH_PLAN_STORE = 'coach_plans';
export const COACH_RETOUR_STORE = 'coach_retours';
export const COACH_ESSAI_STORE = 'coach_essais';
export const COACH_RAPPEL_STORE = 'coach_rappels';
export const COACH_ESSAI_FIN_STORE = 'coach_essai_fin_rappels';

export const COACH_STORE_NAMES = [
  COACH_PROFILE_STORE,
  COACH_CHECKIN_STORE,
  COACH_ZERO_STORE,
  COACH_ENVIE_STORE,
  COACH_PROP_STORE,
  COACH_PLAN_STORE,
  COACH_RETOUR_STORE,
  COACH_ESSAI_STORE,
  COACH_RAPPEL_STORE,
  COACH_ESSAI_FIN_STORE,
];

export const TYPE_CIGARETTE = 'cigarette';
export const TYPE_VERRE = 'verre';

const PARCOURS_SESSION_KEY = 'conso-parcours-active';

/** @typedef {'cigarette'|'verre'} EventType */
/** @typedef {'demo'|'parcours'} EventOrigin */
/**
 * @typedef {{
 *   id: number,
 *   ts: number,
 *   type: EventType,
 *   remote_id?: string,
 *   origin?: EventOrigin,
 *   parcoursId?: string,
 * }} ConsoEvent
 */

/** Demo rows stay in IndexedDB but only show for the allowed session. */
let demoVisible = false;

/** @type {string|null} */
let activeParcoursId = null;

/** @param {boolean} on */
export function setDemoVisible(on) {
  demoVisible = Boolean(on);
}

/** @returns {string|null} */
export function getActiveParcoursId() {
  return activeParcoursId;
}

/**
 * @param {string|null|undefined} id
 */
export function setActiveParcoursId(id) {
  activeParcoursId = id ? String(id) : null;
  try {
    if (activeParcoursId) {
      localStorage.setItem(PARCOURS_SESSION_KEY, activeParcoursId);
    } else {
      localStorage.removeItem(PARCOURS_SESSION_KEY);
    }
  } catch {
    /* ignore quota / private mode */
  }
}

/** Restore parcours session from localStorage (call on app boot). */
export function hydrateParcoursSession() {
  try {
    const raw = localStorage.getItem(PARCOURS_SESSION_KEY);
    activeParcoursId = raw || null;
  } catch {
    activeParcoursId = null;
  }
  return activeParcoursId;
}

/**
 * @param {ConsoEvent[]} rows
 * @returns {ConsoEvent[]}
 */
export function visibleEvents(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (activeParcoursId) {
    return list.filter(
      (row) =>
        row.origin === 'parcours' && row.parcoursId === activeParcoursId,
    );
  }
  if (demoVisible) {
    return list.filter((row) => row.origin !== 'parcours');
  }
  return list.filter(
    (row) => row.origin !== 'demo' && row.origin !== 'parcours',
  );
}

/**
 * Coach rows: hide parcours when idle; when a parcours is loaded, only that id.
 * @template {{ origin?: string, parcoursId?: string }} T
 * @param {T[]} rows
 * @returns {T[]}
 */
export function visibleCoachRows(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (activeParcoursId) {
    return list.filter(
      (row) =>
        row &&
        row.origin === 'parcours' &&
        row.parcoursId === activeParcoursId,
    );
  }
  return list.filter((row) => !(row && row.origin === 'parcours'));
}

/**
 * Tag a coach/event payload with the active parcours, if any.
 * @template {Record<string, unknown>} T
 * @param {T} row
 * @returns {T & { origin?: string, parcoursId?: string }}
 */
export function stampParcoursFields(row) {
  if (!activeParcoursId) return row;
  return {
    ...row,
    origin: 'parcours',
    parcoursId: activeParcoursId,
  };
}

/**
 * Rows safe to sync (never demo / parcours).
 * @param {{ origin?: string }[]} rows
 */
export function syncableRows(rows) {
  return (Array.isArray(rows) ? rows : []).filter(
    (row) => row.origin !== 'demo' && row.origin !== 'parcours',
  );
}

/** @type {Promise<IDBDatabase>|null} */
let dbPromise = null;

/**
 * @param {unknown} row
 * @returns {ConsoEvent}
 */
export function normalizeEvent(row) {
  const r = /** @type {{id:number, ts:number, type?:string, remote_id?:string, origin?:string, parcoursId?:string}} */ (
    row
  );
  const type = r.type === TYPE_VERRE ? TYPE_VERRE : TYPE_CIGARETTE;
  /** @type {ConsoEvent} */
  const out = { id: r.id, ts: r.ts, type };
  if (typeof r.remote_id === 'string' && r.remote_id) out.remote_id = r.remote_id;
  if (r.origin === 'demo') out.origin = 'demo';
  if (r.origin === 'parcours') {
    out.origin = 'parcours';
    if (typeof r.parcoursId === 'string' && r.parcoursId) {
      out.parcoursId = r.parcoursId;
    }
  }
  return out;
}

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const tx = req.transaction;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, {
          keyPath: 'id',
          autoIncrement: true,
        });
        store.createIndex('by_ts', 'ts', { unique: false });
      }
      if (event.oldVersion < 2 && tx) {
        const store = tx.objectStore(STORE);
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const value = cursor.value;
          if (value.type !== TYPE_CIGARETTE && value.type !== TYPE_VERRE) {
            value.type = TYPE_CIGARETTE;
            cursor.update(value);
          }
          cursor.continue();
        };
      }
      // v3: optional remote_id field on rows (no schema change required)
      for (const name of COACH_STORE_NAMES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** Shared DB open for Carnet + Coach stores. */
export function openConsommationDb() {
  return openDb();
}

/**
 * @param {IDBDatabase} db
 * @param {'readonly'|'readwrite'} mode
 */
function store(db, mode) {
  return db.transaction(STORE, mode).objectStore(STORE);
}

/**
 * @param {EventType} type
 * @param {number} [ts]
 * @returns {Promise<ConsoEvent>}
 */
export async function addEvent(type, ts = Date.now()) {
  const eventType = type === TYPE_VERRE ? TYPE_VERRE : TYPE_CIGARETTE;
  /** @type {{ ts: number, type: EventType, origin?: EventOrigin, parcoursId?: string }} */
  const rec = { ts, type: eventType };
  if (activeParcoursId) {
    rec.origin = 'parcours';
    rec.parcoursId = activeParcoursId;
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readwrite').add(rec);
    req.onsuccess = () =>
      resolve(
        normalizeEvent({
          id: req.result,
          ts,
          type: eventType,
          origin: rec.origin,
          parcoursId: rec.parcoursId,
        }),
      );
    req.onerror = () => reject(req.error);
  });
}

/** @returns {Promise<ConsoEvent>} */
export async function addSmoke(ts = Date.now()) {
  return addEvent(TYPE_CIGARETTE, ts);
}

/**
 * Insert many rows in one transaction. Demo / parcours rows are never synced.
 * @param {{ ts: number, type: string, origin?: string, parcoursId?: string }[]} rows
 * @returns {Promise<number>}
 */
export async function addEvents(rows) {
  const prepared = rows.map((row) => {
    const ts = Number(row.ts);
    if (!Number.isFinite(ts)) throw new Error('timestamp invalide');
    /** @type {{ ts: number, type: EventType, origin?: EventOrigin, parcoursId?: string }} */
    const rec = {
      ts,
      type: row.type === TYPE_VERRE ? TYPE_VERRE : TYPE_CIGARETTE,
    };
    if (row.origin === 'demo') rec.origin = 'demo';
    if (row.origin === 'parcours') {
      rec.origin = 'parcours';
      if (typeof row.parcoursId === 'string' && row.parcoursId) {
        rec.parcoursId = row.parcoursId;
      }
    }
    return rec;
  });
  if (!prepared.length) return 0;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const os = tx.objectStore(STORE);
    for (const rec of prepared) os.add(rec);
    tx.oncomplete = () => resolve(prepared.length);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('import annulé'));
  });
}

/**
 * @param {'demo'|'parcours'} origin
 * @returns {Promise<number>}
 */
export async function countByOrigin(origin) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readonly').openCursor();
    let n = 0;
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve(n);
        return;
      }
      if (cursor.value.origin === origin) n += 1;
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

/** @returns {Promise<number>} */
export async function countEvents() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readonly').count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * @param {'demo'|'parcours'} origin
 * @returns {Promise<number>}
 */
export async function deleteEventsByOrigin(origin) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).openCursor();
    let n = 0;
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      if (cursor.value.origin === origin) {
        cursor.delete();
        n += 1;
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve(n);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('retrait annulé'));
  });
}

/**
 * Delete all coach rows tagged origin:parcours (all parcours ids).
 * @returns {Promise<number>}
 */
export async function deleteCoachRowsByParcoursOrigin() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...COACH_STORE_NAMES], 'readwrite');
    let n = 0;
    for (const name of COACH_STORE_NAMES) {
      const req = tx.objectStore(name).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (cursor.value.origin === 'parcours') {
          cursor.delete();
          n += 1;
        }
        cursor.continue();
      };
      req.onerror = () => {
        tx.abort();
        reject(req.error);
      };
    }
    tx.oncomplete = () => resolve(n);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('retrait coach annulé'));
  });
}

/**
 * Put a coach row into a named store (used by parcours loader).
 * @param {string} storeName
 * @param {Record<string, unknown> & { id: string }} row
 */
export async function putCoachRowRaw(storeName, row) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db
      .transaction(storeName, 'readwrite')
      .objectStore(storeName)
      .put(row);
    req.onsuccess = () => resolve(row);
    req.onerror = () => reject(req.error);
  });
}

/**
 * List all rows in a coach store (no UI filter) — sync / admin.
 * @param {string} storeName
 */
export async function listCoachStoreRaw(storeName) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db
      .transaction(storeName, 'readonly')
      .objectStore(storeName)
      .getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Filtered list for UI coach stores.
 * @param {string} storeName
 */
export async function listCoachStoreVisible(storeName) {
  const rows = await listCoachStoreRaw(storeName);
  return visibleCoachRows(rows);
}

/**
 * @param {number} id
 * @returns {Promise<ConsoEvent|null>}
 */
export async function getEventById(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readonly').get(id);
    req.onsuccess = () => resolve(req.result ? normalizeEvent(req.result) : null);
    req.onerror = () => reject(req.error);
  });
}

/**
 * @param {number} id
 * @param {string} remoteId
 */
export async function updateEventRemoteId(id, remoteId) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const os = store(db, 'readwrite');
    const getReq = os.get(id);
    getReq.onsuccess = () => {
      const row = getReq.result;
      if (!row) {
        resolve(false);
        return;
      }
      row.remote_id = remoteId;
      const putReq = os.put(row);
      putReq.onsuccess = () => resolve(true);
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

/** @returns {Promise<boolean>} */
export async function deleteSmoke(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readwrite').delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

/**
 * @param {EventType} type
 * @returns {Promise<ConsoEvent|null>}
 */
export async function getLastOfType(type) {
  const eventType = type === TYPE_VERRE ? TYPE_VERRE : TYPE_CIGARETTE;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const idx = store(db, 'readonly').index('by_ts');
    const req = idx.openCursor(null, 'prev');
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve(null);
        return;
      }
      const row = normalizeEvent(cursor.value);
      if (!visibleEvents([row]).length) {
        cursor.continue();
        return;
      }
      if (row.type === eventType) {
        resolve(row);
        return;
      }
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

/** @returns {Promise<ConsoEvent|null>} */
export async function getLastSmoke() {
  return getLastOfType(TYPE_CIGARETTE);
}

/**
 * Local calendar day bounds [start, end) in ms for a Date.
 * @param {Date} day
 */
export function dayBounds(day) {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return { start: start.getTime(), end: end.getTime() };
}

/**
 * @param {number} startMs
 * @param {number} endMs
 * @returns {Promise<ConsoEvent[]>}
 */
export async function getSmokesBetween(startMs, endMs) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const idx = store(db, 'readonly').index('by_ts');
    const range = IDBKeyRange.bound(startMs, endMs, false, true);
    const req = idx.getAll(range);
    req.onsuccess = () =>
      resolve(visibleEvents(req.result.map(normalizeEvent)));
    req.onerror = () => reject(req.error);
  });
}

/**
 * @param {Date} [day]
 * @param {EventType} [type]
 */
export async function countForDay(day = new Date(), type = TYPE_CIGARETTE) {
  const { start, end } = dayBounds(day);
  const rows = await getSmokesBetween(start, end);
  return rows.filter((r) => r.type === type).length;
}

/**
 * @param {Date} fromDay inclusive
 * @param {Date} toDay inclusive
 * @param {EventType} [type]
 * @returns {Promise<Map<string, number>>} key YYYY-MM-DD
 */
export async function dailyCounts(fromDay, toDay, type = TYPE_CIGARETTE) {
  const { start } = dayBounds(fromDay);
  const { end } = dayBounds(toDay);
  const rows = await getSmokesBetween(start, end);
  /** @type {Map<string, number>} */
  const map = new Map();
  for (const row of rows) {
    if (row.type !== type) continue;
    const key = dayKey(new Date(row.ts));
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

/**
 * @param {Date} fromDay inclusive
 * @param {Date} toDay inclusive
 * @returns {Promise<Map<string, {cigarette:number, verre:number}>>}
 */
export async function dailyCountsBoth(fromDay, toDay) {
  const { start } = dayBounds(fromDay);
  const { end } = dayBounds(toDay);
  const rows = await getSmokesBetween(start, end);
  /** @type {Map<string, {cigarette:number, verre:number}>} */
  const map = new Map();
  for (const row of rows) {
    const key = dayKey(new Date(row.ts));
    const bucket = map.get(key) || { cigarette: 0, verre: 0 };
    if (row.type === TYPE_VERRE) bucket.verre += 1;
    else bucket.cigarette += 1;
    map.set(key, bucket);
  }
  return map;
}

/** @returns {Promise<ConsoEvent[]>} */
export async function getAllSmokes() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readonly').getAll();
    req.onsuccess = () => {
      const rows = visibleEvents(req.result.map(normalizeEvent)).sort(
        (a, b) => a.ts - b.ts,
      );
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

/**
 * Raw events for sync — excludes demo and parcours.
 * @returns {Promise<ConsoEvent[]>}
 */
export async function getAllSmokesForSync() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readonly').getAll();
    req.onsuccess = () => {
      const rows = syncableRows(req.result.map(normalizeEvent)).sort(
        (a, b) => a.ts - b.ts,
      );
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export function dayKey(day = new Date()) {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/**
 * Shared filtered IDB collection adapter for Coach stores.
 * @param {string} storeName
 */
export function createParcoursAwareIdbCollectionStore(storeName) {
  return {
    async list() {
      return listCoachStoreVisible(storeName);
    },
    /**
     * @param {Record<string, unknown> & { id: string }} row
     */
    async put(row) {
      const stamped = stampParcoursFields(row);
      await putCoachRowRaw(storeName, stamped);
      return stamped;
    },
    async remove(id) {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db
          .transaction(storeName, 'readwrite')
          .objectStore(storeName)
          .delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    },
    async clear() {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const os = tx.objectStore(storeName);
        const req = os.getAll();
        req.onsuccess = () => {
          const visible = visibleCoachRows(req.result || []);
          for (const row of visible) os.delete(row.id);
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };
}

/**
 * Sync-safe collection: never sees or writes parcours rows.
 * @param {string} storeName
 */
export function createSyncSafeIdbCollectionStore(storeName) {
  return {
    async list() {
      const rows = await listCoachStoreRaw(storeName);
      return syncableRows(rows);
    },
    /**
     * @param {Record<string, unknown> & { id: string }} row
     */
    async put(row) {
      const clean = { ...row };
      delete clean.origin;
      delete clean.parcoursId;
      await putCoachRowRaw(storeName, clean);
      return clean;
    },
    async remove(id) {
      const db = await openConsommationDb();
      return new Promise((resolve, reject) => {
        const req = db
          .transaction(storeName, 'readwrite')
          .objectStore(storeName)
          .delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    },
  };
}
