/**
 * Socle IA — logique pure (config, prompt Envies, journal sans PII).
 * ADR 0014 / CONSO-120. Miroir Edge dans supabase/functions/coach-propose/socle.ts
 */

export const ENVIE_PROPOSE_FEATURE = 'envie_propose';

/** Fonctionnalité IA : demande de tarif public (USD / 1M tokens) — hors quotas produit. */
export const MODEL_PRICING_FEATURE = 'model_pricing';

export const OPENAI_CHAT_COMPLETIONS_URL =
  'https://api.openai.com/v1/chat/completions';

/** Embeddings API — runner mémoire sémantique (CONSO-88). */
export const OPENAI_EMBEDDINGS_URL = 'https://api.openai.com/v1/embeddings';

/** Responses API — lookup tarif avec web_search (model_pricing). */
export const OPENAI_RESPONSES_URL = 'https://api.openai.com/v1/responses';

export const MEMOIRE_EMBEDDING_FEATURE = 'memoire_embedding';

/** Dimensions défaut text-embedding-3-small. */
export const MEMOIRE_EMBEDDING_DIMENSIONS = 1536;

/** Domaines pricing officiels pour la vérif web (model_pricing). */
export const MODEL_PRICING_SEARCH_DOMAINS = [
  'openai.com',
  'platform.openai.com',
  'deepseek.com',
  'api-docs.deepseek.com',
];

/**
 * Catalogue Tokens : modèles chat/texte récents encore vendus.
 * OpenAI : famille GPT-6 (docs models, déc. 2026). Hors image / realtime / TTS.
 * DeepSeek : flash + v4-pro (pricing officiel).
 */
export const ACTIVE_RATE_CANDIDATE_MODELS = [
  'deepseek-flash',
  'deepseek-v4-pro',
  'gpt-6-luna',
  'gpt-6-sol',
  'gpt-6.1-sol',
  'gpt-6.1-terra',
  'gpt-6.2-astra',
  'gpt-6.2-sol',
  'gpt-6.3-astra',
];

/** Modèle produit par défaut (Envies) — OpenAI vivant, runner Chat Completions. */
export const DEFAULT_PRODUCT_MODEL = 'gpt-6-luna';

/**
 * Modèle utilisable comme défaut Envies (runner OpenAI chat texte).
 * @param {string} model
 */
export function isOpenAiProductModel(model) {
  const m = String(model || '').trim();
  if (!m || !ACTIVE_RATE_CANDIDATE_MODELS.includes(m)) return false;
  if (EXCLUDED_RATE_CANDIDATE_MODELS.includes(m)) return false;
  if (!/^gpt-6/i.test(m)) return false;
  if (/image|realtime|live|transcribe|whisper|cyber|rosalind|healthcare/i.test(m)) {
    return false;
  }
  return true;
}

/**
 * Effort reasoning Chat Completions pour gpt-6*.
 * Sol/Astra récents refusent `none` → `low`.
 * @param {string} model
 */
export function openAiChatReasoningEffort(model) {
  const m = String(model || '');
  if (/luna|terra/i.test(m)) return 'none';
  return 'low';
}

/** Exclus du sélecteur Tokens même s’ils restent en base / features. */
export const EXCLUDED_RATE_CANDIDATE_MODELS = [
  'deepseek-chat',
  'deepseek-reasoner',
  'deepseek-v4-flash',
  'deepseek-v4-flash-vision-exp',
  'gpt-4o',
  'gpt-4o-2024-08-06',
  'gpt-4o-2024-11-20',
  'gpt-4o-mini',
  'gpt-4o-mini-2024-07-18',
  'gpt-4.1',
  'gpt-4.1-2025-04-14',
  'gpt-4.1-mini',
  'gpt-4.1-mini-2025-04-14',
];

/**
 * Liste Tokens = candidats actifs + features/rates, sans les exclus.
 * @param {{ fromFeatures?: string[], fromRates?: string[] }} input
 * @returns {string[]}
 */
export function buildRateCandidateModels(input = {}) {
  const excluded = new Set(EXCLUDED_RATE_CANDIDATE_MODELS.map(String));
  const merged = new Set([
    ...ACTIVE_RATE_CANDIDATE_MODELS,
    ...(input.fromFeatures || []).map(String),
    ...(input.fromRates || []).map(String),
  ]);
  return [...merged]
    .map((m) => String(m || '').trim())
    .filter((m) => m && !excluded.has(m))
    .sort((a, b) => a.localeCompare(b, 'fr'));
}

