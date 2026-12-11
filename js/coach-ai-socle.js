/**
 * Socle IA — logique pure (config, prompt Envies, journal sans PII).
 * ADR 0014 / CONSO-120. Miroir Edge dans supabase/functions/coach-propose/socle.ts
 */

export const ENVIE_PROPOSE_FEATURE = 'envie_propose';

/** Tarifs indicatifs USD / 1M tokens (estimation journal ; pas une facture). */
const CHAT_RATES_PER_M = {
  'gpt-4o-mini': { in: 0.15, out: 0.6 },
  default: { in: 0.15, out: 0.6 },
};

/** Template seed v1 (placeholders) — source de vérité du Prompt versionné user. */
export const ENVIE_USER_TEMPLATE_V1 = [
  "Tu aides quelqu'un qui a une envie de consommer.",
  'Réponds UNIQUEMENT avec un JSON: {"ids":[...]} contenant 1 à 3 ids choisis STRICTEMENT dans cette liste:',
  '{{allowed_ids}}',
  'Substance: {{substance}}',
  '{{mode_line}}',
  'Texte envie: {{texte_envie}}',
  "Pas de texte libre. Pas d'ids hors liste.",
].join('\n');

/**
 * @param {string} template
 * @param {{ allowedIds: string[], substance: string, mode?: string, texteEnvieValide: string }} input
 */
function applyPlaceholders(template, input) {
  const allowed = Array.isArray(input.allowedIds) ? input.allowedIds : [];
  const modeLine = input.mode ? `Mode: ${input.mode}` : '';
  return String(template)
    .replaceAll('{{allowed_ids}}', JSON.stringify(allowed))
    .replaceAll('{{substance}}', String(input.substance || ''))
    .replaceAll('{{mode_line}}', modeLine)
    .replaceAll('{{texte_envie}}', String(input.texteEnvieValide || ''))
    .split('\n')
    .filter((line) => line.trim() !== '')
    .join('\n');
}

/**
 * @param {{ allowedIds: string[], substance: string, mode?: string, texteEnvieValide: string }} input
 */
export function buildEnvieUserPrompt(input) {
  return applyPlaceholders(ENVIE_USER_TEMPLATE_V1, input);
}

/**
 * Rend un user_template versionné. Placeholders : {{allowed_ids}}, {{substance}},
 * {{mode_line}}, {{texte_envie}}. Legacy : template exact `buildEnvieUserPrompt`.
 * @param {string} template
 * @param {{ allowedIds: string[], substance: string, mode?: string, texteEnvieValide: string }} input
 */
export function renderUserTemplate(template, input) {
  const raw = String(template || '').trim();
  if (!raw || raw === 'buildEnvieUserPrompt') {
    return buildEnvieUserPrompt(input);
  }
  return applyPlaceholders(raw, input);
}

/**
 * Aucun outil hors allowlist (liste vide = aucun outil).
 * @param {string[]} requested
 * @param {string[]} allowlist
 */
export function assertToolsAllowed(requested, allowlist) {
  const allowed = new Set((allowlist || []).map(String));
  const bad = (requested || []).map(String).filter((t) => !allowed.has(t));
  if (bad.length) {
    return { ok: false, error: 'tool_not_allowlisted', rejected: bad };
  }
  return { ok: true };
}

/**
 * Runner embeddings distinct de la génération (CONSO-88 branchera l’appel provider).
 * Ne fait pas d’appel réseau : prépare le journal `kind: embedding`.
 * @param {{ userId: string, featureKey: string, model: string, status?: string, durationMs?: number|null, tokensIn?: number|null }} input
 */
export function shapeEmbeddingCallLog(input) {
  return shapeCallLogRow({
    userId: input.userId,
    featureKey: input.featureKey,
    kind: 'embedding',
    model: input.model,
    promptVersion: null,
    tokensIn: input.tokensIn ?? null,
    tokensOut: null,
    durationMs: input.durationMs ?? null,
    status: input.status || 'not_implemented',
  });
}

