import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertLocalDate,
  checkinLevelLabel,
  clearZeroDayForLocalDate,
  confirmZeroDay,
  createMemoryCheckinStore,
  createMemoryZeroStore,
  daysForExport,
  deleteCheckinTracking,
  getCheckinForDay,
  getZeroForDay,
  reconcileZeroDaysWithEvents,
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
  assert.equal(b.note, 'dur');
  assert.equal((await store.list()).length, 1);
});

test('check-in note vide efface ; getCheckinForDay trouve le jour', async () => {
  const store = createMemoryCheckinStore();
  await upsertCheckin(
    store,
    {
      substance: 'cigarette',
      localDate: '2026-03-10',
      level: 'bien',
      note: 'ok',
    },
    1000,
  );
  const cleared = await upsertCheckin(
    store,
    {
      substance: 'cigarette',
      localDate: '2026-03-10',
      level: 'bien',
      note: '',
    },
    2000,
  );
  assert.equal(cleared.note, undefined);
  const found = await getCheckinForDay(store, 'cigarette', '2026-03-10');
  assert.equal(found?.level, 'bien');
  assert.equal(await getCheckinForDay(store, 'verre', '2026-03-10'), null);
});

test('checkinLevelLabel : libellés FR', () => {
  assert.equal(checkinLevelLabel('difficile'), 'Difficile');
  assert.equal(checkinLevelLabel('tres_bien'), 'Très bien');
  assert.equal(checkinLevelLabel(null), '—');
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

test('getZeroForDay retrouve le Jour zéro substance+date', async () => {
  const store = createMemoryZeroStore();
  await upsertZeroDay(
    store,
    { substance: 'cigarette', localDate: '2026-03-09' },
    1000,
  );
  const hit = await getZeroForDay(store, 'cigarette', '2026-03-09');
  assert.equal(hit?.localDate, '2026-03-09');
  assert.equal(await getZeroForDay(store, 'verre', '2026-03-09'), null);
});

test('clearZeroDayForLocalDate retire et file le delete sync', async () => {
  const store = createMemoryZeroStore();
  const row = await upsertZeroDay(
    store,
    { substance: 'cigarette', localDate: '2026-03-09' },
    1000,
  );
  const cleared = await clearZeroDayForLocalDate(store, 'cigarette', '2026-03-09');
  assert.equal(cleared?.id, row.id);
  assert.equal((await store.list()).length, 0);
  assert.equal(await clearZeroDayForLocalDate(store, 'cigarette', '2026-03-09'), null);
});

test('confirmZeroDay refuse si conso du jour > 0', async () => {
  const store = createMemoryZeroStore();
  const events = [{ type: 'cigarette', ts: Date.parse('2026-03-09T12:00:00Z') }];
  const refused = await confirmZeroDay(
    store,
    { substance: 'cigarette', localDate: '2026-03-09' },
    events,
    'UTC',
    1000,
  );
  assert.equal(refused, null);
  assert.equal((await store.list()).length, 0);
  const ok = await confirmZeroDay(
    store,
    { substance: 'cigarette', localDate: '2026-03-09' },
    [],
    'UTC',
    1000,
  );
  assert.equal(ok?.localDate, '2026-03-09');
});

test('reconcileZeroDaysWithEvents retire les zéros incompatibles', async () => {
  const store = createMemoryZeroStore();
  await upsertZeroDay(store, { substance: 'cigarette', localDate: '2026-03-09' }, 1);
  await upsertZeroDay(store, { substance: 'cigarette', localDate: '2026-03-10' }, 2);
  const events = [{ type: 'cigarette', ts: Date.parse('2026-03-09T12:00:00Z') }];
  const n = await reconcileZeroDaysWithEvents(store, events, 'cigarette', 'UTC');
  assert.equal(n, 1);
  const left = await store.list();
  assert.equal(left.length, 1);
  assert.equal(left[0].localDate, '2026-03-10');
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
