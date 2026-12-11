import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acknowledgeRappel,
  cancelFinEssaiRappel,
  consumeFinEssaiRappel,
  createFinEssaiRappel,
  createMemoryEssaiFinStore,
  createMemoryRappelStore,
  createMemoryRetourStore,
  followupForExport,
  idsListePersoFromRetours,
  listDueFinEssai,
  listDueRappels,
  RAPPEL_KINDS,
  upsertRappel,
  upsertRetour,
  VERDICT_LABELS,
} from './coach-followup.js';

test('retour et rappel CRUD mémoire', async () => {
  const retours = createMemoryRetourStore();
  const rappels = createMemoryRappelStore();
  const r = await upsertRetour(
    retours,
    { verdict: 'aide', actionId: 'walk_10', planId: 'p1' },
    1,
  );
  const n = await upsertRappel(
    rappels,
    { label: 'Matin', minuteOfDay: 8 * 60, kind: 'checkin' },
    2,
  );
  assert.equal(r.verdict, 'aide');
  assert.equal(r.actionId, 'walk_10');
  assert.equal(r.texte, VERDICT_LABELS.aide);
  assert.equal(n.minuteOfDay, 480);
  assert.equal(n.enabled, true);
  assert.equal(n.kind, 'checkin');
  assert.deepEqual(followupForExport([r], [n]).rappels[0].id, n.id);
});

test('rappel refuse une minute hors journée', async () => {
  const rappels = createMemoryRappelStore();
  await assert.rejects(() =>
    upsertRappel(rappels, { label: 'x', minuteOfDay: 2000, kind: 'habitude' }, 1),
  );
});

test('rappel refuse un kind inconnu', async () => {
  const rappels = createMemoryRappelStore();
  await assert.rejects(() =>
    upsertRappel(rappels, { label: 'x', minuteOfDay: 60, kind: 'autre' }, 1),
  );
  assert.ok(RAPPEL_KINDS.includes('checkin'));
});

test('plafond 3 rappels : 4e création refusée, update OK', async () => {
  const rappels = createMemoryRappelStore();
  const a = await upsertRappel(
    rappels,
    { label: 'a', minuteOfDay: 60, kind: 'checkin' },
    1,
  );
  await upsertRappel(rappels, { label: 'b', minuteOfDay: 120, kind: 'habitude' }, 2);
  await upsertRappel(
    rappels,
    { label: 'c', minuteOfDay: 180, kind: 'anticipation' },
    3,
  );
  await assert.rejects(() =>
    upsertRappel(rappels, { label: 'd', minuteOfDay: 240, kind: 'checkin' }, 4),
  );
  const updated = await upsertRappel(
    rappels,
    { id: a.id, label: 'a2', minuteOfDay: 70, kind: 'checkin' },
    5,
  );
  assert.equal(updated.label, 'a2');
  assert.equal((await rappels.list()).length, 3);
});

test('listDueRappels : enabled + heure passée + non acquitté ce jour', () => {
  const rows = [
    {
      id: '1',
      kind: 'checkin',
      label: 'matin',
      minuteOfDay: 9 * 60,
      enabled: true,
      updatedAt: 1,
    },
    {
      id: '2',
      kind: 'habitude',
      label: 'midi',
      minuteOfDay: 12 * 60,
      enabled: false,
      updatedAt: 1,
    },
    {
      id: '3',
      kind: 'anticipation',
      label: 'soir',
      minuteOfDay: 18 * 60,
      enabled: true,
      updatedAt: 1,
    },
    {
      id: '4',
      kind: 'checkin',
      label: 'déjà',
      minuteOfDay: 8 * 60,
      enabled: true,
      lastAckLocalDate: '2026-12-11',
      updatedAt: 1,
    },
  ];
  const due = listDueRappels(rows, { minuteOfDay: 13 * 60, localDate: '2026-12-11' });
  assert.deepEqual(
    due.map((r) => r.id),
    ['1'],
  );
});

