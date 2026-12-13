import assert from 'node:assert/strict';
import test from 'node:test';
import {
  civilWeekKey,
  createMemoryAiStores,
  getIdempotentResponse,
  hasQuotaRemaining,
  markQuotaSuccess,
  presentQuotaLine,
  putIdempotentResponse,
  resolvePropose,
  startOfLocalDayUtc,
  summarizeQuotaLines,
} from './coach-ai-quota.js';

test('quota: un succès par jour/substance puis refus', async () => {
  const stores = createMemoryAiStores();
  assert.equal(
    await hasQuotaRemaining(stores.quota, {
      userId: 'u1',
      substance: 'cigarette',
      localDate: '2026-03-10',
    }),
    true,
  );
  await markQuotaSuccess(stores.quota, {
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
  });
  assert.equal(
    await hasQuotaRemaining(stores.quota, {
      userId: 'u1',
      substance: 'cigarette',
      localDate: '2026-03-10',
    }),
    false,
  );
  assert.equal(
    await hasQuotaRemaining(stores.quota, {
      userId: 'u1',
      substance: 'verre',
      localDate: '2026-03-10',
    }),
    true,
  );
});

test('idempotence: même clé renvoie le même payload', async () => {
  const stores = createMemoryAiStores();
  await putIdempotentResponse(stores.idem, {
    userId: 'u1',
    key: 'k1',
    body: { ids: ['walk_10'] },
  });
  assert.deepEqual(
    await getIdempotentResponse(stores.idem, { userId: 'u1', key: 'k1' }),
    { ids: ['walk_10'] },
  );
});

test('resolvePropose: rejeu sans generate ; échec ne marque pas le quota', async () => {
  const stores = createMemoryAiStores();
  let calls = 0;
  const generate = async () => {
    calls += 1;
    return { ids: ['water'] };
  };

  const first = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'abc',
    generate,
  });
  assert.deepEqual(first, { status: 200, body: { ids: ['water'] }, source: 'generated' });
  assert.equal(calls, 1);

  const replay = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'abc',
    generate,
  });
  assert.deepEqual(replay, { status: 200, body: { ids: ['water'] }, source: 'idempotent' });
  assert.equal(calls, 1);

  const blocked = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'other',
    generate,
  });
  assert.equal(blocked.status, 429);
  assert.equal(calls, 1);

  const stores2 = createMemoryAiStores();
  let failed = 0;
  const boom = async () => {
    failed += 1;
    throw new Error('provider down');
  };
  await assert.rejects(() =>
    resolvePropose({
      stores: stores2,
      userId: 'u2',
      substance: 'cigarette',
      localDate: '2026-03-10',
      idempotencyKey: 'x',
      generate: boom,
    }),
  );
  assert.equal(failed, 1);
  assert.equal(
    await hasQuotaRemaining(stores2.quota, {
      userId: 'u2',
      substance: 'cigarette',
      localDate: '2026-03-10',
    }),
    true,
  );
});

test('plafond relevé à 2 : une deuxième envie le même jour part encore', async () => {
  const stores = createMemoryAiStores();
  let calls = 0;
  const generate = async () => {
    calls += 1;
    return { ids: [`id-${calls}`] };
  };
  const base = {
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    featureKey: 'envie_propose',
    max: 2,
    generate,
  };
  const first = await resolvePropose({ ...base, idempotencyKey: 'a' });
  const second = await resolvePropose({ ...base, idempotencyKey: 'b' });
  const third = await resolvePropose({ ...base, idempotencyKey: 'c' });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(third.status, 429);
  assert.equal(calls, 2);
});

test('bilan réussi ne consomme pas l’envie ; chat à 0 ne génère pas', async () => {
  const stores = createMemoryAiStores();
  let calls = 0;
  const generate = async () => {
    calls += 1;
    return { ids: ['bilan'] };
  };
  const bilan = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'bilan',
    featureKey: 'bilan_hebdo',
    generate,
  });
  assert.equal(bilan.status, 200);
  const envie = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'envie',
    featureKey: 'envie_propose',
    generate,
  });
  assert.equal(envie.status, 200);
  const chat = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'verre',
    localDate: '2026-03-10',
    idempotencyKey: 'chat',
    featureKey: 'chat_libre',
    generate,
  });
  assert.equal(chat.status, 429);
  assert.equal(calls, 2);
});

