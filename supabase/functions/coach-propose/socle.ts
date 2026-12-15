/** Socle IA Edge — miroir de js/coach-ai-socle.js (ADR 0014 / CONSO-120). */

export const ENVIE_PROPOSE_FEATURE = "envie_propose";

export const MODEL_PRICING_FEATURE = "model_pricing";

export const OPENAI_CHAT_COMPLETIONS_URL =
  "https://api.openai.com/v1/chat/completions";

export const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";

export const MODEL_PRICING_SEARCH_DOMAINS = [
  "openai.com",
  "platform.openai.com",
  "deepseek.com",
  "api-docs.deepseek.com",
];

export const ENVIE_USER_TEMPLATE_V1 = [
  "Tu aides quelqu'un qui a une envie de consommer.",
  'Réponds UNIQUEMENT avec un JSON: {"ids":[...]} contenant 1 à 3 ids choisis STRICTEMENT dans cette liste:',
  "{{allowed_ids}}",
  "Substance: {{substance}}",
  "{{mode_line}}",
  "Texte envie: {{texte_envie}}",
  "Pas de texte libre. Pas d'ids hors liste.",
].join("\n");

/** Catalogue Tokens : chat/texte récents (OpenAI GPT-6 + DeepSeek). */
export const ACTIVE_RATE_CANDIDATE_MODELS = [
  "deepseek-flash",
  "deepseek-v4-pro",
  "gpt-6-luna",
  "gpt-6-sol",
  "gpt-6.1-sol",
  "gpt-6.1-terra",
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6.3-astra",
];

export const DEFAULT_PRODUCT_MODEL = "gpt-6-luna";

export function isOpenAiProductModel(model: string): boolean {
  const m = String(model || "").trim();
  if (!m || !ACTIVE_RATE_CANDIDATE_MODELS.includes(m)) return false;
  if (EXCLUDED_RATE_CANDIDATE_MODELS.includes(m)) return false;
  if (!/^gpt-6/i.test(m)) return false;
  if (/image|realtime|live|transcribe|whisper|cyber|rosalind|healthcare/i.test(m)) {
    return false;
  }
  return true;
}

export function openAiChatReasoningEffort(model: string): "none" | "low" {
  const m = String(model || "");
  if (/luna|terra/i.test(m)) return "none";
  return "low";
}

/** Exclus du sélecteur Tokens même s’ils restent en base / features. */
export const EXCLUDED_RATE_CANDIDATE_MODELS = [
  "deepseek-chat",
  "deepseek-reasoner",
  "deepseek-v4-flash",
  "deepseek-v4-flash-vision-exp",
  "gpt-4o",
  "gpt-4o-2024-08-06",
  "gpt-4o-2024-11-20",
  "gpt-4o-mini",
  "gpt-4o-mini-2024-07-18",
  "gpt-4.1",
  "gpt-4.1-2025-04-14",
  "gpt-4.1-mini",
  "gpt-4.1-mini-2025-04-14",
];

export function buildRateCandidateModels(input: {
  fromFeatures?: string[];
  fromRates?: string[];
} = {}): string[] {
  const excluded = new Set(EXCLUDED_RATE_CANDIDATE_MODELS.map(String));
  const merged = new Set([
    ...ACTIVE_RATE_CANDIDATE_MODELS,
    ...(input.fromFeatures || []).map(String),
    ...(input.fromRates || []).map(String),
  ]);
  return [...merged]
    .map((m) => String(m || "").trim())
    .filter((m) => m && !excluded.has(m))
    .sort((a, b) => a.localeCompare(b, "fr"));
}

const CHAT_RATES_PER_M: Record<string, { in: number; out: number }> = {
  "gpt-6-luna": { in: 0.1, out: 0.5 },
  "gpt-6-sol": { in: 2, out: 10 },
  "gpt-6.1-sol": { in: 2, out: 10 },
  "gpt-6.1-terra": { in: 1, out: 5 },
  "gpt-6.2-astra": { in: 8, out: 40 },
  "gpt-6.2-sol": { in: 2, out: 10 },
  "gpt-6.3-astra": { in: 8, out: 40 },
  "gpt-4o-mini": { in: 0.15, out: 0.6 },
  "deepseek-flash": { in: 0.15, out: 0.6 },
  "deepseek-v4-pro": { in: 0.66, out: 1.98 },
  default: { in: 0.1, out: 0.5 },
};

export const MODEL_PRICE_ABSURD_MIN_USD = 0.001;

