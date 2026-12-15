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

const DEFAULT_MIN_SCORE = 0.55;
const MAX_SIMILAR = 5;

const VERDICT_RANK = {
  aide: 3,
  un_peu: 2,
  pas_aujourdhui: 1,
};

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
 *   minScore?: number,
 *   excludeSourceId?: string | null,
 *   sourceTypes?: string[],
 * }} input
 */
export function rankSimilarMemories(input) {
  const limit = Math.min(
    MAX_SIMILAR,
    Math.max(1, Number(input.limit) || MAX_SIMILAR),
  );
  const minScore =
    input.minScore === undefined || input.minScore === null
      ? DEFAULT_MIN_SCORE
      : Number(input.minScore);
  const userId = String(input.userId);
  const substance = String(input.substance);
  const query = input.queryVector || [];
  const exclude = input.excludeSourceId
    ? String(input.excludeSourceId)
    : '';
  const allowedTypes = Array.isArray(input.sourceTypes) && input.sourceTypes.length
    ? new Set(input.sourceTypes.map(String))
    : new Set(['envie']);
  return (input.rows || [])
    .filter(
      (r) =>
        String(r.userId) === userId &&
        String(r.substance) === substance &&
        allowedTypes.has(String(r.sourceType)) &&
        (!exclude || String(r.sourceId) !== exclude),
    )
    .map((r) => ({
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      substance: r.substance,
      score: cosine(query, r.vector || []),
    }))
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/**
 * @typedef {{
 *   essaiId: string,
 *   actionId?: string | null,
 *   localDate?: string | null,
 *   updatedAt?: number,
 *   verdict?: string | null,
 * }} LinkedEssai
 */

/**
 * @param {LinkedEssai[]} essais
 * @returns {LinkedEssai | null}
 */
export function pickBestLinkedEssai(essais) {
  const list = Array.isArray(essais) ? essais : [];
  if (!list.length) return null;
  let best = null;
  let bestRank = -1;
  let bestUpdated = -Infinity;
  for (const e of list) {
    const verdict = e && e.verdict != null ? String(e.verdict) : '';
    const rank = VERDICT_RANK[verdict] || 0;
    const updated = Number(e?.updatedAt) || 0;
    if (
      rank > bestRank ||
      (rank === bestRank && updated >= bestUpdated)
    ) {
      best = e;
      bestRank = rank;
      bestUpdated = updated;
    }
  }
  return best;
}

/**
 * @param {{
 *   ranked: Array<{ sourceType: string, sourceId: string, substance: string, score: number }>,
 *   sourcesByKey: Record<string, { text?: string, envieLocalDate?: string | null, openedAt?: number | null }>,
 *   essaisByEnvieId: Record<string, LinkedEssai[]>,
 * }} input
 */
export function buildSimilarSituations(input) {
  const sources = input.sourcesByKey || {};
  const essaisByEnvie = input.essaisByEnvieId || {};
  return (input.ranked || []).map((r) => {
    const key = `${r.sourceType}:${r.sourceId}`;
    const src = sources[key] || {};
    const best =
      r.sourceType === 'envie'
        ? pickBestLinkedEssai(essaisByEnvie[r.sourceId] || [])
        : null;
    return {
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      substance: r.substance,
      score: r.score,
      text: String(src.text || ''),
      envieLocalDate: src.envieLocalDate || null,
      envieOpenedAt: src.openedAt ?? null,
      essaiLocalDate: best?.localDate || null,
      actionId: best?.actionId || null,
      verdict: best?.verdict || null,
      essais: (r.sourceType === 'envie' ? essaisByEnvie[r.sourceId] || [] : [])
        .filter((e) => e && e.verdict)
        .slice()
        .sort((a, b) => (Number(a.updatedAt) || 0) - (Number(b.updatedAt) || 0))
        .map((e) => ({
          actionId: e.actionId || null,
          verdict: e.verdict || null,
          localDate: e.localDate || null,
          updatedAt: Number(e.updatedAt) || 0,
        })),
    };
  });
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
