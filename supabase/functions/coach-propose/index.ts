import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { CATALOGUE_IDS, filterProposeIds } from "./catalogue.ts";
import {
  ENVIE_PROPOSE_FEATURE,
  assertToolsAllowed,
  fallbackEnvieFeature,
  parseModelIdsJson,
  renderUserTemplate,
  resolveFeatureConfig,
  shapeCallLogRow,
  type ResolvedFeature,
} from "./socle.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, idempotency-key",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

type Summary = {
  substance: "cigarette" | "verre";
  mode?: string;
  consoHabituelleJour?: number;
  objectifSemaine?: number;
  debutAbstinence?: number;
  conso7jConfirmes?: number;
  texteEnvieValide: string;
  idsCatalogueAutorises: string[];
  idsListePerso: string[];
  timezone: string;
  localDate: string;
};

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map(String).filter(Boolean);
}

function parseSummary(raw: unknown): { ok: true; value: Summary } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "body_required" };
  const b = raw as Record<string, unknown>;
  const substance = String(b.substance || "");
  if (substance !== "cigarette" && substance !== "verre") {
    return { ok: false, error: "substance_invalid" };
  }
  const timezone = String(b.timezone || "").trim();
  if (!timezone) return { ok: false, error: "timezone_required" };
  const localDate = String(b.local_date || b.localDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    return { ok: false, error: "local_date_invalid" };
  }
  const texte = String(b.texte_envie_valide || b.texteEnvieValide || "").trim();
  if (!texte) return { ok: false, error: "texte_envie_valide_required" };
  const idsCatalogueAutorises = asStringArray(
    b.ids_catalogue_autorises ?? b.idsCatalogueAutorises,
  );
  if (!idsCatalogueAutorises.length) {
    return { ok: false, error: "ids_catalogue_autorises_required" };
  }
  const value: Summary = {
    substance,
    texteEnvieValide: texte,
    idsCatalogueAutorises,
    idsListePerso: asStringArray(b.ids_liste_perso ?? b.idsListePerso),
    timezone,
    localDate,
  };
  if (b.mode != null) value.mode = String(b.mode);
  if (b.conso_habituelle_jour != null || b.consoHabituelleJour != null) {
    value.consoHabituelleJour = Number(b.conso_habituelle_jour ?? b.consoHabituelleJour);
  }
  if (b.objectif_semaine != null || b.objectifSemaine != null) {
    value.objectifSemaine = Number(b.objectif_semaine ?? b.objectifSemaine);
  }
  if (b.debut_abstinence != null || b.debutAbstinence != null) {
    value.debutAbstinence = Number(b.debut_abstinence ?? b.debutAbstinence);
  }
  if (b.conso_7j_confirmes != null || b.conso7jConfirmes != null) {
    value.conso7jConfirmes = Number(b.conso_7j_confirmes ?? b.conso7jConfirmes);
  }
  return { ok: true, value };
}

async function loadEnvieFeature(admin: ReturnType<typeof createClient>): Promise<ResolvedFeature> {
  const modelEnv = Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini";
  const { data: features, error: fErr } = await admin
    .from("coach_ai_feature_config")
    .select(
      "feature_key, kind, model, max_output_tokens, timeout_ms, tools_allowlist, active_prompt_version, active",
    )
    .eq("feature_key", ENVIE_PROPOSE_FEATURE);
  if (fErr || !features?.length) {
    console.error("feature_config load", fErr);
    return fallbackEnvieFeature(modelEnv);
  }
  const { data: prompts, error: pErr } = await admin
    .from("coach_ai_prompt_versions")
    .select("feature_key, version, system_text, user_template")
    .eq("feature_key", ENVIE_PROPOSE_FEATURE);
  if (pErr) {
    console.error("prompt_versions load", pErr);
    return fallbackEnvieFeature(modelEnv);
  }
  const resolved = resolveFeatureConfig({
    features,
    prompts: prompts || [],
    featureKey: ENVIE_PROPOSE_FEATURE,
  });
  if (!resolved.ok) {
    console.error("resolveFeatureConfig", resolved.error);
    return fallbackEnvieFeature(modelEnv);
  }
  // Modèle = registre feature ; OPENAI_MODEL seulement si fallback (tables absentes).
  void modelEnv;
  return resolved.value;
}

async function recordCallLog(
  admin: ReturnType<typeof createClient>,
  row: ReturnType<typeof shapeCallLogRow>,
) {
  const { error } = await admin.from("coach_ai_call_log").insert(row);
  if (error) console.error("call_log insert", error);
}

