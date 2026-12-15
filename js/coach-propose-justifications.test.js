import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatJustificationPhrase,
  orderProposeFromSituations,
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
        actionId: 'walk_10',
        essaiLocalDate: '2026-03-12',
        envieLocalDate: null,
        retour: 'aide',
        envieHour: 21,
      },
      resolve,
    ),
    'Le 12 mars à 21 h, Marche 10 min t’a aidé.',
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

const ALLOWED = ['walk_10', 'tea', 'water', 'breath_3'];

test('orderProposeFromSituations : aide du même soir en tête, phrase à l’heure', () => {
  const out = orderProposeFromSituations({
    nowHour: 20,
    allowedIds: ALLOWED,
    modelIds: ['tea', 'water', 'walk_10'],
    situations: [
      {
        actionId: 'walk_10',
        verdict: 'aide',
        score: 0.91,
        essaiLocalDate: '2026-03-12',
        envieHour: 21,
      },
      {
        actionId: 'tea',
        verdict: 'pas_aujourdhui',
        score: 0.8,
        essaiLocalDate: '2026-03-02',
        envieHour: 20,
      },
      {
        actionId: 'water',
        verdicts: ['aide', 'un_peu'],
        score: 0.88,
        essaiLocalDate: '2026-03-10',
        envieHour: 18,
      },
    ],
  });
  assert.deepEqual(out.ids, ['walk_10', 'tea', 'water']);
  assert.equal(out.justifications[0].retour, 'aide');
  assert.equal(out.justifications[0].envieHour, 21);
  assert.equal(out.justifications.find((j) => j.actionId === 'water')?.retour, 'un_peu');
  assert.equal(out.justifications.find((j) => j.actionId === 'tea')?.retour, 'pas_aujourdhui');
});

test('orderProposeFromSituations : autre créneau ne passe pas devant', () => {
  const out = orderProposeFromSituations({
    nowHour: 8,
    allowedIds: ALLOWED,
    modelIds: ['walk_10', 'tea', 'breath_3'],
    situations: [
      {
        actionId: 'walk_10',
        verdict: 'aide',
        score: 0.91,
        essaiLocalDate: '2026-03-12',
        envieHour: 21,
      },
    ],
  });
  assert.equal(out.ids[0], 'tea');
  assert.notEqual(out.ids[0], 'walk_10');
});

test('orderProposeFromSituations : aide puis un peu, pas de tête « aide »', () => {
  const out = orderProposeFromSituations({
    nowHour: 19,
    allowedIds: ALLOWED,
    modelIds: ['water', 'breath_3'],
    situations: [
      {
        actionId: 'water',
        verdicts: ['aide', 'un_peu'],
        score: 0.88,
        essaiLocalDate: '2026-03-10',
        envieHour: 18,
      },
    ],
  });
  assert.equal(out.ids[0], 'breath_3');
  assert.equal(out.justifications.find((j) => j.actionId === 'water')?.retour, 'un_peu');
});

test('orderProposeFromSituations : heure inconnue ne justifie pas la tête', () => {
  const out = orderProposeFromSituations({
    nowHour: 20,
    allowedIds: ALLOWED,
    modelIds: ['breath_3', 'walk_10'],
    situations: [
      {
        actionId: 'walk_10',
        verdict: 'aide',
        score: 0.99,
        essaiLocalDate: '2026-03-12',
      },
    ],
  });
  assert.deepEqual(out.ids, ['breath_3', 'walk_10']);
});

test('orderProposeFromSituations : ajoute l’aide omise si elle est autorisée', () => {
  const out = orderProposeFromSituations({
    nowHour: 20,
    allowedIds: ALLOWED,
    modelIds: ['tea', 'breath_3'],
    situations: [
      {
        actionId: 'walk_10',
        verdict: 'aide',
        score: 0.9,
        essaiLocalDate: '2026-03-12',
        envieHour: 21,
      },
    ],
  });
  assert.equal(out.ids[0], 'walk_10');
});

test('orderProposeFromSituations : identifiant hors liste autorisée ignoré', () => {
  const out = orderProposeFromSituations({
    nowHour: 20,
    allowedIds: ['tea'],
    modelIds: ['tea'],
    situations: [
      {
        actionId: 'walk_10',
        verdict: 'aide',
        score: 0.9,
        essaiLocalDate: '2026-03-12',
        envieHour: 21,
      },
    ],
  });
  assert.deepEqual(out.ids, ['tea']);
});

test('orderProposeFromSituations : question de lieu quand la tisane et la marche se disputent le soir', () => {
  const base = {
    nowHour: 20,
    allowedIds: ['tea', 'walk_10', 'breath_3', 'water'],
    modelIds: ['breath_3', 'water'],
    situations: [
      {
        actionId: 'tea',
        verdict: 'aide',
        score: 0.91,
        essaiLocalDate: '2026-03-12',
        envieHour: 21,
      },
      {
        actionId: 'walk_10',
        verdict: 'aide',
        score: 0.88,
        essaiLocalDate: '2026-03-18',
        envieHour: 20,
      },
    ],
  };
  const pending = orderProposeFromSituations(base);
  assert.equal(pending.ask, true);
  assert.deepEqual(pending.ids, ['tea', 'breath_3', 'water']);

  const home = orderProposeFromSituations({ ...base, lieu: 'chez_toi' });
  assert.deepEqual(home.ids, ['tea', 'breath_3', 'water']);

  const outside = orderProposeFromSituations({ ...base, lieu: 'dehors' });
  assert.deepEqual(outside.ids, ['walk_10', 'breath_3', 'water']);

  const skipped = orderProposeFromSituations({ ...base, lieu: 'passe' });
  assert.deepEqual(skipped.ids, ['tea', 'breath_3', 'water']);
});

test('orderProposeFromSituations : pas de question si respirer gagne des deux côtés', () => {
  const out = orderProposeFromSituations({
    nowHour: 20,
    allowedIds: ['tea', 'walk_10', 'breath_3'],
    modelIds: ['tea', 'walk_10'],
    situations: [
      {
        actionId: 'breath_3',
        verdict: 'aide',
        score: 0.95,
        essaiLocalDate: '2026-03-04',
        envieHour: 21,
      },
      {
        actionId: 'tea',
        verdict: 'aide',
        score: 0.8,
        essaiLocalDate: '2026-03-01',
        envieHour: 19,
      },
      {
        actionId: 'walk_10',
        verdict: 'aide',
        score: 0.8,
        essaiLocalDate: '2026-03-02',
        envieHour: 20,
      },
    ],
  });
  assert.equal(out.ask, false);
  assert.equal(out.ids[0], 'breath_3');
});