/** Tarifs indicatifs USD / 1M tokens (estimation journal ; pas une facture). Bootstrap seulement. */
const CHAT_RATES_PER_M = {
  'gpt-6-luna': { in: 0.1, out: 0.5 },
  'gpt-6-sol': { in: 2, out: 10 },
  'gpt-6.1-sol': { in: 2, out: 10 },
  'gpt-6.1-terra': { in: 1, out: 5 },
  'gpt-6.2-astra': { in: 8, out: 40 },
  'gpt-6.2-sol': { in: 2, out: 10 },
  'gpt-6.3-astra': { in: 8, out: 40 },
  'gpt-4o-mini': { in: 0.15, out: 0.6 },
  'deepseek-flash': { in: 0.15, out: 0.6 },
  'deepseek-v4-pro': { in: 0.66, out: 1.98 },
  default: { in: 0.1, out: 0.5 },
};

/** Au-dessous : réponse model_pricing refusée (anti-invention type 0.0001). */
export const MODEL_PRICE_ABSURD_MIN_USD = 0.001;

/** Au-delà : réponse model_pricing refusée (ADR 0022). */
export const MODEL_PRICE_ABSURD_MAX_USD = 1000;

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
 * Journal `kind: embedding` (sans prompt_version ni PII).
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
    status: input.status || 'unknown',
  });
}

/**
 * Runner embeddings OpenAI (Mémoire sémantique). Pas de texte renvoyé hors vecteur.
 * @param {{
 *   apiKey: string,
 *   model: string,
 *   input: string,
 *   dimensions?: number,
 *   timeoutMs?: number,
 *   fetchImpl?: typeof fetch,
 * }} input
 * @returns {Promise<
 *   | { ok: true, embedding: number[], tokensIn: number|null, model: string, durationMs: number }
 *   | { ok: false, error: 'missing_api_key'|'timeout'|'provider_error'|'empty_input', tokensIn: null, model: string, durationMs: number }
 * >}
 */
export async function runOpenAiEmbedding(input) {
  const model = String(input.model || '');
  const apiKey = String(input.apiKey || '').trim();
  const text = String(input.input || '');
  const started = Date.now();
  if (!text.trim()) {
    return {
      ok: false,
      error: 'empty_input',
      tokensIn: null,
      model,
      durationMs: 0,
    };
  }
  if (!apiKey) {
    return {
      ok: false,
      error: 'missing_api_key',
      tokensIn: null,
      model,
      durationMs: 0,
    };
  }

  const fetchFn = input.fetchImpl || globalThis.fetch;
  const timeoutMs = Math.max(1, Number(input.timeoutMs) || 20000);
  const dimensions =
    Number(input.dimensions) > 0
      ? Number(input.dimensions)
      : MEMOIRE_EMBEDDING_DIMENSIONS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let resp;
  try {
    resp = await fetchFn(OPENAI_EMBEDDINGS_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: text,
        encoding_format: 'float',
        dimensions,
      }),
    });
  } catch (err) {
    clearTimeout(timer);
    const durationMs = Date.now() - started;
    const aborted =
      (err && (err.name === 'AbortError' || err.code === 20)) ||
      (typeof DOMException !== 'undefined' &&
        err instanceof DOMException &&
        err.name === 'AbortError');
    return {
      ok: false,
      error: aborted ? 'timeout' : 'provider_error',
      tokensIn: null,
      model,
      durationMs,
    };
  }
  clearTimeout(timer);
  const durationMs = Date.now() - started;

  if (!resp || !resp.ok) {
    try {
      if (resp && typeof resp.text === 'function') await resp.text();
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      error: 'provider_error',
      tokensIn: null,
      model,
      durationMs,
    };
  }

  let data = {};
  try {
    data = await resp.json();
  } catch {
    return {
      ok: false,
      error: 'provider_error',
      tokensIn: null,
      model,
      durationMs,
    };
  }
  const embedding = data?.data?.[0]?.embedding;
  if (!Array.isArray(embedding) || !embedding.length) {
    return {
      ok: false,
      error: 'provider_error',
      tokensIn: null,
      model,
      durationMs,
    };
  }
  const usage = data?.usage || {};
  const tokensIn =
    usage.prompt_tokens != null
      ? Number(usage.prompt_tokens)
      : usage.total_tokens != null
        ? Number(usage.total_tokens)
        : null;
  return {
    ok: true,
    embedding: embedding.map((n) => Number(n) || 0),
    tokensIn: Number.isFinite(tokensIn) ? tokensIn : null,
    model,
    durationMs,
  };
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
 * Réponse attendue de model_pricing : verified + deux prix USD / 1M tokens.
 * Si non vérifié → refuse (ne jamais inventer).
 * @param {string} content
 * @returns {{ ok: true, inPerMillionUsd: number, outPerMillionUsd: number } | { ok: false, error: string }}
 */
