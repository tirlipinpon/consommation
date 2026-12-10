import assert from 'node:assert/strict';
import test from 'node:test';
import {
  abandonEnvie,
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
