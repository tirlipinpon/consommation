import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryRappelStore,
  createMemoryRetourStore,
  followupForExport,
  idsListePersoFromRetours,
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
  const n = await upsertRappel(rappels, { label: 'Matin', minuteOfDay: 8 * 60 }, 2);
  assert.equal(r.verdict, 'aide');
  assert.equal(r.actionId, 'walk_10');
  assert.equal(r.texte, VERDICT_LABELS.aide);
  assert.equal(n.minuteOfDay, 480);
  assert.equal(n.enabled, true);
  assert.deepEqual(followupForExport([r], [n]).rappels[0].id, n.id);
});

test('rappel refuse une minute hors journée', async () => {
  const rappels = createMemoryRappelStore();
  await assert.rejects(() => upsertRappel(rappels, { label: 'x', minuteOfDay: 2000 }, 1));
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

test('upsertRetour refuse un verdict inconnu', async () => {
  const retours = createMemoryRetourStore();
  await assert.rejects(() =>
    upsertRetour(retours, { verdict: 'super', actionId: 'walk_10' }, 1),
  );
});
