/**
 * Quota IA + clé d'idempotence (logique pure + stores injectés).
 */

/**
 * @typedef {{ userId: string, substance: string, localDate: string }} QuotaKey
 * @typedef {{ userId: string, key: string }} IdemKey
 */

export function createMemoryAiStores() {
  /** @type {Set<string>} */
  const quota = new Set();
  /** @type {Map<string, { ids: string[] }>} */
  const idem = new Map();

  return {
    quota: {
      /** @param {QuotaKey} k */
      async hasSuccess(k) {
        return quota.has(quotaKey(k));
      },
      /** @param {QuotaKey} k */
      async markSuccess(k) {
        quota.add(quotaKey(k));
      },
    },
    idem: {
      /**
       * @param {IdemKey} k
       * @returns {Promise<{ ids: string[] }|null>}
       */
      async get(k) {
        return idem.get(idemKey(k)) || null;
      },
      /**
       * @param {IdemKey & { body: { ids: string[] } }} row
       */
      async put(row) {
        idem.set(idemKey(row), { ids: [...row.body.ids] });
      },
    },
  };
}

/** @param {QuotaKey} k */
function quotaKey(k) {
  return `${k.userId}|${k.substance}|${k.localDate}`;
}

/** @param {IdemKey} k */
function idemKey(k) {
  return `${k.userId}|${k.key}`;
}

/**
 * @param {{ hasSuccess: (k: QuotaKey) => Promise<boolean> }} store
 * @param {QuotaKey} key
 */
export async function hasQuotaRemaining(store, key) {
  return !(await store.hasSuccess(key));
}

/**
 * @param {{ markSuccess: (k: QuotaKey) => Promise<void> }} store
 * @param {QuotaKey} key
 */
export async function markQuotaSuccess(store, key) {
  await store.markSuccess(key);
}

/**
 * @param {{ get: (k: IdemKey) => Promise<{ ids: string[] }|null> }} store
 * @param {IdemKey} key
 */
export async function getIdempotentResponse(store, key) {
  return store.get(key);
}

/**
 * @param {{ put: (row: IdemKey & { body: { ids: string[] } }) => Promise<void> }} store
 * @param {IdemKey & { body: { ids: string[] } }} row
 */
export async function putIdempotentResponse(store, row) {
  await store.put(row);
}

/**
 * @param {{
 *   stores: ReturnType<typeof createMemoryAiStores>,
 *   userId: string,
 *   substance: string,
 *   localDate: string,
 *   idempotencyKey: string,
 *   generate: () => Promise<{ ids: string[] }>,
 * }} opts
 */
export async function resolvePropose({
  stores,
  userId,
  substance,
  localDate,
  idempotencyKey,
  generate,
}) {
  const idemKeyParts = { userId, key: idempotencyKey };
  const cached = await getIdempotentResponse(stores.idem, idemKeyParts);
  if (cached) {
    return { status: 200, body: cached, source: 'idempotent' };
  }

  const q = { userId, substance, localDate };
  if (!(await hasQuotaRemaining(stores.quota, q))) {
    return {
      status: 429,
      body: { error: 'quota_exhausted', ids: [] },
      source: 'quota',
    };
  }

  const body = await generate();
  await putIdempotentResponse(stores.idem, {
    userId,
    key: idempotencyKey,
    body,
  });
  await markQuotaSuccess(stores.quota, q);
  return { status: 200, body, source: 'generated' };
}
