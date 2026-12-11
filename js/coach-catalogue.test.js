import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOGUE,
  CATALOGUE_IDS,
  CATALOGUE_VERSION,
  catalogueDureeMinutes,
  filterProposeIds,
  isCatalogueId,
} from './coach-catalogue.js';

test('catalogue a des IDs stables et une version', () => {
  assert.equal(typeof CATALOGUE_VERSION, 'string');
  assert.ok(CATALOGUE_VERSION.length > 0);
  assert.ok(CATALOGUE_IDS.includes('walk_10'));
  assert.ok(CATALOGUE_IDS.includes('water'));
  assert.ok(isCatalogueId('walk_10'));
  assert.equal(isCatalogueId('not_real'), false);
});

test('filtre garde catalogue ∩ autorisés + perso, max 3', () => {
  assert.deepEqual(
    filterProposeIds({
      candidates: ['walk_10', 'water', 'breath_3', 'hacked', 'perso_tea'],
      allowedCatalogueIds: ['walk_10', 'water', 'breath_3'],
      persoIds: ['perso_tea'],
    }),
    ['walk_10', 'water', 'breath_3'],
  );

  assert.deepEqual(
    filterProposeIds({
      candidates: ['hacked', 'perso_tea', 'walk_10'],
      allowedCatalogueIds: ['walk_10'],
      persoIds: ['perso_tea'],
    }),
    ['perso_tea', 'walk_10'],
  );
});

test('filtre écarte hors catalogue non perso et déduplique', () => {
  assert.deepEqual(
    filterProposeIds({
      candidates: ['walk_10', 'walk_10', 'unknown'],
      allowedCatalogueIds: ['walk_10', 'water'],
      persoIds: [],
    }),
    ['walk_10'],
  );
  assert.deepEqual(
    filterProposeIds({
      candidates: [],
      allowedCatalogueIds: ['walk_10'],
      persoIds: [],
    }),
    [],
  );
});

test('actions chronométrées exposent dureeMinutes > 0', () => {
  assert.equal(catalogueDureeMinutes('walk_10'), 10);
  assert.equal(catalogueDureeMinutes('delay_10'), 10);
  assert.equal(catalogueDureeMinutes('fresh_air'), 2);
});

test('actions sans durée → null (pas de faux minuteur)', () => {
  assert.equal(catalogueDureeMinutes('breath_3'), null);
  assert.equal(catalogueDureeMinutes('water'), null);
  assert.equal(catalogueDureeMinutes('inconnu'), null);
});

test('chaque entrée catalogue a un id connu', () => {
  for (const row of CATALOGUE) {
    assert.equal(isCatalogueId(row.id), true);
  }
});