/** Compte les réussites du jour. Repli sur l’ancien drapeau si la migration n’est pas là. */
async function readEnvieQuota(
  admin: ReturnType<typeof createClient>,
  userId: string,
  substance: string,
  localDate: string,
): Promise<{ max: number; count: number; legacy: boolean }> {
  const maxQuery = await admin
    .from("coach_ai_feature_config")
    .select("quota_max")
    .eq("feature_key", ENVIE_PROPOSE_FEATURE)
    .maybeSingle();
  if (maxQuery.error) {
    const legacy = await admin
      .from("coach_ai_quota")
      .select("user_id")
      .eq("user_id", userId)
      .eq("substance", substance)
      .eq("local_date", localDate)
      .maybeSingle();
    return { max: 1, count: legacy.data ? 1 : 0, legacy: true };
  }
  const max = maxQuery.data?.quota_max == null ? 1 : Number(maxQuery.data.quota_max);
  const row = await admin
    .from("coach_ai_quota")
    .select("success_count")
    .eq("user_id", userId)
    .eq("feature_key", ENVIE_PROPOSE_FEATURE)
    .eq("scope_key", substance)
    .eq("window_key", localDate)
    .maybeSingle();
  if (row.error) {
    const legacy = await admin
      .from("coach_ai_quota")
      .select("user_id")
      .eq("user_id", userId)
      .eq("substance", substance)
      .eq("local_date", localDate)
      .maybeSingle();
    return { max: 1, count: legacy.data ? 1 : 0, legacy: true };
  }
  return { max, count: row.data?.success_count ?? 0, legacy: false };
}

async function markEnvieSuccess(
  admin: ReturnType<typeof createClient>,
  userId: string,
  substance: string,
  localDate: string,
  previousCount: number,
  legacy: boolean,
) {
  if (legacy) {
    const { error } = await admin.from("coach_ai_quota").insert({
      user_id: userId,
      substance,
      local_date: localDate,
    });
    if (error) console.error("quota insert", error);
    return;
  }
  if (previousCount <= 0) {
    const { error } = await admin.from("coach_ai_quota").insert({
      user_id: userId,
      substance,
      local_date: localDate,
      feature_key: ENVIE_PROPOSE_FEATURE,
      scope_key: substance,
      window_key: localDate,
      success_count: 1,
    });
    if (error) console.error("quota insert", error);
    return;
  }
  const { error } = await admin
    .from("coach_ai_quota")
    .update({ success_count: previousCount + 1 })
    .eq("user_id", userId)
    .eq("feature_key", ENVIE_PROPOSE_FEATURE)
    .eq("scope_key", substance)
    .eq("window_key", localDate);
  if (error) console.error("quota update", error);
}

type GenerationResult =
  | {
    ok: true;
    ids: string[];
    tokensIn: number | null;
    tokensOut: number | null;
    model: string;
    promptVersion: string;
    durationMs: number;
  }
  | {
    ok: false;
    error: "provider_error" | "invalid_json" | "timeout";
    tokensIn: number | null;
    tokensOut: number | null;
    model: string;
    promptVersion: string;
    durationMs: number;
  };