test('chat relevé à 1 : cigarette et verre partagent le même seau', async () => {
  const stores = createMemoryAiStores();
  let calls = 0;
  const generate = async () => {
    calls += 1;
    return { ids: ['chat'] };
  };
  const policy = { max: 1, window: 'local_day', scope: 'account' };
  const cig = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'c',
    featureKey: 'chat_libre',
    policy,
    generate,
  });
  const verre = await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'verre',
    localDate: '2026-03-10',
    idempotencyKey: 'v',
    featureKey: 'chat_libre',
    policy,
    generate,
  });
  assert.equal(cig.status, 200);
  assert.equal(verre.status, 429);
  assert.equal(calls, 1);
});

test('refus journalisé à part ; la même clé ne compte pas deux fois', async () => {
  const stores = createMemoryAiStores();
  /** @type {{ status: string, featureKey: string }[]} */
  const journal = [];
  const generate = async () => ({ ids: ['water'] });
  await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'abc',
    recordJournal: (entry) => journal.push(entry),
    generate,
  });
  await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'abc',
    recordJournal: (entry) => journal.push(entry),
    generate,
  });
  await resolvePropose({
    stores,
    userId: 'u1',
    substance: 'cigarette',
    localDate: '2026-03-10',
    idempotencyKey: 'other',
    recordJournal: (entry) => journal.push(entry),
    generate,
  });
  assert.deepEqual(journal, [
    { status: 'success', featureKey: 'envie_propose' },
    { status: 'quota_exhausted', featureKey: 'envie_propose' },
  ]);
});

test('semaine civile : lundi et dimanche ensemble, lundi suivant à part', () => {
  assert.equal(civilWeekKey('2026-03-09'), civilWeekKey('2026-03-15'));
  assert.notEqual(civilWeekKey('2026-03-15'), civilWeekKey('2026-03-16'));
  assert.equal(civilWeekKey('2025-12-29'), civilWeekKey('2026-01-01'));
  assert.notEqual(civilWeekKey('2025-12-28'), civilWeekKey('2026-01-01'));
});

test('jour local Paris : minuit ouvre la fenêtre, pas UTC', () => {
  assert.equal(
    startOfLocalDayUtc('2026-03-10', 'Europe/Paris').toISOString(),
    '2026-03-09T23:00:00.000Z',
  );
  assert.equal(
    startOfLocalDayUtc('2026-07-10', 'Europe/Paris').toISOString(),
    '2026-07-09T22:00:00.000Z',
  );
});

test('résumé admin : total distinct du plafond, embeddings et refus exclus', () => {
  const lines = summarizeQuotaLines({
    adminLocalDate: '2026-03-10',
    timeZone: 'Europe/Paris',
    policies: [
      { featureKey: 'envie_propose', max: 1, window: 'local_day' },
      { featureKey: 'bilan_hebdo', max: 1, window: 'civil_week' },
      { featureKey: 'chat_libre', max: 0, window: 'local_day' },
    ],
    calls: [
      {
        featureKey: 'envie_propose',
        status: 'success',
        kind: 'generation',
        createdAt: '2026-03-10T10:00:00.000Z',
        estimatedCostUsd: 0.18,
      },
      {
        featureKey: 'envie_propose',
        status: 'quota_exhausted',
        kind: 'generation',
        createdAt: '2026-03-10T11:00:00.000Z',
        estimatedCostUsd: 9,
      },
      {
        featureKey: 'envie_propose',
        status: 'success',
        kind: 'embedding',
        createdAt: '2026-03-10T12:00:00.000Z',
        estimatedCostUsd: 5,
      },
      {
        featureKey: 'envie_propose',
        status: 'success',
        kind: 'generation',
        createdAt: '2026-03-09T22:30:00.000Z',
        estimatedCostUsd: 1,
      },
      {
        featureKey: 'bilan_hebdo',
        status: 'success',
        kind: 'generation',
        createdAt: '2026-03-09T08:00:00.000Z',
        estimatedCostUsd: 0.4,
      },
      {
        featureKey: 'bilan_hebdo',
        status: 'success',
        kind: 'generation',
        createdAt: '2026-03-08T22:00:00.000Z',
        estimatedCostUsd: 3,
      },
    ],
  });
  assert.deepEqual(lines, [
    { featureKey: 'envie_propose', max: 1, successes: 1, costUsd: 0.18 },
    { featureKey: 'bilan_hebdo', max: 1, successes: 1, costUsd: 0.4 },
    { featureKey: 'chat_libre', max: 0, successes: 0, costUsd: 0 },
  ]);
  const view = presentQuotaLine(lines[0]);
  assert.equal(view.label, 'Envies · par substance');
  assert.equal(view.successes, 1);
  assert.equal(view.max, 1);
  assert.equal(view.costLabel, '0,18 $');
});
