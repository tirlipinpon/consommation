import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createMemoryProfileStore,
  getProfile,
} from './coach-profile.js';
import {
  createOnboardingProfile,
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