async function runEnvieGeneration(
  summary: Summary,
  feature: ResolvedFeature,
): Promise<GenerationResult> {
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OPENAI_API_KEY missing");

  const allowed = summary.idsCatalogueAutorises.filter((id) =>
    (CATALOGUE_IDS as readonly string[]).includes(id),
  );
  // tools_allowlist vide : une « instruction » dans le texte n’élargit jamais les outils.
  const toolsGate = assertToolsAllowed([], feature.toolsAllowlist);
  if (!toolsGate.ok) {
    throw new Error(toolsGate.error);
  }

  const userPrompt = renderUserTemplate(feature.prompt.userTemplate, {
    allowedIds: allowed,
    substance: summary.substance,
    mode: summary.mode,
    texteEnvieValide: summary.texteEnvieValide,
  });

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), feature.timeoutMs);

  let resp: Response;
  try {
    resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: feature.model,
        temperature: 0.2,
        max_tokens: feature.maxOutputTokens,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: feature.prompt.systemText },
          { role: "user", content: userPrompt },
        ],
      }),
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
      model: feature.model,
      promptVersion: feature.prompt.version,
      durationMs,
    };
  }
  clearTimeout(timer);
  const durationMs = Date.now() - started;

  if (!resp.ok) {
    const text = await resp.text();
    console.error("openai", resp.status, text.slice(0, 200));
    return {
      ok: false,
      error: "provider_error",
      tokensIn: null,
      tokensOut: null,
      model: feature.model,
      promptVersion: feature.prompt.version,
      durationMs,
    };
  }

  const data = await resp.json();
  const usage = data?.usage || {};
  const tokensIn = usage.prompt_tokens != null ? Number(usage.prompt_tokens) : null;
  const tokensOut = usage.completion_tokens != null ? Number(usage.completion_tokens) : null;
  const content = data?.choices?.[0]?.message?.content || "{}";
  const parsed = parseModelIdsJson(content);
  if (!parsed.ok) {
    return {
      ok: false,
      error: "invalid_json",
      tokensIn,
      tokensOut,
      model: feature.model,
      promptVersion: feature.prompt.version,
      durationMs,
    };
  }
  return {
    ok: true,
    ids: parsed.ids,
    tokensIn,
    tokensOut,
    model: feature.model,
    promptVersion: feature.prompt.version,
    durationMs,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }
  if (req.method !== "POST") {
    return json(405, { error: "method_not_allowed" });
  }

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return json(401, { error: "unauthorized" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || serviceKey;
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return json(401, { error: "unauthorized" });
  }
  const userId = userData.user.id;

  const idempotencyKey =
    req.headers.get("Idempotency-Key") ||
    req.headers.get("idempotency-key") ||
    "";
  if (!idempotencyKey.trim()) {
    return json(400, { error: "idempotency_key_required" });
  }

  let bodyJson: unknown;
  try {
    bodyJson = await req.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const parsed = parseSummary(bodyJson);
  if (!parsed.ok) return json(400, { error: parsed.error });
  const summary = parsed.value;

  const admin = createClient(supabaseUrl, serviceKey);

  const { data: idemRow } = await admin
    .from("coach_ai_idempotency")
    .select("response_ids")
    .eq("user_id", userId)
    .eq("idem_key", idempotencyKey)
    .maybeSingle();
  if (idemRow?.response_ids) {
    return json(200, { ids: idemRow.response_ids });
  }

  const feature = await loadEnvieFeature(admin);
  const quota = await readEnvieQuota(
    admin,
    userId,
    summary.substance,
    summary.localDate,
  );
  if (quota.count >= quota.max) {
    await recordCallLog(
      admin,
      shapeCallLogRow({
        userId,
        featureKey: ENVIE_PROPOSE_FEATURE,
        kind: "generation",
        model: feature.model,
        promptVersion: feature.prompt.version,
        tokensIn: 0,
        tokensOut: 0,
        status: "quota_exhausted",
        durationMs: null,
      }),
    );
    return json(429, { error: "quota_exhausted", ids: [] });
  }
  let gen: GenerationResult;
  try {
    gen = await runEnvieGeneration(summary, feature);
  } catch (err) {
    console.error("generation", err);
    await recordCallLog(
      admin,
      shapeCallLogRow({
        userId,
        featureKey: ENVIE_PROPOSE_FEATURE,
        kind: "generation",
        model: feature.model,
        promptVersion: feature.prompt.version,
        status: "provider_error",
        durationMs: null,
      }),
    );
    return json(502, { error: "provider_error" });
  }

  if (!gen.ok) {
    await recordCallLog(
      admin,
      shapeCallLogRow({
        userId,
        featureKey: ENVIE_PROPOSE_FEATURE,
        kind: "generation",
        model: gen.model,
        promptVersion: gen.promptVersion,
        tokensIn: gen.tokensIn,
        tokensOut: gen.tokensOut,
        durationMs: gen.durationMs,
        status: gen.error,
      }),
    );
    // Client contract: technical failures → 502 provider_error (repli catalogue).
    return json(502, { error: "provider_error" });
  }

  const ids = filterProposeIds({
    candidates: gen.ids,
    allowedCatalogueIds: summary.idsCatalogueAutorises,
    persoIds: summary.idsListePerso,
    max: 3,
  });

  await recordCallLog(
    admin,
    shapeCallLogRow({
      userId,
      featureKey: ENVIE_PROPOSE_FEATURE,
      kind: "generation",
      model: gen.model,
      promptVersion: gen.promptVersion,
      tokensIn: gen.tokensIn,
      tokensOut: gen.tokensOut,
      durationMs: gen.durationMs,
      status: "success",
    }),
  );

  const { error: idemErr } = await admin.from("coach_ai_idempotency").insert({
    user_id: userId,
    idem_key: idempotencyKey,
    response_ids: ids,
  });
  if (idemErr) {
    console.error("idempotency insert", idemErr);
    return json(500, { error: "idempotency_store_failed" });
  }

  await markEnvieSuccess(
    admin,
    userId,
    summary.substance,
    summary.localDate,
    quota.count,
    quota.legacy,
  );

  return json(200, { ids });
});
