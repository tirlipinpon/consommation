import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryProfileStore,
  getProfile,
} from './coach-profile.js';
import {
  completeOnboardingProfile,
  createOnboardingProfile,
  isCoachComplete,
  resolveDeviceTimezone,
} from './coach-onboarding.js';

test('createOnboardingProfile : réduction sans debutAbstinence, defaults prix/pourquoi', async () => {
  const store = createMemoryProfileStore();
  const row = await createOnboardingProfile(
    store,
    { substance: 'cigarette', mode: 'reduction', consoHabituelleJour: 12 },
    5_000,
    { timezone: 'Europe/Paris' },
  );
  assert.equal(row.substance, 'cigarette');
  assert.equal(row.mode, 'reduction');
  assert.equal(row.consoHabituelleJour, 12);
  assert.equal(row.prixUnitaire, 0);
  assert.equal(row.pourquoi, '');
  assert.equal(row.timezone, 'Europe/Paris');
  assert.equal(row.updatedAt, 5_000);
  assert.equal('debutAbstinence' in row, false);
  assert.deepEqual(await getProfile(store), row);
});

test('createOnboardingProfile : arrêt pose debutAbstinence', async () => {
  const store = createMemoryProfileStore();
  const row = await createOnboardingProfile(
    store,
    { substance: 'verre', mode: 'arret', consoHabituelleJour: 3 },
    9_000,
    { timezone: 'UTC' },
  );
  assert.equal(row.mode, 'arret');
  assert.equal(row.substance, 'verre');
  assert.equal(row.debutAbstinence, 9_000);
});

test('createOnboardingProfile : refuse conso ≤ 0', async () => {
  const store = createMemoryProfileStore();
  await assert.rejects(
    () =>
      createOnboardingProfile(store, {
        substance: 'cigarette',
        mode: 'reduction',
        consoHabituelleJour: 0,
      }),
    /conso_invalid/,
  );
  assert.equal(await getProfile(store), null);
});

test('createOnboardingProfile : refuse substance/mode invalides', async () => {
  const store = createMemoryProfileStore();
  await assert.rejects(
    () =>
      createOnboardingProfile(store, {
        substance: 'alcool',
        mode: 'reduction',
        consoHabituelleJour: 2,
      }),
    /substance_invalid/,
  );
  await assert.rejects(
    () =>
      createOnboardingProfile(store, {
        substance: 'cigarette',
        mode: 'stop',
        consoHabituelleJour: 2,
      }),
    /mode_invalid/,
  );
});

test('resolveDeviceTimezone retourne une chaîne non vide', () => {
  const tz = resolveDeviceTimezone();
  assert.equal(typeof tz, 'string');
  assert.ok(tz.length > 0);
});

test('isCoachComplete : pourquoi trim non vide seulement', () => {
  assert.equal(isCoachComplete(null), false);
  assert.equal(isCoachComplete({ pourquoi: '' }), false);
  assert.equal(isCoachComplete({ pourquoi: '   ' }), false);
  assert.equal(isCoachComplete({ pourquoi: 'Pour mes enfants' }), true);
});

test('completeOnboardingProfile : écrit pourquoi + prix, garde le reste', async () => {
  const store = createMemoryProfileStore();
  await createOnboardingProfile(
    store,
    { substance: 'cigarette', mode: 'reduction', consoHabituelleJour: 12 },
    5_000,
    { timezone: 'Europe/Paris' },
  );
  const row = await completeOnboardingProfile(
    store,
    { pourquoi: '  Pour souffler  ', prixUnitaire: 0.5 },
    8_000,
  );
  assert.equal(row.pourquoi, 'Pour souffler');
  assert.equal(row.prixUnitaire, 0.5);
  assert.equal(row.substance, 'cigarette');
  assert.equal(row.mode, 'reduction');
  assert.equal(row.consoHabituelleJour, 12);
  assert.equal(row.timezone, 'Europe/Paris');
  assert.equal(row.updatedAt, 8_000);
  assert.equal(isCoachComplete(row), true);
});

test('completeOnboardingProfile : refuse pourquoi vide et prix < 0', async () => {
  const store = createMemoryProfileStore();
  await createOnboardingProfile(
    store,
    { substance: 'verre', mode: 'arret', consoHabituelleJour: 2 },
    1_000,
    { timezone: 'UTC' },
  );
  await assert.rejects(
    () => completeOnboardingProfile(store, { pourquoi: '  ', prixUnitaire: 1 }),
    /pourquoi_invalid/,
  );
  await assert.rejects(
    () => completeOnboardingProfile(store, { pourquoi: 'ok', prixUnitaire: -1 }),
    /prix_invalid/,
  );
  const still = await getProfile(store);
  assert.equal(still?.pourquoi, '');
  assert.equal(still?.prixUnitaire, 0);
});

test('completeOnboardingProfile : refuse sans profil', async () => {
  const store = createMemoryProfileStore();
  await assert.rejects(
    () => completeOnboardingProfile(store, { pourquoi: 'x', prixUnitaire: 0 }),
    /profile_missing/,
  );
});
