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
  getActivePlan,
  openEnvie,
  saveProposition,
  validateEnvie,
  setEnvieLieu,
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
    {
      envieId: e.id,
      catalogueIds: ['cat-1'],
      persoIds: [],
      source: 'edge',
      localDate: '2026-12-10',
    },
    3,
  );
  assert.equal(prop.source, 'edge');
  assert.equal(prop.localDate, '2026-12-10');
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

test('acceptPlan défaut 3 j sans rappelAt ; refuse libellé vide', async () => {
  const plans = createMemoryPlanStore();
  assert.equal(
    await acceptPlan(plans, { actionId: 'walk_10', libelle: '   ' }, 1),
    null,
  );
  const plan = await acceptPlan(
    plans,
    { actionId: 'walk_10', libelle: '  Pause marche  ' },
    2,
  );
  assert.equal(plan?.dureeJours, 3);
  assert.equal(plan?.rappelAt, undefined);
  assert.equal(plan?.libelle, 'Pause marche');
});

test('getActivePlan = plus récent ; brouillon non écrit tant que pas accepté', async () => {
  const plans = createMemoryPlanStore();
  const old = await acceptPlan(
    plans,
    { actionId: 'tea', libelle: 'Tisane', dureeJours: 3 },
    10,
  );
  assert.equal(getActivePlan(await plans.list())?.id, old.id);
  // Pas d’écriture tant qu’on n’appelle pas acceptPlan une 2e fois
  assert.equal((await plans.list()).length, 1);
  const neu = await acceptPlan(
    plans,
    { actionId: 'walk_10', libelle: 'Marche', dureeJours: 5, rappelAt: 99 },
    20,
  );
  assert.equal(getActivePlan(await plans.list())?.id, neu.id);
  assert.equal(getActivePlan(await plans.list())?.rappelAt, 99);
});

test('setEnvieLieu retient chez toi, dehors ou passer sur cette envie', async () => {
  const store = createMemoryEnvieStore();
  const e = await openEnvie(store, 1);
  const home = await setEnvieLieu(store, e.id, 'chez_toi', 2);
  assert.equal(home?.lieuDecision, 'chez_toi');
  const again = await setEnvieLieu(store, e.id, 'passe', 3);
  assert.equal(again?.lieuDecision, 'passe');
  const ignored = await setEnvieLieu(store, e.id, 'ailleurs', 4);
  assert.equal(ignored?.lieuDecision, 'passe');
});
