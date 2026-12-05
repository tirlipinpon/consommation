const DB_NAME = 'consommation';
const DB_VERSION = 1;
const STORE = 'smokes';

/** @type {Promise<IDBDatabase>|null} */
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, {
          keyPath: 'id',
          autoIncrement: true,
        });
        store.createIndex('by_ts', 'ts', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/**
 * @param {IDBDatabase} db
 * @param {'readonly'|'readwrite'} mode
 */
function store(db, mode) {
  return db.transaction(STORE, mode).objectStore(STORE);
}

/** @returns {Promise<{id:number, ts:number}>} */
export async function addSmoke(ts = Date.now()) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readwrite').add({ ts });
    req.onsuccess = () => resolve({ id: req.result, ts });
    req.onerror = () => reject(req.error);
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

/** @returns {Promise<{id:number, ts:number}|null>} */
export async function getLastSmoke() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const idx = store(db, 'readonly').index('by_ts');
    const req = idx.openCursor(null, 'prev');
    req.onsuccess = () => {
      const cursor = req.result;
      resolve(cursor ? cursor.value : null);
    };
    req.onerror = () => reject(req.error);
  });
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

/** @returns {Promise<{id:number, ts:number}[]>} */
export async function getSmokesBetween(startMs, endMs) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const idx = store(db, 'readonly').index('by_ts');
    const range = IDBKeyRange.bound(startMs, endMs, false, true);
    const req = idx.getAll(range);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function countForDay(day = new Date()) {
  const { start, end } = dayBounds(day);
  const rows = await getSmokesBetween(start, end);
  return rows.length;
}

/**
 * @param {Date} fromDay inclusive
 * @param {Date} toDay inclusive
 * @returns {Promise<Map<string, number>>} key YYYY-MM-DD
 */
export async function dailyCounts(fromDay, toDay) {
  const { start } = dayBounds(fromDay);
  const { end } = dayBounds(toDay);
  const rows = await getSmokesBetween(start, end);
  /** @type {Map<string, number>} */
  const map = new Map();
  for (const row of rows) {
    const d = new Date(row.ts);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

/** @returns {Promise<{id:number, ts:number}[]>} */
export async function getAllSmokes() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = store(db, 'readonly').getAll();
    req.onsuccess = () => {
      const rows = req.result.slice().sort((a, b) => a.ts - b.ts);
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export function dayKey(day = new Date()) {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}
