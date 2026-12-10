import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryAiStores,
  getIdempotentResponse,
  hasQuotaRemaining,
  markQuotaSuccess,
  putIdempotentResponse,
  resolvePropose,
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
