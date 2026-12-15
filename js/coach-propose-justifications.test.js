import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatJustificationPhrase,
  parseProposeJustificationsPayload,
  selectJustificationFacts,
} from './coach-propose-justifications.js';

const situations = [
  {
    sourceId: 'e1',
    score: 0.9,
    actionId: 'walk_10',
    verdict: 'aide',
    essaiLocalDate: '2026-03-12',
    envieLocalDate: '2026-03-12',
  },
  {
    sourceId: 'e2',
    score: 0.95,
    actionId: 'walk_10',
    verdict: 'pas_aujourdhui',
    essaiLocalDate: '2026-03-20',
    envieLocalDate: '2026-03-20',
  },
  {
    sourceId: 'e3',
    score: 0.8,
    actionId: 'water',
    verdict: null,
    essaiLocalDate: null,
    envieLocalDate: '2026-02-01',
  },
  {
    sourceId: 'e4',
    score: 0.7,
    actionId: 'tea',
    verdict: 'un_peu',
    essaiLocalDate: '2026-01-05',
    envieLocalDate: '2026-01-05',
  },
];

test('selectJustificationFacts : match actionId seulement ; aide bat score plus haut', () => {
  const facts = selectJustificationFacts(['walk_10', 'water', 'breath_3'], situations);
  assert.deepEqual(
    facts.map((f) => f.actionId),
    ['walk_10'],
  );
  assert.equal(facts[0].retour, 'aide');
  assert.equal(facts[0].essaiLocalDate, '2026-03-12');
  assert.equal(
    selectJustificationFacts(['breath_3'], situations).length,
    0,
  );
});

test('selectJustificationFacts : ignore situation sans actionId', () => {
  const facts = selectJustificationFacts(
    ['walk_10'],
    [{ score: 0.99, actionId: null, verdict: 'aide', essaiLocalDate: '2026-01-01' }],
  );
  assert.equal(facts.length, 0);
});

test('formatJustificationPhrase : date + libellé + retour ; inconnu → null', () => {
  const labels = { walk_10: 'Marche 10 min', tea: 'Thé', perso_x: 'Ma pause dessin' };
  const resolve = (id) => labels[id] || id;
  assert.equal(
    formatJustificationPhrase(
      {
        actionId: 'perso_x',
        essaiLocalDate: '2026-04-01',
        envieLocalDate: null,
        retour: 'aide',
      },
      resolve,
    ),
    'Le 1 avril, Ma pause dessin t’a aidé.',
  );
  assert.equal(
    formatJustificationPhrase(
      {
        actionId: 'walk_10',
        essaiLocalDate: '2026-03-12',
        envieLocalDate: null,
        retour: 'aide',
      },
      resolve,
    ),
    'Le 12 mars, Marche 10 min t’a aidé.',
  );
  assert.equal(
    formatJustificationPhrase(
      {
        actionId: 'tea',
        essaiLocalDate: null,
        envieLocalDate: '2026-01-05',
        retour: 'un_peu',
      },
      resolve,
    ),
    'Le 5 janvier, Thé t’a un peu aidé.',
  );
  assert.equal(
    formatJustificationPhrase(
      {
        actionId: 'water',
        essaiLocalDate: '2026-02-01',
        envieLocalDate: '2026-02-01',
        retour: null,
      },
      resolve,
    ),
    null,
  );
});

test('parseProposeJustificationsPayload : similarStatus + faits', () => {
  const ok = parseProposeJustificationsPayload({
    ids: ['walk_10'],
    similar_status: 'ok',
    justifications: [
      {
        action_id: 'walk_10',
        essai_local_date: '2026-03-12',
        envie_local_date: null,
        retour: 'aide',
      },
    ],
  });
  assert.equal(ok.similarStatus, 'ok');
  assert.deepEqual(ok.justifications, [
    {
      actionId: 'walk_10',
      essaiLocalDate: '2026-03-12',
      envieLocalDate: null,
      retour: 'aide',
    },
  ]);

  assert.equal(
    parseProposeJustificationsPayload({ similarStatus: 'opt_in_off' }).similarStatus,
    'opt_in_off',
  );
  assert.equal(parseProposeJustificationsPayload({}).similarStatus, 'skipped');
  assert.deepEqual(parseProposeJustificationsPayload(null).justifications, []);
});
