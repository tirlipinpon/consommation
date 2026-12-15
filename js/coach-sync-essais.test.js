/**
 * CONSO-86 — sync Essai + lien retour / fin d’essai.
 * Seam : syncEssais (collection) + mappers remote purs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

const memoryStorage = new Map();
globalThis.localStorage = {
  getItem(key) {
    return memoryStorage.has(key) ? memoryStorage.get(key) : null;
  },
  setItem(key, value) {
    memoryStorage.set(key, String(value));
  },
  removeItem(key) {
    memoryStorage.delete(key);
  },
  clear() {
    memoryStorage.clear();
  },
};
import {
  createMemoryEssaiStore,
  deleteEssaiTracking,
  startEssai,
  syncEssais,
  takeEssaiPending,
  clearEssaiPending,
} from './coach-followup.js';
import {
  mapEssaiFromDb,
  mapEssaiToDb,
  mapEssaiFinFromDb,
  mapEssaiFinToDb,
  mapRetourFromDb,
  mapRetourToDb,
} from './coach-flow-remote-map.js';

function createMemoryRemote() {
  /** @type {Map<string, any>} */
  const map = new Map();
  return {
    async list() {
      return [...map.values()];
    },
    async upsert(row) {
      map.set(row.id, { ...row });
    },
    async remove(id) {
      map.delete(id);
    },
  };
}

test('sans userId, syncEssais ne pousse rien', async () => {
  const store = createMemoryEssaiStore();
  const remote = createMemoryRemote();
  await startEssai(
    store,
    { envieId: 'e1', actionId: 'eau', substance: 'cigarette', localDate: '2026-12-15' },
    10,
  );
  const result = await syncEssais({ store, remote, userId: null });
  assert.deepEqual(result, { pushed: 0, pulled: 0, deleted: 0 });
  assert.equal((await remote.list()).length, 0);
});

test('syncEssais pousse un essai local vers le remote', async () => {
  const store = createMemoryEssaiStore();
  const remote = createMemoryRemote();
  const essai = await startEssai(
    store,
    {
      envieId: 'envie-1',
      actionId: 'eau',
      propositionId: 'prop-1',
      substance: 'cigarette',
      localDate: '2026-12-15',
    },
    10,
  );
  const result = await syncEssais({ store, remote, userId: 'user-1' });
  assert.equal(result.pushed, 1);
  const rows = await remote.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, essai.id);
  assert.equal(rows[0].envieId, 'envie-1');
  assert.equal(rows[0].actionId, 'eau');
  assert.equal(rows[0].propositionId, 'prop-1');
  assert.equal(rows[0].substance, 'cigarette');
  assert.equal(rows[0].localDate, '2026-12-15');
});

test('syncEssais tire un essai remote plus récent', async () => {
  const store = createMemoryEssaiStore();
  const remote = createMemoryRemote();
  await remote.upsert({
    id: 'essai-remote',
    envieId: 'envie-2',
    actionId: 'respirer',
    substance: 'verre',
    localDate: '2026-12-14',
    updatedAt: 50,
  });
  const result = await syncEssais({ store, remote, userId: 'user-1' });
  assert.equal(result.pulled, 1);
  const local = await store.list();
  assert.equal(local.length, 1);
  assert.equal(local[0].id, 'essai-remote');
  assert.equal(local[0].actionId, 'respirer');
});

test('syncEssais LWW garde la ligne au updatedAt le plus récent', async () => {
  const store = createMemoryEssaiStore();
  const remote = createMemoryRemote();
  await store.put({
    id: 'same',
    envieId: 'e',
    actionId: 'local-win',
    updatedAt: 100,
  });
  await remote.upsert({
    id: 'same',
    envieId: 'e',
    actionId: 'remote-old',
    updatedAt: 40,
  });
  await syncEssais({ store, remote, userId: 'user-1' });
  assert.equal((await remote.list())[0].actionId, 'local-win');
});

test('deleteEssaiTracking puis syncEssais retire des deux côtés', async () => {
  memoryStorage.clear();
  const store = createMemoryEssaiStore();
  const remote = createMemoryRemote();
  const essai = await startEssai(
    store,
    { envieId: 'e1', actionId: 'eau', localDate: '2026-12-15' },
    10,
  );
  await syncEssais({ store, remote, userId: 'user-1' });
  await deleteEssaiTracking(store, essai.id);
  const pending = takeEssaiPending();
  assert.ok(pending.includes(essai.id));
  const result = await syncEssais({
    store,
    remote,
    userId: 'user-1',
    deletedIds: pending,
  });
  assert.equal(result.deleted, 1);
  assert.equal((await store.list()).length, 0);
  assert.equal((await remote.list()).length, 0);
  clearEssaiPending();
  assert.deepEqual(takeEssaiPending(), []);
});

test('mapEssai roundtrip conserve le lien', () => {
  const local = {
    id: 'essai-1',
    envieId: 'envie-1',
    actionId: 'eau',
    propositionId: 'prop-1',
    substance: 'cigarette',
    localDate: '2026-12-15',
    updatedAt: 42,
  };
  const db = mapEssaiToDb(local, 'user-1');
  assert.equal(db.user_id, 'user-1');
  assert.equal(db.envie_id, 'envie-1');
  assert.equal(db.action_id, 'eau');
  assert.equal(db.proposition_id, 'prop-1');
  assert.equal(db.substance, 'cigarette');
  assert.equal(db.local_date, '2026-12-15');
  assert.deepEqual(mapEssaiFromDb(db), local);
});

test('mapRetour porte essaiId et les snapshots', () => {
  const local = {
    id: 'r1',
    texte: 'Ça m’a aidé',
    verdict: 'aide',
    actionId: 'eau',
    envieId: 'envie-1',
    essaiId: 'essai-1',
    propositionId: 'prop-1',
    substance: 'cigarette',
    localDate: '2026-12-15',
    updatedAt: 20,
  };
  const db = mapRetourToDb(local, 'user-1');
  assert.equal(db.essai_id, 'essai-1');
  assert.equal(db.proposition_id, 'prop-1');
  assert.equal(db.substance, 'cigarette');
  assert.equal(db.local_date, '2026-12-15');
  const back = mapRetourFromDb(db);
  assert.equal(back.essaiId, 'essai-1');
  assert.equal(back.propositionId, 'prop-1');
  assert.equal(back.substance, 'cigarette');
  assert.equal(back.localDate, '2026-12-15');
});

test('mapRetour sans essai_id ne reconstitue pas de lien', () => {
  const back = mapRetourFromDb({
    id: 'r-old',
    texte: 'ok',
    verdict: 'aide',
    action_id: 'eau',
    envie_id: 'envie-1',
    essai_id: null,
    updated_at: 5,
  });
  assert.equal(back.essaiId, undefined);
  assert.equal(back.actionId, 'eau');
});

test('mapEssaiFin porte essaiId', () => {
  const local = {
    id: 'fin-1',
    actionId: 'eau',
    envieId: 'envie-1',
    essaiId: 'essai-1',
    endsAt: 1000,
    status: 'active',
    updatedAt: 30,
  };
  const db = mapEssaiFinToDb(local, 'user-1');
  assert.equal(db.essai_id, 'essai-1');
  const back = mapEssaiFinFromDb(db);
  assert.equal(back.essaiId, 'essai-1');
});
