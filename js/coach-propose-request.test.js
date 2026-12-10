import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProposeSummary } from './coach-propose-request.js';

const good = {
  substance: 'cigarette',
  timezone: 'Europe/Paris',
  local_date: '2026-03-10',
  texte_envie_valide: 'envie de clope',
  ids_catalogue_autorises: ['walk_10', 'water'],
  junk: 'ignored',
};

test('parseProposeSummary accepte le whitelist et ignore le surplus', () => {
  const r = parseProposeSummary(good);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.substance, 'cigarette');
    assert.equal(r.value.texteEnvieValide, 'envie de clope');
    assert.deepEqual(r.value.idsCatalogueAutorises, ['walk_10', 'water']);
  }
});

test('parseProposeSummary refuse les champs critiques manquants', () => {
  assert.equal(parseProposeSummary({ ...good, substance: 'x' }).ok, false);
  assert.equal(parseProposeSummary({ ...good, timezone: '' }).ok, false);
  assert.equal(parseProposeSummary({ ...good, texte_envie_valide: '' }).ok, false);
  assert.equal(parseProposeSummary({ ...good, ids_catalogue_autorises: [] }).ok, false);
});
