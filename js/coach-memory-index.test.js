import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyMemoryIndexDecision,
  decideMemoryIndexAction,
  normalizeIndexText,
  presentEmbeddingsOptIn,
  rankSimilarMemories,
} from './coach-memory-index.js';

test('normalizeIndexText : trim ; espaces seuls → vide', () => {
  assert.equal(normalizeIndexText('  hello  '), 'hello');
  assert.equal(normalizeIndexText('   '), '');
  assert.equal(normalizeIndexText(null), '');
});

test('flag OFF : skip, jamais upsert — même avec envie validée', () => {
  const out = decideMemoryIndexAction({
    embeddingsOptIn: false,
    source: {
      type: 'envie',
      sourceId: 'e1',
      substance: 'cigarette',
      status: 'validee',
      texteValide: 'soirée stress',
    },
  });
  assert.equal(out.action, 'skip');
  assert.equal(out.reason, 'opt_in_off');
});

test('envie validée + texte + flag ON → upsert avec texte brut', () => {
  const out = decideMemoryIndexAction({
    embeddingsOptIn: true,
    source: {
      type: 'envie',
      sourceId: 'e1',
      substance: 'verre',
      status: 'validee',
      texteValide: '  apéro  ',
    },
  });
  assert.deepEqual(out, {
    action: 'upsert',
    sourceType: 'envie',
    sourceId: 'e1',
    substance: 'verre',
    text: 'apéro',
  });
});

test('envie non validée ou sans texte → delete (pas d’index)', () => {
  assert.equal(
    decideMemoryIndexAction({
      embeddingsOptIn: true,
      source: {
        type: 'envie',
        sourceId: 'e2',
        substance: 'cigarette',
        status: 'ouverte',
        texteValide: 'brouillon',
      },
    }).action,
    'delete',
  );
  assert.equal(
    decideMemoryIndexAction({
      embeddingsOptIn: true,
      source: {
        type: 'envie',
        sourceId: 'e3',
        substance: 'cigarette',
        status: 'validee',
        texteValide: '   ',
      },
    }).action,
    'delete',
  );
});

test('check-in : note non vide → upsert ; note vide / absente → delete', () => {
  assert.deepEqual(
    decideMemoryIndexAction({
      embeddingsOptIn: true,
      source: {
        type: 'checkin',
        sourceId: 'c1',
        substance: 'cigarette',
        note: '  soirée potes ',
      },
    }),
    {
      action: 'upsert',
      sourceType: 'checkin',
      sourceId: 'c1',
      substance: 'cigarette',
      text: 'soirée potes',
    },
  );
  assert.equal(
    decideMemoryIndexAction({
      embeddingsOptIn: true,
      source: {
        type: 'checkin',
        sourceId: 'c2',
        substance: 'cigarette',
        note: '  ',
      },
    }).action,
    'delete',
  );
  assert.equal(
    decideMemoryIndexAction({
      embeddingsOptIn: true,
      source: {
        type: 'checkin',
        sourceId: 'c3',
        substance: 'cigarette',
      },
    }).action,
    'delete',
  );
});

test('source deleted → delete même avec texte', () => {
  const out = decideMemoryIndexAction({
    embeddingsOptIn: true,
    source: {
      type: 'envie',
      sourceId: 'e9',
      substance: 'cigarette',
      status: 'validee',
      texteValide: 'encore là',
      deleted: true,
    },
  });
  assert.equal(out.action, 'delete');
  assert.equal(out.sourceId, 'e9');
  assert.equal(out.sourceType, 'envie');
});

test('rankSimilarMemories : même compte + substance ; exclut les autres', () => {
  const rows = [
    {
      userId: 'u1',
      substance: 'cigarette',
      sourceType: 'envie',
      sourceId: 'a',
      vector: [1, 0],
    },
    {
      userId: 'u1',
      substance: 'verre',
      sourceType: 'envie',
      sourceId: 'b',
      vector: [1, 0],
    },
    {
      userId: 'u2',
      substance: 'cigarette',
      sourceType: 'envie',
      sourceId: 'c',
      vector: [1, 0],
    },
    {
      userId: 'u1',
      substance: 'cigarette',
      sourceType: 'checkin',
      sourceId: 'd',
      vector: [0.9, 0.1],
    },
  ];
  const ranked = rankSimilarMemories({
    userId: 'u1',
    substance: 'cigarette',
    queryVector: [1, 0],
    rows,
    limit: 5,
  });
  assert.deepEqual(
    ranked.map((r) => r.sourceId),
    ['a', 'd'],
  );
  assert.ok(ranked[0].score >= ranked[1].score);
});

test('presentEmbeddingsOptIn : lit le booléen serveur, pas inventé', () => {
  assert.deepEqual(presentEmbeddingsOptIn({ embeddingsOptIn: true }), {
    embeddingsOptIn: true,
  });
  assert.deepEqual(presentEmbeddingsOptIn({ embeddingsOptIn: false }), {
    embeddingsOptIn: false,
  });
  assert.deepEqual(presentEmbeddingsOptIn({}), { embeddingsOptIn: false });
});

test('applyMemoryIndexDecision : flag skip ne touche pas les adaptateurs', async () => {
  let calls = 0;
  const adapters = {
    embed: async () => {
      calls += 1;
      return { ok: false, error: 'x', tokensIn: null, model: '', durationMs: 0 };
    },
    upsertVector: async () => {
      calls += 1;
    },
    deleteVector: async () => {
      calls += 1;
    },
    logEmbedding: async () => {
      calls += 1;
    },
  };
  const out = await applyMemoryIndexDecision(
    { action: 'skip', reason: 'opt_in_off' },
    adapters,
  );
  assert.equal(out.applied, 'skip');
  assert.equal(calls, 0);
});

test('applyMemoryIndexDecision : upsert embed OK → vecteur + log ; échec embed → log erreur sans vecteur', async () => {
  const upserts = [];
  const logs = [];
  const okAdapters = {
    embed: async (text) => ({
      ok: true,
      embedding: [0.1, 0.2],
      tokensIn: 3,
      model: 'text-embedding-3-small',
      durationMs: 12,
      _text: text,
    }),
    upsertVector: async (row) => {
      upserts.push(row);
    },
    deleteVector: async () => {},
    logEmbedding: async (row) => {
      logs.push(row);
    },
  };
  const decision = {
    action: 'upsert',
    sourceType: 'envie',
    sourceId: 'e1',
    substance: 'cigarette',
    text: 'stress',
  };
  const ok = await applyMemoryIndexDecision(decision, okAdapters);
  assert.equal(ok.applied, 'upsert');
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0].sourceId, 'e1');
  assert.equal(logs[0].status, 'ok');

  const failAdapters = {
    ...okAdapters,
    embed: async () => ({
      ok: false,
      error: 'provider_error',
      tokensIn: null,
      model: 'text-embedding-3-small',
      durationMs: 5,
    }),
    upsertVector: async () => {
      throw new Error('should not upsert');
    },
  };
  const fail = await applyMemoryIndexDecision(decision, failAdapters);
  assert.equal(fail.ok, false);
  assert.equal(logs.at(-1).status, 'provider_error');
});
