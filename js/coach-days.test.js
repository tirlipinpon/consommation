import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertLocalDate,
  createMemoryCheckinStore,
  createMemoryZeroStore,
  daysForExport,
  deleteCheckinTracking,
  syncCheckins,
  upsertCheckin,
  upsertZeroDay,
} from './coach-days.js';

test('localDate civile obligatoire', () => {
  assert.equal(assertLocalDate('2026-03-10'), '2026-03-10');
  assert.throws(() => assertLocalDate('10/03/2026'));
});

test('check-in upsert unique par substance+jour', async () => {
  const store = createMemoryCheckinStore();
  const a = await upsertCheckin(
    store,
    { substance: 'cigarette', localDate: '2026-03-10', level: 'difficile', note: 'dur' },
    1000,
  );
  const b = await upsertCheckin(
    store,
    { substance: 'cigarette', localDate: '2026-03-10', level: 'bien' },
    2000,
  );
  assert.equal(a.id, b.id);
  assert.equal(b.level, 'bien');
  assert.equal((await store.list()).length, 1);
});

test('jour zéro est un record explicite', async () => {
  const store = createMemoryZeroStore();
  const row = await upsertZeroDay(
    store,
    { substance: 'cigarette', localDate: '2026-03-09' },
    1000,
  );
  assert.equal(row.localDate, '2026-03-09');
  assert.equal((await store.list()).length, 1);
});

test('export days section', async () => {
  const checkins = createMemoryCheckinStore();
  const zeros = createMemoryZeroStore();
  const c = await upsertCheckin(
    checkins,
    { substance: 'verre', localDate: '2026-03-10', level: 'moyen' },
    1,
  );
  const z = await upsertZeroDay(
    zeros,
    { substance: 'verre', localDate: '2026-03-11' },
    2,
  );
  assert.deepEqual(daysForExport([c], [z]), { checkins: [c], zeroDays: [z] });
});

test('sync check-ins LWW + delete', async () => {
  const store = createMemoryCheckinStore();
  const row = await upsertCheckin(
    store,
    { substance: 'cigarette', localDate: '2026-03-10', level: 'moyen' },
    1000,
  );
  /** @type {any[]} */
  const cloud = [];
  const remote = {
    async upsert(r) {
      const i = cloud.findIndex((x) => x.id === r.id);
      if (i >= 0) cloud[i] = r;
      else cloud.push(r);
    },
    async remove(id) {
      const i = cloud.findIndex((x) => x.id === id);
      if (i >= 0) cloud.splice(i, 1);
    },
    async list() {
      return cloud.map((x) => ({ ...x }));
    },
  };

  await syncCheckins({ store, remote, userId: 'u1' });
  assert.equal(cloud.length, 1);

  cloud[0] = { ...cloud[0], level: 'tres_bien', updatedAt: 5000 };
  await syncCheckins({ store, remote, userId: 'u1' });
  const local = (await store.list())[0];
  assert.equal(local.level, 'tres_bien');

  await deleteCheckinTracking(store, row.id);
  // pending not read here — pass deletedIds explicitly
  await syncCheckins({ store, remote, userId: 'u1', deletedIds: [row.id] });
  assert.equal(cloud.length, 0);
});