export function parseModelPricingJson(content) {
  let parsed;
  try {
    parsed = JSON.parse(content || '{}');
  } catch {
    return { ok: false, error: 'invalid_json' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'invalid_json' };
  }
  if (parsed.verified === false) {
    return { ok: false, error: 'unverified' };
  }
  if (parsed.verified !== true) {
    return { ok: false, error: 'unverified' };
  }
  const inn = Number(parsed.in_per_million_usd);
  const out = Number(parsed.out_per_million_usd);
  if (!Number.isFinite(inn) || !Number.isFinite(out) || inn < 0 || out < 0) {
    return { ok: false, error: 'invalid_json' };
  }
  if (
    inn < MODEL_PRICE_ABSURD_MIN_USD ||
    out < MODEL_PRICE_ABSURD_MIN_USD ||
    inn > MODEL_PRICE_ABSURD_MAX_USD ||
    out > MODEL_PRICE_ABSURD_MAX_USD
  ) {
    return { ok: false, error: 'absurd_price' };
  }
  return { ok: true, inPerMillionUsd: inn, outPerMillionUsd: out };
}

/**
 * @param {string} model
 * @returns {{ in: number, out: number }}
 */
export function bootstrapChatRates(model) {
  return CHAT_RATES_PER_M[model] || CHAT_RATES_PER_M.default;
}

/**
 * @param {string} model
 * @param {{ in: number, out: number } | null | undefined} stored
 */
export function resolveChatRates(model, stored) {
  if (
    stored &&
    Number.isFinite(Number(stored.in)) &&
    Number.isFinite(Number(stored.out))
  ) {
    return { in: Number(stored.in), out: Number(stored.out), source: 'stored' };
  }
  const boot = bootstrapChatRates(model);
  return { in: boot.in, out: boot.out, source: 'bootstrap' };
}

/**
 * Filet lazy : uniquement s’il n’existe aucune ligne Tarif modèle.
 * @param {{ in: number, out: number } | null | undefined} stored
 */
export function needsLazyModelPricing(stored) {
  return stored == null;
}

/**
 * @param {Date} [d]
 */
