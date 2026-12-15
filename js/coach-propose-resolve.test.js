import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProposeRequestBody,
  findLatestEdgeProposition,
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
      body: {
        ids: ['walk_10', 'nope', 'water', 'tea', 'breath_3'],
        similar_status: 'ok',
        justifications: [
          {
            action_id: 'walk_10',
            essai_local_date: '2026-03-12',
            envie_local_date: null,
            retour: 'aide',
          },
        ],
      },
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
  assert.equal(out.similarStatus, 'ok');
  assert.equal(out.justifications[0]?.actionId, 'walk_10');
});

test('Edge 401 → repli catalogue avec error', async () => {
  const out = await resolveDisplayProposeIds({
    hasAuth: true,
    requestPropose: async () => ({
      status: 401,
      body: { error: 'unauthorized' },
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
  assert.equal(out.error, 'unauthorized');
});

test('Edge 429 → quota_replay avec lastEdgeIds ; callback onQuotaExhausted', async () => {
  let marked = 0;
  let called = 0;
  const out = await resolveDisplayProposeIds({
    hasAuth: true,
    requestPropose: async () => {
      called += 1;
      return { status: 429, body: { error: 'quota_exhausted', ids: [] } };
    },
    summary: {
      substance: 'verre',
      timezone: 'UTC',
      localDate: '2026-12-10',
      texteEnvieValide: 'x',
      idsCatalogueAutorises: ['water', 'tea', 'walk_10'],
      idsListePerso: [],
    },
    idempotencyKey: 'k4',
    lastEdgeIds: ['walk_10', 'water', 'nope'],
    onQuotaExhausted: () => {
      marked += 1;
    },
  });
  assert.equal(called, 1);
  assert.equal(marked, 1);
  assert.equal(out.source, 'quota_replay');
  assert.deepEqual(out.ids, ['walk_10', 'water']);
  assert.equal(out.error, 'quota_exhausted');
});

test('quotaKnownExhausted → pas d’appel Edge ; rejeu local', async () => {
  let called = 0;
  const out = await resolveDisplayProposeIds({
    hasAuth: true,
    requestPropose: async () => {
      called += 1;
      return { status: 200, body: { ids: ['tea'] } };
    },
    summary: {
      substance: 'cigarette',
      timezone: 'UTC',
      localDate: '2026-12-10',
      texteEnvieValide: 'x',
      idsCatalogueAutorises: ['walk_10', 'water', 'tea'],
      idsListePerso: [],
    },
    idempotencyKey: 'k5',
    quotaKnownExhausted: true,
    lastEdgeIds: ['water'],
  });
  assert.equal(called, 0);
  assert.equal(out.source, 'quota_replay');
  assert.deepEqual(out.ids, ['water']);
  assert.equal(out.error, 'quota_exhausted');
});

test('findLatestEdgeProposition préfère source edge du jour / substance', () => {
  const hit = findLatestEdgeProposition(
    [
      {
        source: 'catalogue',
        localDate: '2026-12-10',
        substance: 'cigarette',
        catalogueIds: ['tea'],
        updatedAt: 30,
      },
      {
        source: 'edge',
        localDate: '2026-12-10',
        substance: 'verre',
        catalogueIds: ['tea'],
        updatedAt: 50,
      },
      {
        source: 'edge',
        localDate: '2026-12-10',
        substance: 'cigarette',
        catalogueIds: ['walk_10', 'water'],
        updatedAt: 20,
      },
      {
        source: 'edge',
        localDate: '2026-12-09',
        substance: 'cigarette',
        catalogueIds: ['tea'],
        updatedAt: 40,
      },
    ],
    { localDate: '2026-12-10', substance: 'cigarette' }
  );
  assert.ok(hit);
  assert.deepEqual(hit.ids, ['walk_10', 'water']);
});

test('findLatestEdgeProposition heuristique ≤3 IDs sans source', () => {
  const hit = findLatestEdgeProposition(
    [
      { catalogueIds: ['a', 'b', 'c', 'd'], updatedAt: 50 },
      { catalogueIds: ['walk_10'], persoIds: ['p1'], updatedAt: 10 },
    ],
    { localDate: '2026-12-10' }
  );
  assert.ok(hit);
  assert.deepEqual(hit.ids, ['walk_10', 'p1']);
});