export const MODEL_PRICE_ABSURD_MAX_USD = 1000;

function applyPlaceholders(
  template: string,
  input: {
    allowedIds: string[];
    substance: string;
    mode?: string;
    texteEnvieValide: string;
  },
): string {
  const allowed = Array.isArray(input.allowedIds) ? input.allowedIds : [];
  const modeLine = input.mode ? `Mode: ${input.mode}` : "";
  return String(template)
    .replaceAll("{{allowed_ids}}", JSON.stringify(allowed))
    .replaceAll("{{substance}}", String(input.substance || ""))
    .replaceAll("{{mode_line}}", modeLine)
    .replaceAll("{{texte_envie}}", String(input.texteEnvieValide || ""))
    .split("\n")
    .filter((line) => line.trim() !== "")
    .join("\n");
}

export function buildEnvieUserPrompt(input: {
  allowedIds: string[];
  substance: string;
  mode?: string;
  texteEnvieValide: string;
}): string {
  return applyPlaceholders(ENVIE_USER_TEMPLATE_V1, input);
}

export function renderUserTemplate(
  template: string,
  input: {
    allowedIds: string[];
    substance: string;
    mode?: string;
    texteEnvieValide: string;
  },
): string {
  const raw = String(template || "").trim();
  if (!raw || raw === "buildEnvieUserPrompt") {
    return buildEnvieUserPrompt(input);
  }
  return applyPlaceholders(raw, input);
}

export function assertToolsAllowed(
  requested: string[],
  allowlist: string[],
): { ok: true } | { ok: false; error: string; rejected: string[] } {
  const allowed = new Set((allowlist || []).map(String));
  const bad = (requested || []).map(String).filter((t) => !allowed.has(t));
  if (bad.length) {
    return { ok: false, error: "tool_not_allowlisted", rejected: bad };
  }
  return { ok: true };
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

export function parseModelPricingJson(
  content: string,
):
  | { ok: true; inPerMillionUsd: number; outPerMillionUsd: number }
  | { ok: false; error: string } {
  let parsed: {
    verified?: unknown;
    in_per_million_usd?: unknown;
    out_per_million_usd?: unknown;
  };
  try {
    parsed = JSON.parse(content || "{}");
  } catch {
    return { ok: false, error: "invalid_json" };
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "invalid_json" };
  }
  if (parsed.verified !== true) {
    return { ok: false, error: "unverified" };
  }
  const inn = Number(parsed.in_per_million_usd);
  const out = Number(parsed.out_per_million_usd);
  if (!Number.isFinite(inn) || !Number.isFinite(out) || inn < 0 || out < 0) {
    return { ok: false, error: "invalid_json" };
  }
  if (
    inn < MODEL_PRICE_ABSURD_MIN_USD ||
    out < MODEL_PRICE_ABSURD_MIN_USD ||
    inn > MODEL_PRICE_ABSURD_MAX_USD ||
    out > MODEL_PRICE_ABSURD_MAX_USD
  ) {
    return { ok: false, error: "absurd_price" };
  }
  return { ok: true, inPerMillionUsd: inn, outPerMillionUsd: out };
}

export function bootstrapChatRates(model: string): { in: number; out: number } {
  return CHAT_RATES_PER_M[model] || CHAT_RATES_PER_M.default;
}

export function resolveChatRates(
  model: string,
  stored: { in: number; out: number } | null | undefined,
): { in: number; out: number; source: "stored" | "bootstrap" } {
  if (
    stored &&
    Number.isFinite(Number(stored.in)) &&
    Number.isFinite(Number(stored.out))
  ) {
    return { in: Number(stored.in), out: Number(stored.out), source: "stored" };
  }
  const boot = bootstrapChatRates(model);
  return { in: boot.in, out: boot.out, source: "bootstrap" };
}

export function needsLazyModelPricing(
  stored: { in: number; out: number } | null | undefined,
): boolean {
  return stored == null;
}