export function utcRateDate(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

/**
 * @param {string} template
 * @param {string} model
 */
export function renderModelPricingUserTemplate(template, model) {
  return String(template || '').replaceAll('{{model}}', String(model || ''));
}

/**
 * @param {Array<{ model: string, inPerMillionUsd: number, outPerMillionUsd: number, rateDate: string }>} rows
 * @param {'model'|'inPerMillionUsd'|'outPerMillionUsd'|'rateDate'} key
 * @param {'asc'|'desc'} dir
 */
export function sortModelRateRows(rows, key, dir) {
  const mul = dir === 'asc' ? 1 : -1;
  return [...(rows || [])].sort((a, b) => {
    let cmp = 0;
    if (key === 'model' || key === 'rateDate') {
      cmp = String(a[key] || '').localeCompare(String(b[key] || ''), 'fr');
    } else {
      cmp = Number(a[key]) - Number(b[key]);
    }
    return cmp * mul;
  });
}

/**
 * Runner OpenAI partagé (génération chat JSON). `fetchImpl` injectable pour tests.
 * @param {{
 *   apiKey: string,
 *   model: string,
 *   messages: Array<{ role: string, content: string }>,
 *   maxOutputTokens: number,
 *   timeoutMs: number,
 *   temperature?: number,
 *   fetchImpl?: typeof fetch,
 * }} input
 * @returns {Promise<
 *   | { ok: true, content: string, tokensIn: number|null, tokensOut: number|null, model: string, durationMs: number }
 *   | { ok: false, error: 'missing_api_key'|'timeout'|'provider_error', tokensIn: null, tokensOut: null, model: string, durationMs: number }
 * >}
 */
export async function runOpenAiChatCompletion(input) {
  const model = String(input.model || '');
  const apiKey = String(input.apiKey || '').trim();
  const started = Date.now();
  if (!apiKey) {
    return {
      ok: false,
      error: 'missing_api_key',
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs: 0,
    };
  }

  const fetchFn = input.fetchImpl || globalThis.fetch;
  const timeoutMs = Math.max(1, Number(input.timeoutMs) || 20000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const maxOut = Math.max(1, Number(input.maxOutputTokens) || 256);
  const body = {
    model,
    response_format: { type: 'json_object' },
    messages: Array.isArray(input.messages) ? input.messages : [],
  };
  if (/^gpt-6/i.test(model)) {
    // gpt-6* : max_completion_tokens ; effort selon modèle (Sol/Astra ≠ none).
    body.max_completion_tokens = maxOut;
    body.reasoning_effort = openAiChatReasoningEffort(model);
  } else {
    body.temperature =
      input.temperature == null ? 0.2 : Number(input.temperature);
    body.max_tokens = maxOut;
  }

  let resp;
  try {
    resp = await fetchFn(OPENAI_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    clearTimeout(timer);
    const durationMs = Date.now() - started;
    const aborted =
      (err && (err.name === 'AbortError' || err.code === 20)) ||
      (typeof DOMException !== 'undefined' &&
        err instanceof DOMException &&
        err.name === 'AbortError');
    return {
      ok: false,
      error: aborted ? 'timeout' : 'provider_error',
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }
  clearTimeout(timer);
  const durationMs = Date.now() - started;

  if (!resp || !resp.ok) {
    try {
      if (resp && typeof resp.text === 'function') await resp.text();
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      error: 'provider_error',
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }

  let data = {};
  try {
    data = await resp.json();
  } catch {
    return {
      ok: false,
      error: 'provider_error',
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
  const content = data?.choices?.[0]?.message?.content || '';
  return {
    ok: true,
    content: String(content),
    tokensIn: Number.isFinite(tokensIn) ? tokensIn : null,
    tokensOut: Number.isFinite(tokensOut) ? tokensOut : null,
    model,
    durationMs,
  };
}

/**
 * Extrait le texte JSON d’une réponse Responses API.
 * @param {Record<string, unknown>} data
 */
export function extractResponsesOutputText(data) {
  if (!data || typeof data !== 'object') return '';
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }
  const parts = [];
  const output = Array.isArray(data.output) ? data.output : [];
  for (const item of output) {
    if (!item || item.type !== 'message' || !Array.isArray(item.content)) continue;
    for (const part of item.content) {
      if (part && part.type === 'output_text' && part.text) {
        parts.push(String(part.text));
      }
    }
  }
  return parts.join('');
}

/**
 * Assemble system+user en une entrée Responses (web_search + JSON dans le prompt).
 * @param {Array<{ role: string, content: string }>} messages
 */
export function buildPricingLookupInput(messages) {
  const rows = Array.isArray(messages) ? messages : [];
  const system = rows
    .filter((m) => m && m.role === 'system')
    .map((m) => String(m.content || ''))
    .join('\n')
    .trim();
  const user = rows
    .filter((m) => m && m.role === 'user')
    .map((m) => String(m.content || ''))
    .join('\n')
    .trim();
  return [system, user].filter(Boolean).join('\n\n');
}

/**
 * Si la réponse contient du texte autour du JSON, isole le premier objet.
 * @param {string} content
 */
export function extractJsonObjectText(content) {
  const raw = String(content || '').trim();
  if (!raw) return raw;
  if (raw.startsWith('{')) return raw;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) return raw.slice(start, end + 1);
  return raw;
}

/**
 * Runner model_pricing : Responses API + web_search (vérif publique, pas d’invention).
 * Même contrat de résultat que runOpenAiChatCompletion (+ detail optionnel en erreur).
 * @param {{
 *   apiKey: string,
 *   model: string,
 *   messages: Array<{ role: string, content: string }>,
 *   maxOutputTokens: number,
 *   timeoutMs: number,
 *   fetchImpl?: typeof fetch,
 * }} input
 */
export async function runOpenAiPricingLookup(input) {
  const model = String(input.model || '');
  const apiKey = String(input.apiKey || '').trim();
  const started = Date.now();
  if (!apiKey) {
    return {
      ok: false,
      error: 'missing_api_key',
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs: 0,
    };
  }

  const fetchFn = input.fetchImpl || globalThis.fetch;
  const timeoutMs = Math.max(1, Number(input.timeoutMs) || 60000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const lookupInput = buildPricingLookupInput(input.messages);
  const body = {
    model,
    max_output_tokens: Math.max(1, Number(input.maxOutputTokens) || 256),
    tools: [
      {
        type: 'web_search',
        filters: { allowed_domains: [...MODEL_PRICING_SEARCH_DOMAINS] },
      },
    ],
    tool_choice: 'auto',
    input: lookupInput,
  };
  // gpt-6* : pas de temperature ; effort selon modèle.
  if (/^gpt-6/i.test(model)) {
    body.reasoning = { effort: openAiChatReasoningEffort(model) };
  } else {
    body.temperature = 0;
  }

  let resp;
  try {
    resp = await fetchFn(OPENAI_RESPONSES_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    clearTimeout(timer);
    const durationMs = Date.now() - started;
    const aborted =
      (err && (err.name === 'AbortError' || err.code === 20)) ||
      (typeof DOMException !== 'undefined' &&
        err instanceof DOMException &&
        err.name === 'AbortError');
    return {
      ok: false,
      error: aborted ? 'timeout' : 'provider_error',
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }
  clearTimeout(timer);
  const durationMs = Date.now() - started;

  if (!resp || !resp.ok) {
    let detail = '';
    try {
      if (resp && typeof resp.text === 'function') {
        const raw = await resp.text();
        detail = String(raw || '').slice(0, 400);
        try {
          const errJson = JSON.parse(raw);
          detail = String(errJson?.error?.message || errJson?.message || detail);
        } catch {
          /* keep raw slice */
        }
      }
    } catch {
      /* ignore */
    }
    return {
      ok: false,
      error: 'provider_error',
      detail: detail || undefined,
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }

  let data = {};
  try {
    data = await resp.json();
  } catch {
    return {
      ok: false,
      error: 'provider_error',
      tokensIn: null,
      tokensOut: null,
      model,
      durationMs,
    };
  }
  const usage = data?.usage || {};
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
    tokensIn: Number.isFinite(tokensIn) ? tokensIn : null,
    tokensOut: Number.isFinite(tokensOut) ? tokensOut : null,
    model,
    durationMs,
  };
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
          rates: input.rates || null,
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
 * @param {{
 *   model: string,
 *   tokensIn: number,
 *   tokensOut: number,
 *   rates?: { in: number, out: number } | null,
 * }} p
 */
export function estimateChatCostUsd(p) {
  const rates = p.rates
    ? { in: Number(p.rates.in), out: Number(p.rates.out) }
    : bootstrapChatRates(p.model);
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

/** Seed model_pricing v1 — historique (forçait deux nombres → risque d’invention). */
export const MODEL_PRICING_PROMPT_V1 = {
  version: '2026-12-15.v1',
  system_text:
    'Tu renvoies uniquement un JSON: {"in_per_million_usd":number,"out_per_million_usd":number} — prix public courant USD pour 1 million de tokens entrée et sortie. Pas de texte libre.',
  user_template:
    'Quel est le tarif public actuel du modèle {{model}} en USD pour 1 million de tokens en entrée (in_per_million_usd) et en sortie (out_per_million_usd) ?',
};

/**
 * model_pricing v2 — vérif web / connaissance officielle ; jamais inventer.
 * verified:false si le prix public n’est pas confirmé.
 */
export const MODEL_PRICING_PROMPT_V2 = {
  version: '2026-12-15.v2',
  system_text: [
    'Tu vérifies le tarif public officiel USD pour 1 million de tokens (entrée et sortie).',
    'Utilise la recherche web sur les pages pricing du fournisseur quand c’est possible.',
    'Si tu confirmes le prix : {"verified":true,"in_per_million_usd":number,"out_per_million_usd":number}.',
    'Si tu ne peux pas confirmer (source absente, doute, modèle inconnu) : {"verified":false}.',
    'Interdit : inventer, estimer, extrapoler ou inventer des chiffres.',
    'JSON uniquement, pas de texte libre.',
  ].join(' '),
  user_template: [
    'Vérifie le tarif public actuel du modèle {{model}} en USD / 1M tokens.',
    'Réponds avec verified:true et in_per_million_usd / out_per_million_usd seulement si confirmé,',
    'sinon {"verified":false}.',
  ].join(' '),
};

/** Hook doc : changer le modèle embeddings ⇒ réindexer (ADR 0023). */
export const EMBEDDING_REINDEX_HOOK =
  'On embedding model change: rebuild all vectors for the Compte (pgvector) before serving find_similar; log each batch as kind=embedding.';
