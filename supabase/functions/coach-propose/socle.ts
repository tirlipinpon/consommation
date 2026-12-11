/** Socle IA Edge — miroir de js/coach-ai-socle.js (ADR 0014 / CONSO-120). */

export const ENVIE_PROPOSE_FEATURE = "envie_propose";

const CHAT_RATES_PER_M: Record<string, { in: number; out: number }> = {
  "gpt-4o-mini": { in: 0.15, out: 0.6 },
  default: { in: 0.15, out: 0.6 },
};

export function buildEnvieUserPrompt(input: {
  allowedIds: string[];
  substance: string;
  mode?: string;
  texteEnvieValide: string;
}): string {
  return [
    "Tu aides quelqu'un qui a une envie de consommer.",
    'Réponds UNIQUEMENT avec un JSON: {"ids":[...]} contenant 1 à 3 ids choisis STRICTEMENT dans cette liste:',
    JSON.stringify(input.allowedIds || []),
    `Substance: ${input.substance}`,
    input.mode ? `Mode: ${input.mode}` : "",
    `Texte envie: ${input.texteEnvieValide}`,
    "Pas de texte libre. Pas d'ids hors liste.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function parseModelIdsJson(
  content: string,
): { ok: true; ids: string[] } | { ok: false; error: string } {
  let parsed: { ids?: unknown };
  try {
    parsed = JSON.parse(content || "{}");
  } catch {
    return { ok: false, error: "invalid_json" };
  }
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.ids)) {
    return { ok: false, error: "invalid_json" };
  }
  return { ok: true, ids: parsed.ids.map(String).filter(Boolean) };
}

export function estimateChatCostUsd(p: {
  model: string;
  tokensIn: number;
  tokensOut: number;
}): number {
  const rates = CHAT_RATES_PER_M[p.model] || CHAT_RATES_PER_M.default;
  const tin = Math.max(0, Number(p.tokensIn) || 0);
  const tout = Math.max(0, Number(p.tokensOut) || 0);
  return (tin / 1_000_000) * rates.in + (tout / 1_000_000) * rates.out;
}

export function shapeCallLogRow(input: {
  userId: string;
  featureKey: string;
  kind: string;
  model: string;
  promptVersion?: string | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  estimatedCostUsd?: number | null;
  durationMs?: number | null;
  status: string;
}): Record<string, unknown> {
  const tokensIn = input.tokensIn == null ? null : Number(input.tokensIn);
  const tokensOut = input.tokensOut == null ? null : Number(input.tokensOut);
  const model = String(input.model || "");
  const estimated =
    input.estimatedCostUsd != null
      ? Number(input.estimatedCostUsd)
      : estimateChatCostUsd({
        model,
        tokensIn: tokensIn || 0,
        tokensOut: tokensOut || 0,
      });
  return {
    user_id: String(input.userId || ""),
    feature_key: String(input.featureKey || ""),
    kind: String(input.kind || "generation"),
    model,
    prompt_version: input.promptVersion == null ? null : String(input.promptVersion),
    tokens_in: Number.isFinite(tokensIn as number) ? tokensIn : null,
    tokens_out: Number.isFinite(tokensOut as number) ? tokensOut : null,
    estimated_cost_usd: Number.isFinite(estimated) ? estimated : null,
    duration_ms: input.durationMs == null ? null : Number(input.durationMs),
    status: String(input.status || "unknown"),
  };
}

export type ResolvedFeature = {
  featureKey: string;
  kind: string;
  model: string;
  maxOutputTokens: number;
  timeoutMs: number;
  toolsAllowlist: string[];
  prompt: { version: string; systemText: string; userTemplate: string };
};

export function resolveFeatureConfig(input: {
  features: Array<Record<string, unknown>>;
  prompts: Array<Record<string, unknown>>;
  featureKey: string;
}): { ok: true; value: ResolvedFeature } | { ok: false; error: string } {
  const feature = (input.features || []).find(
    (f) => f.feature_key === input.featureKey && f.active === true,
  );
  if (!feature) return { ok: false, error: "feature_inactive_or_missing" };
  const version = feature.active_prompt_version as string | null;
  if (!version) return { ok: false, error: "prompt_version_missing" };
  const prompt = (input.prompts || []).find(
    (p) => p.feature_key === input.featureKey && p.version === version,
  );
  if (!prompt) return { ok: false, error: "prompt_not_found" };
  const tools = feature.tools_allowlist;
  return {
    ok: true,
    value: {
      featureKey: String(feature.feature_key),
      kind: String(feature.kind),
      model: String(feature.model),
      maxOutputTokens: Number(feature.max_output_tokens) || 256,
      timeoutMs: Number(feature.timeout_ms) || 20000,
      toolsAllowlist: Array.isArray(tools) ? tools.map(String) : [],
      prompt: {
        version: String(prompt.version),
        systemText: String(prompt.system_text),
        userTemplate: String(prompt.user_template),
      },
    },
  };
}

/** Fallback si tables absentes : même comportement qu’avant CONSO-120. */
export function fallbackEnvieFeature(modelFromEnv: string): ResolvedFeature {
  return {
    featureKey: ENVIE_PROPOSE_FEATURE,
    kind: "generation",
    model: modelFromEnv || "gpt-4o-mini",
    maxOutputTokens: 256,
    timeoutMs: 20000,
    toolsAllowlist: [],
    prompt: {
      version: "2026-12-11.v1",
      systemText: "Tu renvoies uniquement des IDs catalogue JSON.",
      userTemplate: "buildEnvieUserPrompt",
    },
  };
}
