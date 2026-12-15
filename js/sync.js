import {
  getAllSmokesForSync,
  addEvent,
  updateEventRemoteId,
} from './db.js';
import { supabase } from './supabase-client.js';
import {
  clearPendingProfileDeletes,
  createIdbProfileStoreForSync,
  getProfile,
  readPendingProfileDeletes,
  syncProfile,
} from './coach-profile.js';
import { createSupabaseProfileRemote } from './coach-profile-remote.js';
import {
  clearCheckinPendingDeletes,
  clearZeroPendingDeletes,
  createIdbCheckinStoreForSync,
  createIdbZeroStoreForSync,
  reconcileZeroDaysWithEvents,
  syncCheckins,
  syncZeroDays,
  takeCheckinPendingDeletes,
  takeZeroPendingDeletes,
} from './coach-days.js';
import { createSupabaseCheckinRemote, createSupabaseZeroRemote } from './coach-days-remote.js';
import { getEffectiveProfile } from './coach-settings.js';
import { requestMemoryIndex } from './admin-memory-optin.js';
import {
  clearEnviePending,
  clearPlanPending,
  clearPropPending,
  createIdbEnvieStoreForSync,
  createIdbPlanStoreForSync,
  createIdbPropStoreForSync,
  syncEnvies,
  syncPlans,
  syncPropositions,
  takeEnviePending,
  takePlanPending,
  takePropPending,
} from './coach-flow.js';
import {
  clearEssaiFinPending,
  clearEssaiPending,
  clearRappelPending,
  clearRetourPending,
  createIdbEssaiFinStoreForSync,
  createIdbEssaiStoreForSync,
  createIdbRappelStoreForSync,
  createIdbRetourStoreForSync,
  syncEssaiFinRappels,
  syncEssais,
  syncRappels,
  syncRetours,
  takeEssaiFinPending,
  takeEssaiPending,
  takeRappelPending,
  takeRetourPending,
} from './coach-followup.js';
import {
  createSupabaseEnvieRemote,
  createSupabaseEssaiFinRemote,
  createSupabaseEssaiRemote,
  createSupabasePlanRemote,
  createSupabasePropRemote,
  createSupabaseRappelRemote,
  createSupabaseRetourRemote,
} from './coach-flow-remote.js';

/**
 * @returns {Promise<string|null>}
 */
async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id || null;
}

/**
 * @template T
 * @param {Promise<T>} promise
 * @param {number} ms
 * @returns {Promise<T>}
 */
function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('sync timeout')), ms);
    promise.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * Push one local event to Supabase (idempotent on user_id + ts + type).
 * @param {{ id: number, ts: number, type: string, remote_id?: string, origin?: string }} event
 */
export async function pushEvent(event) {
  const userId = await currentUserId();
  if (!userId) return;

  if (event.remote_id) return;
  if (event.origin === 'demo' || event.origin === 'parcours') return;

  const { data, error } = await withTimeout(
    supabase
      .from('events')
      .upsert(
        {
          user_id: userId,
          type: event.type,
          ts: event.ts,
        },
        { onConflict: 'user_id,ts,type' },
      )
      .select('id')
      .maybeSingle(),
    8000,
  );

  if (error) throw error;
  if (data?.id) {
    await updateEventRemoteId(event.id, data.id);
  }
}

/** Fire-and-forget push so the UI never waits on the network. */
export function pushEventBackground(event) {
  pushEvent(event).catch((err) => console.error('sync push', err));
}

/** Fire-and-forget remote delete. */
export function deleteRemoteEventBackground(event) {
  deleteRemoteEvent(event).catch((err) => console.error('sync delete', err));
}

/**
 * @param {{ ts: number, type: string, remote_id?: string, origin?: string }} event
 */
export async function deleteRemoteEvent(event) {
  const userId = await currentUserId();
  if (!userId) return;
  if (event.origin === 'demo' || event.origin === 'parcours') return;

  if (event.remote_id) {
    const { error } = await withTimeout(
      supabase.from('events').delete().eq('id', event.remote_id),
      8000,
    );
    if (error) throw error;
    return;
  }

  const { error } = await withTimeout(
    supabase
      .from('events')
      .delete()
      .eq('user_id', userId)
      .eq('ts', event.ts)
      .eq('type', event.type),
    8000,
  );
  if (error) throw error;
}

/**
 * Push local → cloud, then pull cloud → local (missing rows only).
 */
