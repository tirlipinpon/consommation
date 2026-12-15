/**
 * Quota IA + clé d'idempotence (logique pure + stores injectés).
 */

/**
 * @typedef {{ userId: string, substance: string, localDate: string }} QuotaKey
 * @typedef {{ userId: string, key: string }} IdemKey
 */

export function createMemoryAiStores() {
  /** @type {Map<string, number>} */
  const quota = new Map();
  /** @type {Map<string, { ids: string[] }>} */
  const idem = new Map();

  return {
    quota: {
      /** @param {QuotaKey} k */
      async count(k) {
        return quota.get(quotaKey(k)) || 0;
      },
      /** @param {QuotaKey} k */
      async hasSuccess(k) {
        return (quota.get(quotaKey(k)) || 0) > 0;
      },
      /** @param {QuotaKey} k */
      async markSuccess(k) {
        const key = quotaKey(k);
        quota.set(key, (quota.get(key) || 0) + 1);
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
  const feature = k.featureKey || 'envie_propose';
  const scope = k.scopeKey || k.substance;
  const window = k.windowKey || k.localDate;
  return `${k.userId}|${feature}|${scope}|${window}`;
}

/** @param {IdemKey} k */
function idemKey(k) {
  return `${k.userId}|${k.key}`;
}

/**
 * @param {{ hasSuccess?: (k: QuotaKey) => Promise<boolean>, count?: (k: QuotaKey) => Promise<number> }} store
 * @param {QuotaKey} key
 * @param {number} [max]
 */
export async function hasQuotaRemaining(store, key, max = 1) {
  const cap = Number.isFinite(Number(max)) ? Number(max) : 1;
  if (typeof store.count === 'function') {
    return (await store.count(key)) < cap;
  }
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
 *   featureKey?: string,
 *   policy?: { max?: number, window?: string, scope?: string },
 *   max?: number,
 *   recordJournal?: (entry: { status: string, featureKey: string }) => Promise<void>|void,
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
  featureKey,
  policy,
  max,
  recordJournal,
}) {
  const resolved = resolveQuotaPolicy({ featureKey, policy, max });
  const windowKey =
    resolved.window === 'civil_week' ? civilWeekKey(localDate) : localDate;
  const scopeKey = resolved.scope === 'account' ? 'account' : substance;
  const q = {
    userId,
    substance,
    localDate,
    featureKey: resolved.featureKey,
    scopeKey,
    windowKey,
  };

  const idemKeyParts = { userId, key: idempotencyKey };
  const cached = await getIdempotentResponse(stores.idem, idemKeyParts);
  if (cached) {
    return { status: 200, body: cached, source: 'idempotent' };
  }

  if (!(await hasQuotaRemaining(stores.quota, q, resolved.max))) {
    if (recordJournal) {
      await recordJournal({
        status: 'quota_exhausted',
        featureKey: resolved.featureKey,
      });
    }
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
  if (recordJournal) {
    await recordJournal({ status: 'success', featureKey: resolved.featureKey });
  }
  return { status: 200, body, source: 'generated' };
}

/** Plafonds par défaut. Le coût du journal n’entre pas ici. */
export const DEFAULT_QUOTA_POLICIES = {
  envie_propose: { max: 1, window: 'local_day', scope: 'substance' },
  bilan_hebdo: { max: 1, window: 'civil_week', scope: 'substance' },
  chat_libre: { max: 0, window: 'local_day', scope: 'account' },
};

/**
 * @param {{ featureKey?: string, policy?: { max?: number, window?: string, scope?: string }, max?: number }} opts
 */
export function resolveQuotaPolicy(opts) {
  const featureKey = opts.featureKey || 'envie_propose';
  const base = DEFAULT_QUOTA_POLICIES[featureKey] || {
    max: 1,
    window: 'local_day',
    scope: 'substance',
  };
  const policy = opts.policy || {};
  const max = policy.max ?? opts.max ?? base.max;
  return {
    featureKey,
    max: Number.isFinite(Number(max)) ? Number(max) : base.max,
    window: policy.window || base.window,
    scope: policy.scope || base.scope,
  };
}

/** @param {string} localDate YYYY-MM-DD */
export function addLocalDays(localDate, days) {
  const [y, m, d] = localDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

/** Lundi de la semaine civile qui contient ce jour local. */
export function mondayOfLocalDate(localDate) {
  const [y, m, d] = localDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  return addLocalDays(localDate, 1 - day);
}

/** Clé `YYYY-Www` de la semaine civile (lundi–dimanche) du jour local. */
export function civilWeekKey(localDate) {
  const thursday = addLocalDays(mondayOfLocalDate(localDate), 3);
  const [y, m, d] = thursday.split('-').map(Number);
  const thursdayDate = new Date(Date.UTC(y, m - 1, d));
  const yearStart = new Date(Date.UTC(thursdayDate.getUTCFullYear(), 0, 1));
  const week = Math.ceil(
    (thursdayDate.getTime() - yearStart.getTime()) / 86400000 / 7 + 1 / 7,
  );
  return `${thursdayDate.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * @param {Date} date
 * @param {string} timeZone
 */
function tzParts(date, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = Object.fromEntries(
    dtf.formatToParts(date).map((p) => [p.type, p.value]),
  );
  let hour = Number(parts.hour);
  let day = Number(parts.day);
  let month = Number(parts.month);
  let year = Number(parts.year);
  if (hour === 24) hour = 0;
  return {
    year,
    month,
    day,
    hour,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/** Instant UTC où commence ce jour local dans le fuseau. */
export function startOfLocalDayUtc(localDate, timeZone) {
  const [y, m, d] = localDate.split('-').map(Number);
  let utc = Date.UTC(y, m - 1, d, 0, 0, 0);
  const offsetAt = (ms) => {
    const parts = tzParts(new Date(ms), timeZone);
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    return asUtc - ms;
  };
  const offset = offsetAt(utc);
  utc -= offset;
  const offset2 = offsetAt(utc);
  if (offset2 !== offset) utc -= offset2 - offset;
  return new Date(utc);
}

/**
 * Trois lignes admin : le plafond (règle) reste distinct du total des réussites.
 * @param {{
 *   policies: { featureKey: string, max: number, window: string }[],
 *   calls: { featureKey: string, status: string, kind?: string, createdAt: string, estimatedCostUsd?: number|null }[],
 *   adminLocalDate: string,
 *   timeZone: string,
 * }} input
 */
export function summarizeQuotaLines(input) {
  const weekStart = mondayOfLocalDate(input.adminLocalDate);
  return input.policies.map((policy) => {
    const start =
      policy.window === 'civil_week'
        ? startOfLocalDayUtc(weekStart, input.timeZone)
        : startOfLocalDayUtc(input.adminLocalDate, input.timeZone);
    const end =
      policy.window === 'civil_week'
        ? startOfLocalDayUtc(addLocalDays(weekStart, 7), input.timeZone)
        : startOfLocalDayUtc(addLocalDays(input.adminLocalDate, 1), input.timeZone);
    const matched = (input.calls || []).filter((call) => {
      if (call.featureKey !== policy.featureKey) return false;
      if (call.kind === 'embedding') return false;
      if (call.status !== 'success') return false;
      const t = new Date(call.createdAt).getTime();
      return t >= start.getTime() && t < end.getTime();
    });
    const cost = matched.reduce(
      (sum, call) => sum + (Number(call.estimatedCostUsd) || 0),
      0,
    );
    return {
      featureKey: policy.featureKey,
      max: policy.max,
      successes: matched.length,
      costUsd: Math.round(cost * 1e8) / 1e8,
    };
  });
}

export const QUOTA_LINE_COPY = {
  envie_propose: {
    label: 'Envies',
    scope: 'par substance',
    window: 'Aujourd’hui · ton jour',
  },
  bilan_hebdo: {
    label: 'Bilan',
    scope: 'par substance',
    window: 'Cette semaine · lun–dim',
  },
  chat_libre: {
    label: 'Chat',
    scope: 'tout le compte',
    window: 'Aujourd’hui · ton jour',
  },
};

/** @param {number} n */
export function formatEstimatedUsd(n) {
  return `${(Number(n) || 0).toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} $`;
}

/**
 * @param {{ featureKey: string, max: number, successes: number, costUsd: number }} line
 */
export function presentQuotaLine(line) {
  const copy = QUOTA_LINE_COPY[line.featureKey] || {
    label: line.featureKey,
    scope: '',
    window: '',
  };
  return {
    featureKey: line.featureKey,
    label: copy.scope ? `${copy.label} · ${copy.scope}` : copy.label,
    window: copy.window,
    successes: line.successes,
    max: line.max,
    costLabel: formatEstimatedUsd(line.costUsd),
  };
}