test('acknowledgeRappel pose lastAckLocalDate', async () => {
  const rappels = createMemoryRappelStore();
  const n = await upsertRappel(
    rappels,
    { label: 'Matin', minuteOfDay: 8 * 60, kind: 'checkin' },
    1,
  );
  const ack = await acknowledgeRappel(rappels, n.id, '2026-12-11', 2);
  assert.equal(ack.lastAckLocalDate, '2026-12-11');
  assert.equal(
    listDueRappels([ack], { minuteOfDay: 13 * 60, localDate: '2026-12-11' }).length,
    0,
  );
});

test('idsListePersoFromRetours : aide et un_peu seulement, dédup', () => {
  const ids = idsListePersoFromRetours([
    { verdict: 'aide', actionId: 'walk_10', updatedAt: 1 },
    { verdict: 'pas_aujourdhui', actionId: 'tea', updatedAt: 2 },
    { verdict: 'un_peu', actionId: 'water', updatedAt: 3 },
    { verdict: 'aide', actionId: 'walk_10', updatedAt: 4 },
    { verdict: 'aide', actionId: '', updatedAt: 5 },
  ]);
  assert.deepEqual(ids, ['walk_10', 'water']);
});

test('createFinEssaiRappel : opt-in ponctuel hors des 3 slots', async () => {
  const store = createMemoryEssaiFinStore();
  const row = await createFinEssaiRappel(
    store,
    {
      actionId: 'walk_10',
      envieId: 'envie-1',
      endsAt: 1_000,
      pushRequested: true,
    },
    500,
  );
  assert.equal(row.status, 'active');
  assert.equal(row.actionId, 'walk_10');
  assert.equal(row.pushRequested, true);
  assert.equal((await store.list()).length, 1);
});

test('createFinEssaiRappel refuse endsAt / actionId invalides', async () => {
  const store = createMemoryEssaiFinStore();
  await assert.rejects(
    () => createFinEssaiRappel(store, { actionId: '', endsAt: 1 }, 1),
    /actionId/,
  );
  await assert.rejects(
    () => createFinEssaiRappel(store, { actionId: 'walk_10', endsAt: NaN }, 1),
    /endsAt/,
  );
});

test('listDueFinEssai : active + endsAt passé seulement', () => {
  const due = listDueFinEssai(
    [
      {
        id: 'a',
        actionId: 'walk_10',
        endsAt: 100,
        status: 'active',
        updatedAt: 1,
      },
      {
        id: 'b',
        actionId: 'tea',
        endsAt: 300,
        status: 'active',
        updatedAt: 1,
      },
      {
        id: 'c',
        actionId: 'x',
        endsAt: 50,
        status: 'cancelled',
        updatedAt: 1,
      },
      {
        id: 'd',
        actionId: 'y',
        endsAt: 40,
        status: 'consumed',
        updatedAt: 1,
      },
    ],
    200,
  );
  assert.deepEqual(
    due.map((r) => r.id),
    ['a'],
  );
});

test('cancel / consume retirent des dus', async () => {
  const store = createMemoryEssaiFinStore();
  const row = await createFinEssaiRappel(
    store,
    { actionId: 'walk_10', endsAt: 50 },
    1,
  );
  assert.equal(listDueFinEssai(await store.list(), 100).length, 1);
  await cancelFinEssaiRappel(store, row.id, 2);
  assert.equal(listDueFinEssai(await store.list(), 100).length, 0);

  const row2 = await createFinEssaiRappel(
    store,
    { actionId: 'tea', endsAt: 60 },
    3,
  );
  await consumeFinEssaiRappel(store, row2.id, 4);
  assert.equal(listDueFinEssai(await store.list(), 100).length, 0);
});

test('upsertRetour refuse un verdict inconnu', async () => {
  const retours = createMemoryRetourStore();
  await assert.rejects(() =>
    upsertRetour(retours, { verdict: 'super', actionId: 'walk_10' }, 1),
  );
});
