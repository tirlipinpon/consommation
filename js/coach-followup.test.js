import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryRappelStore,
  createMemoryRetourStore,
  followupForExport,
  upsertRappel,
  upsertRetour,
} from './coach-followup.js';

test('retour et rappel CRUD mémoire', async () => {
  const retours = createMemoryRetourStore();
  const rappels = createMemoryRappelStore();
  const r = await upsertRetour(retours, { texte: 'Ça a aidé', planId: 'p1' }, 1);
  const n = await upsertRappel(rappels, { label: 'Matin', minuteOfDay: 8 * 60 }, 2);
  assert.equal(r.texte, 'Ça a aidé');
  assert.equal(n.minuteOfDay, 480);
  assert.equal(n.enabled, true);
  assert.deepEqual(followupForExport([r], [n]).rappels[0].id, n.id);
});

test('rappel refuse une minute hors journée', async () => {
  const rappels = createMemoryRappelStore();
  await assert.rejects(() => upsertRappel(rappels, { label: 'x', minuteOfDay: 2000 }, 1));
});
