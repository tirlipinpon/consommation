import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryProfileStore,
  getProfile,
} from './coach-profile.js';
import {
  completeOnboardingProfile,
  createOnboardingProfile,
} from './coach-onboarding.js';
import {
  ensureDebutAbstinence,
  formatElapsed,
  nudgeElapsedUnit,
  resetOnCoachPlus,
  setDebutAbstinence,
} from './coach-compteur.js';

async function seedArret(store, now = 1_000) {
  await createOnboardingProfile(
    store,
    {
      substance: 'cigarette',
      mode: 'arret',
      consoHabituelleJour: 10,
      timezone: 'Europe/Paris',
    },
    now,
  );
  return completeOnboardingProfile(
    store,
    { pourquoi: 'Tenir sans clope', prixUnitaire: 0.5 },
    now + 1,
  );
}

async function seedReduction(store, now = 1_000) {
  await createOnboardingProfile(
    store,
    {
      substance: 'cigarette',
      mode: 'reduction',
      consoHabituelleJour: 10,
      timezone: 'Europe/Paris',
    },
    now,
  );
  return completeOnboardingProfile(
    store,
    { pourquoi: 'Moins', prixUnitaire: 0.5 },
    now + 1,
  );
}

test('formatElapsed : 1j 2h 3min sur un delta connu', () => {
  const DAY = 24 * 3_600_000;
  const HOUR = 3_600_000;
  const debut = 10_000;
  const now = debut + 1 * DAY + 2 * HOUR + 3 * 60_000 + 45_000;
  assert.deepEqual(formatElapsed(debut, now), { j: 1, h: 2, m: 3 });
});

test('formatElapsed : jamais négatif', () => {
  assert.deepEqual(formatElapsed(5_000, 1_000), { j: 0, h: 0, m: 0 });
});

test('ensureDebutAbstinence : pose now si absent en arrêt', async () => {
  const store = createMemoryProfileStore();
  await seedArret(store, 1_000);
  const raw = await getProfile(store);
  delete raw.debutAbstinence;
  await store.put({ ...raw, updatedAt: 2_000 });

  const row = await ensureDebutAbstinence(store, 9_000);
  assert.equal(row.debutAbstinence, 9_000);
});

test('ensureDebutAbstinence : idempotent si déjà présent', async () => {
  const store = createMemoryProfileStore();
  await seedArret(store, 1_000);
  const first = await ensureDebutAbstinence(store, 5_000);
  assert.equal(first.debutAbstinence, 1_000);
  const second = await ensureDebutAbstinence(store, 6_000);
  assert.equal(second.debutAbstinence, 1_000);
  assert.equal(second.updatedAt, first.updatedAt);
});

test('ensureDebutAbstinence : no-op en réduction', async () => {
  const store = createMemoryProfileStore();
  await seedReduction(store, 1_000);
  const row = await ensureDebutAbstinence(store, 9_000);
  assert.equal(row.debutAbstinence, undefined);
});

test('setDebutAbstinence : accepte un début passé', async () => {
  const store = createMemoryProfileStore();
  await seedArret(store, 1_000);
  const row = await setDebutAbstinence(store, 500, 2_000);
  assert.equal(row.debutAbstinence, 500);
});

test('setDebutAbstinence : rejette le futur, profil inchangé', async () => {
  const store = createMemoryProfileStore();
  await seedArret(store, 1_000);
  await assert.rejects(
    () => setDebutAbstinence(store, 3_000, 2_000),
    /debut_in_future/,
  );
  const row = await getProfile(store);
  assert.equal(row.debutAbstinence, 1_000);
});

test('resetOnCoachPlus : arrêt + substance coachée → début = now', async () => {
  const store = createMemoryProfileStore();
  await seedArret(store, 1_000);
  const row = await resetOnCoachPlus(store, 'cigarette', 8_000);
  assert.equal(row.debutAbstinence, 8_000);
});

test('resetOnCoachPlus : autre piste → no-op', async () => {
  const store = createMemoryProfileStore();
  await seedArret(store, 1_000);
  const row = await resetOnCoachPlus(store, 'verre', 8_000);
  assert.equal(row.debutAbstinence, 1_000);
});

test('resetOnCoachPlus : réduction → no-op', async () => {
  const store = createMemoryProfileStore();
  await seedReduction(store, 1_000);
  const row = await resetOnCoachPlus(store, 'cigarette', 8_000);
  assert.equal(row.debutAbstinence, undefined);
});

test('nudgeElapsedUnit : ▲ jour recule le début d’un jour', async () => {
  const store = createMemoryProfileStore();
  await seedArret(store, 1_000);
  const now = 1_000 + 2 * 24 * 3_600_000;
  await setDebutAbstinence(store, now - 2 * 24 * 3_600_000, now);
  const row = await nudgeElapsedUnit(store, 'j', 1, now);
  assert.equal(row.debutAbstinence, now - 3 * 24 * 3_600_000);
});

test('nudgeElapsedUnit : ▼ plafonne à now', async () => {
  const store = createMemoryProfileStore();
  await seedArret(store, 1_000);
  const now = 10_000;
  await setDebutAbstinence(store, now - 60_000, now);
  const row = await nudgeElapsedUnit(store, 'm', -2, now);
  assert.equal(row.debutAbstinence, now);
});