export async function fullSync() {
  const userId = await currentUserId();
  if (!userId) return { pushed: 0, pulled: 0 };

  const local = await getAllSmokesForSync();
  let pushed = 0;
  for (const event of local) {
    try {
      await pushEvent(event);
      pushed += 1;
    } catch (err) {
      console.error('sync push', err);
    }
  }

  const freshLocal = await getAllSmokesForSync();
  const localKeys = new Set(freshLocal.map((e) => `${e.ts}|${e.type}`));

  const { data: remote, error } = await supabase
    .from('events')
    .select('id, ts, type')
    .eq('user_id', userId)
    .order('ts', { ascending: true });
  if (error) throw error;

  let pulled = 0;
  for (const row of remote || []) {
    const key = `${row.ts}|${row.type}`;
    if (localKeys.has(key)) continue;
    const type = row.type === 'verre' ? 'verre' : 'cigarette';
    const created = await addEvent(type, row.ts);
    await updateEventRemoteId(created.id, row.id);
    localKeys.add(key);
    pulled += 1;
  }

  try {
    const profileStore = createIdbProfileStoreForSync();
    const pending = readPendingProfileDeletes();
    const remote = createSupabaseProfileRemote(userId, withTimeout);
    const profileResult = await syncProfile({
      store: profileStore,
      remote,
      userId,
      deletedIds: pending,
    });
    if (profileResult.deleted) clearPendingProfileDeletes();
  } catch (err) {
    console.error('sync coach profile', err);
  }

  try {
    const checkinPending = takeCheckinPendingDeletes();
    const checkinResult = await syncCheckins({
      store: createIdbCheckinStoreForSync(),
      remote: createSupabaseCheckinRemote(userId, withTimeout),
      userId,
      deletedIds: checkinPending,
    });
    if (checkinResult.deleted) clearCheckinPendingDeletes();
  } catch (err) {
    console.error('sync coach checkins', err);
  }

  try {
    const zeroPending = takeZeroPendingDeletes();
    const zeroStore = createIdbZeroStoreForSync();
    const zeroResult = await syncZeroDays({
      store: zeroStore,
      remote: createSupabaseZeroRemote(userId, withTimeout),
      userId,
      deletedIds: zeroPending,
    });
    if (zeroResult.deleted) clearZeroPendingDeletes();
    // ADR 0005 — après pull events + zeros, retirer les Jour zéro incompatibles
    const profile = await getProfile(createIdbProfileStoreForSync());
    if (profile) {
      const eff = getEffectiveProfile(profile) || profile;
      await reconcileZeroDaysWithEvents(
        zeroStore,
        await getAllSmokesForSync(),
        eff.substance,
        eff.timezone || 'UTC',
      );
    }
  } catch (err) {
    console.error('sync coach zero days', err);
  }

  async function syncCoachCollection(label, syncFn, store, remoteFn, takePending, clearPending) {
    try {
      const pending = takePending();
      const result = await syncFn({
        store,
        remote: remoteFn(userId, withTimeout),
        userId,
        deletedIds: pending,
      });
      if (result.deleted) clearPending();
    } catch (err) {
      console.error(`sync coach ${label}`, err);
    }
  }

  await syncCoachCollection(
    'envies',
    syncEnvies,
    createIdbEnvieStoreForSync(),
    createSupabaseEnvieRemote,
    takeEnviePending,
    clearEnviePending,
  );
  // Kick serveur : l’Edge indexe (ou skip si opt-in OFF). Ne bloque pas la sync.
  requestMemoryIndex('reindex_user')
    .then(({ status }) => {
      if (status >= 400) {
        console.warn('memory reindex kick', status);
      }
    })
    .catch((err) => {
      console.warn('memory reindex kick', err);
    });
  await syncCoachCollection(
    'propositions',
    syncPropositions,
    createIdbPropStoreForSync(),
    createSupabasePropRemote,
    takePropPending,
    clearPropPending,
  );
  await syncCoachCollection(
    'plans',
    syncPlans,
    createIdbPlanStoreForSync(),
    createSupabasePlanRemote,
    takePlanPending,
    clearPlanPending,
  );
  await syncCoachCollection(
    'essais',
    syncEssais,
    createIdbEssaiStoreForSync(),
    createSupabaseEssaiRemote,
    takeEssaiPending,
    clearEssaiPending,
  );
  await syncCoachCollection(
    'retours',
    syncRetours,
    createIdbRetourStoreForSync(),
    createSupabaseRetourRemote,
    takeRetourPending,
    clearRetourPending,
  );
  await syncCoachCollection(
    'rappels',
    syncRappels,
    createIdbRappelStoreForSync(),
    createSupabaseRappelRemote,
    takeRappelPending,
    clearRappelPending,
  );
  await syncCoachCollection(
    'essai_fin_rappels',
    syncEssaiFinRappels,
    createIdbEssaiFinStoreForSync(),
    createSupabaseEssaiFinRemote,
    takeEssaiFinPending,
    clearEssaiFinPending,
  );

  return { pushed, pulled };
}
