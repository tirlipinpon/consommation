/**
 * Tarif modèle — lecture / refresh via model_pricing + Runner OpenAI (CONSO-130).
 */
import {
  MODEL_PRICING_FEATURE,
  needsLazyModelPricing,
  parseModelPricingJson,
  renderModelPricingUserTemplate,
  ENVIE_PROPOSE_FEATURE,
  buildRateCandidateModels,
  isOpenAiProductModel,
  resolveChatRates,
  resolveFeatureConfig,
  runOpenAiPricingLookup,
  shapeCallLogRow,
  utcRateDate,
} from "./socle.ts";

type AdminClient = {
  // deno-lint-ignore no-explicit-any
  from: (table: string) => any;
};

export async function loadStoredRate(
  admin: AdminClient,
  model: string,
): Promise<{ in: number; out: number } | null> {
  const { data, error } = await admin
    .from("coach_ai_model_rates")
    .select("in_per_million_usd, out_per_million_usd")
    .eq("model", model)
    .maybeSingle();
  if (error || !data) return null;
  return {
    in: Number(data.in_per_million_usd),
    out: Number(data.out_per_million_usd),
  };
}

export async function listModelRates(admin: AdminClient) {
  const { data, error } = await admin
    .from("coach_ai_model_rates")
    .select("model, in_per_million_usd, out_per_million_usd, rate_date, updated_at")
    .order("model");
  if (error) return { ok: false as const, error: "rates_failed" };
  const rates = (data || []).map((row: Record<string, unknown>) => ({
    model: String(row.model),
    inPerMillionUsd: Number(row.in_per_million_usd),
    outPerMillionUsd: Number(row.out_per_million_usd),
    rateDate: String(row.rate_date),
    updatedAt: row.updated_at == null ? null : String(row.updated_at),
  }));
  return { ok: true as const, rates };
}

/** Candidats Tokens : catalogue vivant (filtre retirés / bientôt coupés). */
export async function listCandidateModels(admin: AdminClient) {
  const { data, error } = await admin
    .from("coach_ai_feature_config")
    .select("model")
    .eq("active", true);
  const fromFeatures = error
    ? []
    : (data || []).map((r: { model: string }) => String(r.model));
  const listed = await listModelRates(admin);
  const fromRates = listed.ok ? listed.rates.map((r) => r.model) : [];
  return buildRateCandidateModels({ fromFeatures, fromRates });
}

/** Modèle Envies courant (`envie_propose.model`). */
export async function getDefaultProductModel(admin: AdminClient) {
  const { data, error } = await admin
    .from("coach_ai_feature_config")
    .select("model")
    .eq("feature_key", ENVIE_PROPOSE_FEATURE)
    .maybeSingle();
  if (error || !data?.model) return { ok: false as const, error: "default_failed" };
  return { ok: true as const, model: String(data.model) };
}

/**
 * Définit le modèle produit Envies (OpenAI vivant seulement — runner actuel).
 */
export async function setDefaultProductModel(
  admin: AdminClient,
  model: string,
) {
  const next = String(model || "").trim();
  if (!isOpenAiProductModel(next)) {
    return { ok: false as const, error: "model_not_allowed" };
  }
  const { error } = await admin
    .from("coach_ai_feature_config")
    .update({ model: next, updated_at: new Date().toISOString() })
    .eq("feature_key", ENVIE_PROPOSE_FEATURE);
  if (error) return { ok: false as const, error: "store_failed" };
  return { ok: true as const, model: next };
}

async function loadPricingFeature(admin: AdminClient) {
  const { data: features, error: fErr } = await admin
    .from("coach_ai_feature_config")
    .select(
      "feature_key, kind, model, max_output_tokens, timeout_ms, tools_allowlist, active_prompt_version, active",
    )
    .eq("feature_key", MODEL_PRICING_FEATURE);
  if (fErr) return { ok: false as const, error: "feature_load_failed" };
  const { data: prompts, error: pErr } = await admin
    .from("coach_ai_prompt_versions")
    .select("feature_key, version, system_text, user_template")
    .eq("feature_key", MODEL_PRICING_FEATURE);
  if (pErr) return { ok: false as const, error: "prompt_load_failed" };
  const resolved = resolveFeatureConfig({
    features: features || [],
    prompts: prompts || [],
    featureKey: MODEL_PRICING_FEATURE,
  });
  if (!resolved.ok) return { ok: false as const, error: resolved.error };
  return { ok: true as const, value: resolved.value };
}

