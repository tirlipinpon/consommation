import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryProfileStore,
  deleteProfile,
  getProfile,
  pickLwwProfile,
  profileForExport,
  syncProfile,
  upsertProfile,
} from './coach-profile.js';

const baseInput = {
  substance: 'cigarette',
  mode: 'reduction',
  consoHabituelleJour: 12,
  prixUnitaire: 0.5,
  pourquoi: 'Pour souffler le matin',
  timezone: 'Europe/Paris',
};

test('upsert crée un Profil coach singleton avec UUID stable', async () => {
  const store = createMemoryProfileStore();
  const first = await upsertProfile(store, baseInput, 1_000);
  assert.equal(typeof first.id, 'string');
  assert.ok(first.id.length >= 8);
  assert.equal(first.substance, 'cigarette');
  assert.equal(first.updatedAt, 1_000);

  const second = await upsertProfile(
    store,
    { ...baseInput, consoHabituelleJour: 10, pourquoi: 'Pour mes enfants' },
    2_000,
  );
  assert.equal(second.id, first.id);
  assert.equal(second.consoHabituelleJour, 10);
  assert.equal(second.updatedAt, 2_000);

  const got = await getProfile(store);
  assert.deepEqual(got, second);
});

test('delete retire le profil', async () => {
  const store = createMemoryProfileStore();
  await upsertProfile(store, baseInput, 1_000);
  await deleteProfile(store);
  assert.equal(await getProfile(store), null);
});

test('LWW garde le updatedAt le plus récent', () => {
  const older = { id: 'a', updatedAt: 10, substance: 'cigarette' };
  const newer = { id: 'a', updatedAt: 20, substance: 'verre' };
  assert.equal(pickLwwProfile(older, newer), newer);
  assert.equal(pickLwwProfile(newer, older), newer);
  assert.equal(pickLwwProfile(null, newer), newer);
  assert.equal(pickLwwProfile(older, null), older);
});

test('export expose le profil ou null', async () => {
  const store = createMemoryProfileStore();
  assert.deepEqual(profileForExport(null), { profile: null });
  const row = await upsertProfile(store, baseInput, 1_000);
  assert.deepEqual(profileForExport(row), { profile: row });
});

test('sync sans compte est un no-op', async () => {
  const store = createMemoryProfileStore();
  await upsertProfile(store, baseInput, 1_000);
  const remote = {
    rows: [],
    async upsert() {
      throw new Error('ne doit pas être appelé');
    },
    async remove() {
      throw new Error('ne doit pas être appelé');
    },
    async list() {
      throw new Error('ne doit pas être appelé');
    },
  };
  const result = await syncProfile({ store, remote, userId: null });
  assert.deepEqual(result, { pushed: false, pulled: false, deleted: false });
});

test('sync pousse le local puis tire un remote plus récent', async () => {
  const store = createMemoryProfileStore();
  const local = await upsertProfile(store, baseInput, 1_000);
  /** @type {any[]} */
  const cloud = [];
  const remote = {
    async upsert(row) {
      const i = cloud.findIndex((r) => r.id === row.id);
      if (i >= 0) cloud[i] = row;
      else cloud.push(row);
    },
    async remove(id) {
      const i = cloud.findIndex((r) => r.id === id);
      if (i >= 0) cloud.splice(i, 1);
    },
    async list() {
      return cloud.slice();
    },
  };

  const pushed = await syncProfile({ store, remote, userId: 'user-1' });
  assert.equal(pushed.pushed, true);
  assert.equal(cloud.length, 1);
  assert.equal(cloud[0].id, local.id);

  cloud[0] = {
    ...cloud[0],
    pourquoi: 'Version cloud',
    updatedAt: 5_000,
  };
  const pulled = await syncProfile({ store, remote, userId: 'user-1' });
  assert.equal(pulled.pulled, true);
  const got = await getProfile(store);
  assert.equal(got?.pourquoi, 'Version cloud');
  assert.equal(got?.updatedAt, 5_000);
});

test('sync propage un delete local vers le cloud', async () => {
  const store = createMemoryProfileStore();
  const row = await upsertProfile(store, baseInput, 1_000);
  /** @type {any[]} */
  const cloud = [row];
  const remote = {
    async upsert(r) {
      cloud[0] = r;
    },
    async remove(id) {
      if (cloud[0]?.id === id) cloud.length = 0;
    },
    async list() {
      return cloud.slice();
    },
  };
  await deleteProfile(store);
  const result = await syncProfile({
    store,
    remote,
    userId: 'user-1',
    deletedIds: [row.id],
  });
  assert.equal(result.deleted, true);
  assert.equal(cloud.length, 0);
});
