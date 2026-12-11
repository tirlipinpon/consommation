/**
 * Collection Coach multi-lignes (UUID, LWW par id, sync, deletes pending).
 */

/**
 * @template { { id: string, updatedAt: number } } T
 * @returns {{
 *   list: () => Promise<T[]>,
 *   put: (row: T) => Promise<T>,
 *   remove: (id: string) => Promise<void>,
 *   clear: () => Promise<void>,
 * }}
 */
export function createMemoryCollectionStore() {
  /** @type {Map<string, any>} */
  const map = new Map();
  return {
    async list() {
      return [...map.values()];
    },
    async put(row) {
      map.set(row.id, row);
      return row;
    },
    async remove(id) {
      map.delete(id);
    },
    async clear() {
      map.clear();
    },
  };
}

/**
 * @template {{ id: string, updatedAt: number }} T
 * @param {T|null|undefined} a
 * @param {T|null|undefined} b
 */
export function pickLwwRow(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return b.updatedAt >= a.updatedAt ? b : a;
}

/**
 * @template {{ id: string, updatedAt: number }} T
 * @param {{
 *   store: {
 *     list: () => Promise<T[]>,
 *     put: (row: T) => Promise<T>,
 *     remove: (id: string) => Promise<void>,
 *   },
 *   remote: {
 *     upsert: (row: T) => Promise<void>,
 *     remove: (id: string) => Promise<void>,
 *     list: () => Promise<T[]>,
 *   },
 *   userId: string|null|undefined,
 *   deletedIds?: string[],
 * }} opts
 */
export async function syncCollection({ store, remote, userId, deletedIds = [] }) {
  if (!userId) {
    return { pushed: 0, pulled: 0, deleted: 0 };
  }

  let deleted = 0;
  for (const id of deletedIds) {
    await remote.remove(id);
    deleted += 1;
  }

  const localRows = await store.list();
  const remoteRows = await remote.list();
  /** @type {Map<string, T>} */
  const remoteById = new Map(remoteRows.map((r) => [r.id, r]));
  /** @type {Map<string, T>} */
  const localById = new Map(localRows.map((r) => [r.id, r]));

  let pushed = 0;
  let pulled = 0;

  const ids = new Set([...localById.keys(), ...remoteById.keys()]);
  for (const id of ids) {
    if (deletedIds.includes(id)) {
      if (localById.has(id)) await store.remove(id);
      continue;
    }
    const local = localById.get(id) || null;
    const rem = remoteById.get(id) || null;
    const winner = pickLwwRow(local, rem);
    if (!winner) continue;

    if (local && (!rem || local.updatedAt > rem.updatedAt)) {
      await remote.upsert({ ...local });
      pushed += 1;
    } else if (rem && (!local || rem.updatedAt > local.updatedAt)) {
      await store.put({ ...rem });
      pulled += 1;
    } else if (local && rem && local.updatedAt === rem.updatedAt) {
      await remote.upsert({ ...local });
      pushed += 1;
    }
  }

  return { pushed, pulled, deleted };
}

/**
 * @param {string} key
 * @returns {string[]}
 */
export function readPendingDeletes(key) {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * @param {string} key
 * @param {string[]} ids
 */
export function writePendingDeletes(key, ids) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    /* ignore */
  }
}

/**
 * @param {string} key
 * @param {string} id
 */
export function queuePendingDelete(key, id) {
  const ids = readPendingDeletes(key);
  if (!ids.includes(id)) ids.push(id);
  writePendingDeletes(key, ids);
}