/**
 * Force refresh d’un modèle (admin) ou filet lazy (produit).
 */
export async function refreshModelRate(input: {
  admin: AdminClient;
  userId: string;
  model: string;
  apiKey: string;
}): Promise<
  | {
    ok: true;
    inPerMillionUsd: number;
    outPerMillionUsd: number;
    rateDate: string;
  }
  | { ok: false; error: string; detail?: string }
> {
  const model = String(input.model || "").trim();
  if (!model) return { ok: false, error: "model_required" };

  const feature = await loadPricingFeature(input.admin);
  if (!feature.ok) return { ok: false, error: feature.error };

  const userPrompt = renderModelPricingUserTemplate(
    feature.value.prompt.userTemplate,
    model,
  );
  const started = Date.now();
  const chat = await runOpenAiPricingLookup({
    apiKey: input.apiKey,
    model: feature.value.model,
    maxOutputTokens: feature.value.maxOutputTokens,
    timeoutMs: feature.value.timeoutMs,
    messages: [
      { role: "system", content: feature.value.prompt.systemText },
      { role: "user", content: userPrompt },
    ],
  });

  if (!chat.ok) {
    await input.admin.from("coach_ai_call_log").insert(
      shapeCallLogRow({
        userId: input.userId,
        featureKey: MODEL_PRICING_FEATURE,
        kind: "generation",
        model: feature.value.model,
        promptVersion: feature.value.prompt.version,
        tokensIn: null,
        tokensOut: null,
        durationMs: chat.durationMs,
        status: chat.error,
      }),
    );
    return {
      ok: false,
      error: chat.error,
      detail: "detail" in chat ? chat.detail : undefined,
    };
  }

  const parsed = parseModelPricingJson(chat.content || "{}");
  if (!parsed.ok) {
    await input.admin.from("coach_ai_call_log").insert(
      shapeCallLogRow({
        userId: input.userId,
        featureKey: MODEL_PRICING_FEATURE,
        kind: "generation",
        model: feature.value.model,
        promptVersion: feature.value.prompt.version,
        tokensIn: chat.tokensIn,
        tokensOut: chat.tokensOut,
        durationMs: chat.durationMs,
        status: parsed.error,
      }),
    );
    return { ok: false, error: parsed.error };
  }

  const rateDate = utcRateDate();
  const { error: upErr } = await input.admin.from("coach_ai_model_rates").upsert({
    model,
    in_per_million_usd: parsed.inPerMillionUsd,
    out_per_million_usd: parsed.outPerMillionUsd,
    rate_date: rateDate,
    updated_at: new Date().toISOString(),
  });
  if (upErr) {
    await input.admin.from("coach_ai_call_log").insert(
      shapeCallLogRow({
        userId: input.userId,
        featureKey: MODEL_PRICING_FEATURE,
        kind: "generation",
        model: feature.value.model,
        promptVersion: feature.value.prompt.version,
        tokensIn: chat.tokensIn,
        tokensOut: chat.tokensOut,
        durationMs: Date.now() - started,
        status: "store_failed",
      }),
    );
    return { ok: false, error: "store_failed" };
  }

  await input.admin.from("coach_ai_call_log").insert(
    shapeCallLogRow({
      userId: input.userId,
      featureKey: MODEL_PRICING_FEATURE,
      kind: "generation",
      model: feature.value.model,
      promptVersion: feature.value.prompt.version,
      tokensIn: chat.tokensIn,
      tokensOut: chat.tokensOut,
      durationMs: chat.durationMs,
      status: "success",
      rates: { in: parsed.inPerMillionUsd, out: parsed.outPerMillionUsd },
    }),
  );

  return {
    ok: true,
    inPerMillionUsd: parsed.inPerMillionUsd,
    outPerMillionUsd: parsed.outPerMillionUsd,
    rateDate,
  };
}

/** Filet : si aucun tarif → une demande ; sinon lit le stock / bootstrap. */
export async function ratesForCostEstimate(input: {
  admin: AdminClient;
  userId: string;
  model: string;
  apiKey: string;
}): Promise<{ in: number; out: number; source: string }> {
  const stored = await loadStoredRate(input.admin, input.model);
  if (!needsLazyModelPricing(stored)) {
    return resolveChatRates(input.model, stored);
  }
  const refreshed = await refreshModelRate(input);
  if (!refreshed.ok) {
    return resolveChatRates(input.model, null);
  }
  return resolveChatRates(input.model, {
    in: refreshed.inPerMillionUsd,
    out: refreshed.outPerMillionUsd,
  });
}
