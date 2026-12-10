import assert from 'node:assert/strict';
import test from 'node:test';
import {
  abandonEnvie,
  abandonOpenEnvies,
  acceptPlan,
  createMemoryEnvieStore,
  createMemoryPlanStore,
  createMemoryPropStore,
  flowForExport,
  openEnvie,
  saveProposition,
  validateEnvie,
} from './coach-flow.js';

test('envie ouverte → abandonnée sans texte validé', async () => {
  const store = createMemoryEnvieStore();
  const e = await openEnvie(store, 1000);
  assert.equal(e.status, 'ouverte');
  const abandoned = await abandonEnvie(store, e.id, 2000);
  assert.equal(abandoned?.status, 'abandonnee');
  assert.equal(abandoned?.texteValide, undefined);
});

test('validateEnvie refuse un texte vide ou espaces', async () => {
  const store = createMemoryEnvieStore();
  const e = await openEnvie(store, 1);
  assert.equal(await validateEnvie(store, e.id, '   ', 2), null);
  assert.equal(await validateEnvie(store, e.id, '', 3), null);
  const still = (await store.list()).find((r) => r.id === e.id);
  assert.equal(still?.status, 'ouverte');
  assert.equal(still?.texteValide, undefined);
});

test('validateEnvie trim et persiste seulement le texte validé', async () => {
  const store = createMemoryEnvieStore();
  const e = await openEnvie(store, 1);
  const ok = await validateEnvie(store, e.id, '  stress café  ', 2);
  assert.equal(ok?.status, 'validee');
  assert.equal(ok?.texteValide, 'stress café');
});

test('abandonOpenEnvies abandonne toutes les ouvertes avant une nouvelle', async () => {
  const store = createMemoryEnvieStore();
  const a = await openEnvie(store, 1);
  const b = await openEnvie(store, 2);
  await abandonOpenEnvies(store, 3);
  const all = await store.list();
  assert.equal(all.find((r) => r.id === a.id)?.status, 'abandonnee');
  assert.equal(all.find((r) => r.id === b.id)?.status, 'abandonnee');
  const c = await openEnvie(store, 4);
  assert.equal(c.status, 'ouverte');
  assert.equal(
    (await store.list()).filter((r) => r.status === 'ouverte').length,
    1,
  );
});

test('proposition et plan sont deux entités', async () => {
  const envies = createMemoryEnvieStore();
  const props = createMemoryPropStore();
  const plans = createMemoryPlanStore();
  const e = await openEnvie(envies, 1);
  await validateEnvie(envies, e.id, 'envie de clope', 2);
  const prop = await saveProposition(
    props,
    { envieId: e.id, catalogueIds: ['cat-1'], persoIds: [] },
    3,
  );
  const plan = await acceptPlan(
    plans,
    {
      envieId: e.id,
      propositionId: prop.id,
      actionId: 'cat-1',
      libelle: 'Marcher 10 min',
    },
    4,
  );
  assert.notEqual(prop.id, plan.id);
  assert.deepEqual(prop.catalogueIds, ['cat-1']);
  assert.equal(plan.actionId, 'cat-1');
  assert.deepEqual(flowForExport(await envies.list(), await props.list(), await plans.list()).plans[0].id, plan.id);
});
