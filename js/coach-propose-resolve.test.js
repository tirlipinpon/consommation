import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProposeRequestBody,
  resolveDisplayProposeIds,
} from './coach-propose-resolve.js';

test('buildProposeRequestBody utilise snake_case whitelist', () => {
  const body = buildProposeRequestBody({
    substance: 'cigarette',
    timezone: 'Europe/Paris',
    localDate: '2026-12-10',
    texteEnvieValide: 'stress',
    idsCatalogueAutorises: ['walk_10', 'water'],
    idsListePerso: ['perso_a'],
    mode: 'reduction',
  });
  assert.equal(body.local_date, '2026-12-10');
  assert.equal(body.texte_envie_valide, 'stress');
  assert.deepEqual(body.ids_catalogue_autorises, ['walk_10', 'water']);
  assert.deepEqual(body.ids_liste_perso, ['perso_a']);
});

test('sans auth → catalogue local, pas d’appel Edge', async () => {
  let called = 0;
  const out = await resolveDisplayProposeIds({
    hasAuth: false,
    requestPropose: async () => {
      called += 1;
      return { status: 200, body: { ids: ['walk_10'] } };
    },
    summary: {
      substance: 'cigarette',
      timezone: 'UTC',
      localDate: '2026-12-10',
      texteEnvieValide: 'x',
      idsCatalogueAutorises: ['walk_10', 'water', 'tea'],
      idsListePerso: [],
    },
    idempotencyKey: 'k1',
  });
  assert.equal(called, 0);
  assert.equal(out.source, 'catalogue');
  assert.deepEqual(out.ids, ['walk_10', 'water', 'tea']);
  assert.equal(out.error, null);
});

test('Edge 200 → IDs filtrés max 3 ; hors catalogue écartés', async () => {
  const out = await resolveDisplayProposeIds({
    hasAuth: true,
    requestPropose: async () => ({
      status: 200,
      body: { ids: ['walk_10', 'nope', 'water', 'tea', 'breath_3'] },
    }),
    summary: {
      substance: 'cigarette',
      timezone: 'UTC',
      localDate: '2026-12-10',
      texteEnvieValide: 'x',
      idsCatalogueAutorises: ['walk_10', 'water', 'tea', 'breath_3'],
      idsListePerso: [],
    },
    idempotencyKey: 'k2',
  });
  assert.equal(out.source, 'edge');
  assert.deepEqual(out.ids, ['walk_10', 'water', 'tea']);
});

test('Edge 401/429 → repli catalogue avec error', async () => {
  const out = await resolveDisplayProposeIds({
    hasAuth: true,
    requestPropose: async () => ({
      status: 429,
      body: { error: 'quota_exhausted' },
    }),
    summary: {
      substance: 'verre',
      timezone: 'UTC',
      localDate: '2026-12-10',
      texteEnvieValide: 'x',
      idsCatalogueAutorises: ['water', 'tea'],
      idsListePerso: [],
    },
    idempotencyKey: 'k3',
  });
  assert.equal(out.source, 'catalogue');
  assert.deepEqual(out.ids, ['water', 'tea']);
  assert.equal(out.error, 'quota_exhausted');
});
