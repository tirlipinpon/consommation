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

/**
 * @param {{ allowedIds: string[], substance: string, mode?: string, texteEnvieValide: string }} input
 */
export function buildEnvieUserPrompt(input) {
  const allowed = Array.isArray(input.allowedIds) ? input.allowedIds : [];
  return [
    "Tu aides quelqu'un qui a une envie de consommer.",
    'Réponds UNIQUEMENT avec un JSON: {"ids":[...]} contenant 1 à 3 ids choisis STRICTEMENT dans cette liste:',
    JSON.stringify(allowed),
    `Substance: ${input.substance}`,
    input.mode ? `Mode: ${input.mode}` : '',
    `Texte envie: ${input.texteEnvieValide}`,
    "Pas de texte libre. Pas d'ids hors liste.",
  ]
    .filter(Boolean)
    .join('\n');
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
  user_template: 'buildEnvieUserPrompt',
};