/**
 * @param {string} content
 * @returns {{ ok: true, ids: string[] } | { ok: false, error: string }}
 */
export function parseModelIdsJson(content) {
  let parsed;
  try {
    parsed = JSON.parse(content || '{}');
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.ids)) {
    return { ok: false, error: 'invalid_json' };
  }
  const ids = parsed.ids.map(String).filter(Boolean);
  return { ok: true, ids };
}

/**
 * Whitelist stricte des colonnes du Journal d’appels IA (aucune note / texteEnvie).
 * @param {Record<string, unknown>} input
 */
export function shapeCallLogRow(input) {
  const tokensIn = input.tokensIn == null ? null : Number(input.tokensIn);
  const tokensOut = input.tokensOut == null ? null : Number(input.tokensOut);
  const model = String(input.model || '');
  const estimated =
    input.estimatedCostUsd != null
      ? Number(input.estimatedCostUsd)
      : estimateChatCostUsd({
          model,
          tokensIn: tokensIn || 0,
          tokensOut: tokensOut || 0,
        });
  return {
    user_id: String(input.userId || ''),
    feature_key: String(input.featureKey || ''),
    kind: String(input.kind || 'generation'),
    model,
    prompt_version: input.promptVersion == null ? null : String(input.promptVersion),
    tokens_in: Number.isFinite(tokensIn) ? tokensIn : null,
    tokens_out: Number.isFinite(tokensOut) ? tokensOut : null,
    estimated_cost_usd: Number.isFinite(estimated) ? estimated : null,
    duration_ms: input.durationMs == null ? null : Number(input.durationMs),
    status: String(input.status || 'unknown'),
  };
}

/**
 * @param {{ model: string, tokensIn: number, tokensOut: number }} p
 */
export function estimateChatCostUsd(p) {
  const rates = CHAT_RATES_PER_M[p.model] || CHAT_RATES_PER_M.default;
  const tin = Math.max(0, Number(p.tokensIn) || 0);
  const tout = Math.max(0, Number(p.tokensOut) || 0);
  return (tin / 1_000_000) * rates.in + (tout / 1_000_000) * rates.out;
}

/**
 * @param {{ features: object[], prompts: object[], featureKey: string }} input
 */
export function resolveFeatureConfig(input) {
  const feature = (input.features || []).find(
    (f) => f.feature_key === input.featureKey && f.active === true,
  );
  if (!feature) {
    return { ok: false, error: 'feature_inactive_or_missing' };
  }
  const version = feature.active_prompt_version;
  if (!version) {
    return { ok: false, error: 'prompt_version_missing' };
  }
  const prompt = (input.prompts || []).find(
    (p) => p.feature_key === input.featureKey && p.version === version,
  );
  if (!prompt) {
    return { ok: false, error: 'prompt_not_found' };
  }
  return {
    ok: true,
    value: {
      featureKey: feature.feature_key,
      kind: feature.kind,
      model: feature.model,
      maxOutputTokens: feature.max_output_tokens,
      timeoutMs: feature.timeout_ms,
      toolsAllowlist: Array.isArray(feature.tools_allowlist)
        ? feature.tools_allowlist
        : [],
      prompt: {
        version: prompt.version,
        systemText: prompt.system_text,
        userTemplate: prompt.user_template,
      },
    },
  };
}

/** Contenu seed aligné sur le prompt historique coach-propose (v1). */
export const ENVIE_PROPOSE_PROMPT_V1 = {
  version: '2026-12-11.v1',
  system_text: 'Tu renvoies uniquement des IDs catalogue JSON.',
  user_template: ENVIE_USER_TEMPLATE_V1,
};

/** Hook doc pour CONSO-88 : changer le modèle embeddings ⇒ réindexer. */
export const EMBEDDING_REINDEX_HOOK =
  'On embedding model change: rebuild all vectors for the Compte (pgvector) before serving find_similar; log each batch as kind=embedding.';