export function utcRateDate(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function renderModelPricingUserTemplate(
  template: string,
  model: string,
): string {
  return String(template || "").replaceAll("{{model}}", String(model || ""));
}

export function sortModelRateRows<
  T extends {
    model: string;
    inPerMillionUsd: number;
    outPerMillionUsd: number;
    rateDate: string;
  },
>(
  rows: T[],
  key: "model" | "inPerMillionUsd" | "outPerMillionUsd" | "rateDate",
  dir: "asc" | "desc",
): T[] {
  const mul = dir === "asc" ? 1 : -1;
  return [...(rows || [])].sort((a, b) => {
    let cmp = 0;
    if (key === "model" || key === "rateDate") {
      cmp = String(a[key] || "").localeCompare(String(b[key] || ""), "fr");
    } else {
      cmp = Number(a[key]) - Number(b[key]);
    }
    return cmp * mul;
  });
}

export type OpenAiChatResult =
  | {
    ok: true;
    content: string;
    tokensIn: number | null;
    tokensOut: number | null;
    model: string;
    durationMs: number;
  }
  | {
    ok: false;
    error: "missing_api_key" | "timeout" | "provider_error";
    detail?: string;
    tokensIn: null;
    tokensOut: null;
    model: string;
    durationMs: number;
  };

/** Runner OpenAI partagé — même contrat que js/coach-ai-socle.js. */
export async function runOpenAiChatCompletion(input: {
  apiKey: string;
  model: string;
  messages: Array<{ role: string; content: string }>;
  maxOutputTokens: number;
  timeoutMs: number;
  temperature?: number;
  fetchImpl?: typeof fetch;
}): Promise<OpenAiChatResult> {
  const model = String(input.model || "");
  const apiKey = String(input.apiKey || "").trim();
  const started = Date.now();
  if (!apiKey) {
    return {
      ok: false,
      error: "missing_api_key",
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs: 0,
    };
  }

  const fetchFn = input.fetchImpl || fetch;
  const timeoutMs = Math.max(1, Number(input.timeoutMs) || 20000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const maxOut = Math.max(1, Number(input.maxOutputTokens) || 256);
  const body: Record<string, unknown> = {
    model,
    response_format: { type: "json_object" },
    messages: Array.isArray(input.messages) ? input.messages : [],
  };
  if (/^gpt-6/i.test(model)) {
    body.max_completion_tokens = maxOut;
    body.reasoning_effort = openAiChatReasoningEffort(model);
  } else {
    body.temperature =
      input.temperature == null ? 0.2 : Number(input.temperature);
    body.max_tokens = maxOut;
  }

  let resp: Response;
  try {
    resp = await fetchFn(OPENAI_CHAT_COMPLETIONS_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    clearTimeout(timer);
    const durationMs = Date.now() - started;
    const aborted = err instanceof DOMException && err.name === "AbortError";
    return {
      ok: false,
      error: aborted ? "timeout" : "provider_error",
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }
  clearTimeout(timer);
  const durationMs = Date.now() - started;

  if (!resp.ok) {
    try {
      await resp.text();
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      error: "provider_error",
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }

  let data: {
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    choices?: Array<{ message?: { content?: string } }>;
  };
  try {
    data = await resp.json();
  } catch {
    return {
      ok: false,
      error: "provider_error",
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }
  const usage = data?.usage || {};
  const tokensIn = usage.prompt_tokens != null ? Number(usage.prompt_tokens) : null;
  const tokensOut =
    usage.completion_tokens != null ? Number(usage.completion_tokens) : null;
  const content = data?.choices?.[0]?.message?.content || "";
  return {
    ok: true,
    content: String(content),
    tokensIn: Number.isFinite(tokensIn as number) ? tokensIn : null,
    tokensOut: Number.isFinite(tokensOut as number) ? tokensOut : null,
    model,
    durationMs,
  };
}

export function extractResponsesOutputText(data: Record<string, unknown>): string {
  if (!data || typeof data !== "object") return "";
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text;
  }
  const parts: string[] = [];
  const output = Array.isArray(data.output) ? data.output : [];
  for (const item of output) {
    const row = item as { type?: string; content?: Array<{ type?: string; text?: string }> };
    if (!row || row.type !== "message" || !Array.isArray(row.content)) continue;
    for (const part of row.content) {
      if (part && part.type === "output_text" && part.text) {
        parts.push(String(part.text));
      }
    }
  }
  return parts.join("");
}

export function buildPricingLookupInput(
  messages: Array<{ role: string; content: string }>,
): string {
  const rows = Array.isArray(messages) ? messages : [];
  const system = rows
    .filter((m) => m && m.role === "system")
    .map((m) => String(m.content || ""))
    .join("\n")
    .trim();
  const user = rows
    .filter((m) => m && m.role === "user")
    .map((m) => String(m.content || ""))
    .join("\n")
    .trim();
  return [system, user].filter(Boolean).join("\n\n");
}

export function extractJsonObjectText(content: string): string {
  const raw = String(content || "").trim();
  if (!raw) return raw;
  if (raw.startsWith("{")) return raw;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) return raw.slice(start, end + 1);
  return raw;
}

/** Runner model_pricing : Responses API + web_search (vérif publique). */
export async function runOpenAiPricingLookup(input: {
  apiKey: string;
  model: string;
  messages: Array<{ role: string; content: string }>;
  maxOutputTokens: number;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}): Promise<OpenAiChatResult> {
  const model = String(input.model || "");
  const apiKey = String(input.apiKey || "").trim();
  const started = Date.now();
  if (!apiKey) {
    return {
      ok: false,
      error: "missing_api_key",
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs: 0,
    };
  }

  const fetchFn = input.fetchImpl || fetch;
  const timeoutMs = Math.max(1, Number(input.timeoutMs) || 60000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const lookupInput = buildPricingLookupInput(input.messages);
  const body: Record<string, unknown> = {
    model,
    max_output_tokens: Math.max(1, Number(input.maxOutputTokens) || 256),
    tools: [
      {
        type: "web_search",
        filters: { allowed_domains: [...MODEL_PRICING_SEARCH_DOMAINS] },
      },
    ],
    tool_choice: "auto",
    input: lookupInput,
  };
  if (/^gpt-6/i.test(model)) {
    body.reasoning = { effort: openAiChatReasoningEffort(model) };
  } else {
    body.temperature = 0;
  }

  let resp: Response;
  try {
    resp = await fetchFn(OPENAI_RESPONSES_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    clearTimeout(timer);
    const durationMs = Date.now() - started;
    const aborted = err instanceof DOMException && err.name === "AbortError";
    return {
      ok: false,
      error: aborted ? "timeout" : "provider_error",
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }
  clearTimeout(timer);
  const durationMs = Date.now() - started;

  if (!resp.ok) {
    let detail = "";
    try {
      const raw = await resp.text();
      detail = String(raw || "").slice(0, 400);
      try {
        const errJson = JSON.parse(raw) as {
          error?: { message?: string };
          message?: string;
        };
        detail = String(errJson?.error?.message || errJson?.message || detail);
      } catch {
        /* keep raw slice */
      }
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      error: "provider_error",
      detail: detail || undefined,
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }

  let data: Record<string, unknown>;
  try {
    data = await resp.json();
  } catch {
    return {
      ok: false,
      error: "provider_error",
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }
  const usage = (data?.usage || {}) as {
    input_tokens?: number;
    output_tokens?: number;
    prompt_tokens?: number;
    completion_tokens?: number;
  };
  const tokensIn =
    usage.input_tokens != null
      ? Number(usage.input_tokens)
      : usage.prompt_tokens != null
      ? Number(usage.prompt_tokens)
      : null;
  const tokensOut =
    usage.output_tokens != null
      ? Number(usage.output_tokens)
      : usage.completion_tokens != null
      ? Number(usage.completion_tokens)
      : null;
  const content = extractJsonObjectText(extractResponsesOutputText(data));
  return {
    ok: true,
    content: String(content),
    tokensIn: Number.isFinite(tokensIn as number) ? tokensIn : null,
    tokensOut: Number.isFinite(tokensOut as number) ? tokensOut : null,
    model,
    durationMs,
  };
}

export function estimateChatCostUsd(p: {
  model: string;
  tokensIn: number;
  tokensOut: number;
  rates?: { in: number; out: number } | null;
}): number {
  const rates = p.rates
    ? { in: Number(p.rates.in), out: Number(p.rates.out) }
    : bootstrapChatRates(p.model);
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
  rates?: { in: number; out: number } | null;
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
        rates: input.rates || null,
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

/** Runner embeddings (stub) — distinct de la génération. */
export function shapeEmbeddingCallLog(input: {
  userId: string;
  featureKey: string;
  model: string;
  status?: string;
  durationMs?: number | null;
  tokensIn?: number | null;
}): Record<string, unknown> {
  return shapeCallLogRow({
    userId: input.userId,
    featureKey: input.featureKey,
    kind: "embedding",
    model: input.model,
    promptVersion: null,
    tokensIn: input.tokensIn ?? null,
    tokensOut: null,
    durationMs: input.durationMs ?? null,
    status: input.status || "not_implemented",
  });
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
      userTemplate: ENVIE_USER_TEMPLATE_V1,
    },
  };
}
