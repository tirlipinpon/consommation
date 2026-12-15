/**
 * Mémoire sémantique — décision d’indexation et ranking (seams purs, CONSO-88).
 */

/**
 * @param {unknown} text
 * @returns {string}
 */
export function normalizeIndexText(text) {
  return String(text ?? '').trim();
}

/**
 * @typedef {{
 *   type: 'envie' | 'checkin',
 *   sourceId: string,
 *   substance: string,
 *   status?: string,
 *   texteValide?: string | null,
 *   note?: string | null,
 *   deleted?: boolean,
 * }} MemoryIndexSource
 *
 * @typedef {{
 *   action: 'skip' | 'upsert' | 'delete',
 *   reason?: string,
 *   sourceType?: 'envie' | 'checkin',
 *   sourceId?: string,
 *   substance?: string,
 *   text?: string,
 * }} MemoryIndexDecision
 */

/**
 * @param {{ embeddingsOptIn: boolean, source: MemoryIndexSource }} input
 * @returns {MemoryIndexDecision}
 */
export function decideMemoryIndexAction(input) {
  const source = input.source || {};
  const sourceType = source.type === 'checkin' ? 'checkin' : 'envie';
  const sourceId = String(source.sourceId || '');
  const substance = String(source.substance || '');

  if (!input.embeddingsOptIn) {
    return { action: 'skip', reason: 'opt_in_off' };
  }

  if (source.deleted) {
    return { action: 'delete', sourceType, sourceId, substance };
  }

  let text = '';
  if (sourceType === 'envie') {
    if (source.status !== 'validee') {
      return { action: 'delete', sourceType, sourceId, substance };
    }
    text = normalizeIndexText(source.texteValide);
  } else {
    text = normalizeIndexText(source.note);
  }

  if (!text) {
    return { action: 'delete', sourceType, sourceId, substance };
  }

  return {
    action: 'upsert',
    sourceType,
    sourceId,
    substance,
    text,
  };
}

/**
 * Cosine similarity ; vecteurs déjà unitaires ou non.
 * @param {number[]} a
 * @param {number[]} b
 */
function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = Number(a[i]) || 0;
    const y = Number(b[i]) || 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * @param {{
 *   userId: string,
 *   substance: string,
 *   queryVector: number[],
 *   rows: Array<{
 *     userId: string,
 *     substance: string,
 *     sourceType: string,
 *     sourceId: string,
 *     vector: number[],
 *   }>,
 *   limit?: number,
 * }} input
 */
export function rankSimilarMemories(input) {
  const limit = Math.max(1, Number(input.limit) || 5);
  const userId = String(input.userId);
  const substance = String(input.substance);
  const query = input.queryVector || [];
  return (input.rows || [])
    .filter(
      (r) =>
        String(r.userId) === userId && String(r.substance) === substance,
    )
    .map((r) => ({
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      substance: r.substance,
      score: cosine(query, r.vector || []),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * @param {{ embeddingsOptIn?: boolean } | null | undefined} row
 */
export function presentEmbeddingsOptIn(row) {
  return { embeddingsOptIn: Boolean(row && row.embeddingsOptIn) };
}

/**
 * Applique une décision d’indexation via adaptateurs injectés (idempotent).
 * @param {MemoryIndexDecision} decision
 * @param {{
 *   embed: (text: string) => Promise<{ ok: true, embedding: number[], tokensIn: number|null, model: string, durationMs: number } | { ok: false, error: string, tokensIn: null, model: string, durationMs: number }>,
 *   upsertVector: (row: { sourceType: string, sourceId: string, substance: string, model: string, embedding: number[] }) => Promise<void>,
 *   deleteVector: (row: { sourceType: string, sourceId: string }) => Promise<void>,
 *   logEmbedding: (row: { status: string, tokensIn: number|null, durationMs: number, model: string }) => Promise<void>,
 * }} adapters
 */
export async function applyMemoryIndexDecision(decision, adapters) {
  if (!decision || decision.action === 'skip') {
    return { ok: true, applied: 'skip' };
  }
  if (decision.action === 'delete') {
    await adapters.deleteVector({
      sourceType: decision.sourceType,
      sourceId: decision.sourceId,
    });
    return { ok: true, applied: 'delete' };
  }
  if (decision.action !== 'upsert' || !decision.text) {
    return { ok: true, applied: 'skip' };
  }
  const embedded = await adapters.embed(decision.text);
  if (!embedded.ok) {
    await adapters.logEmbedding({
      status: embedded.error || 'provider_error',
      tokensIn: null,
      durationMs: embedded.durationMs || 0,
      model: embedded.model || '',
    });
    return { ok: false, error: embedded.error || 'provider_error' };
  }
  await adapters.upsertVector({
    sourceType: decision.sourceType,
    sourceId: decision.sourceId,
    substance: decision.substance,
    model: embedded.model,
    embedding: embedded.embedding,
  });
  await adapters.logEmbedding({
    status: 'ok',
    tokensIn: embedded.tokensIn,
    durationMs: embedded.durationMs,
    model: embedded.model,
  });
  return { ok: true, applied: 'upsert' };
}
