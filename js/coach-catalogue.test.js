import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CATALOGUE_IDS,
  CATALOGUE_VERSION,
  filterProposeIds,
  isCatalogueId,
} from './coach-catalogue.js';

test('catalogue v1 a des IDs stables et une version', () => {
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
