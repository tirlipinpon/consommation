/**
 * CONSO-88/89 — Mémoire sémantique : opt-in, indexation, find_similar enrichi.
 * Embedding côté serveur ; le client ne fait qu’appeler (kick / admin / similarité).
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ADMIN_EMAIL = "tonyski3d@gmail.com";
const FEATURE = "memoire_embedding";
const EMBED_URL = "https://api.openai.com/v1/embeddings";
const DIM = 1536;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

function normalizeIndexText(text: unknown) {
  return String(text ?? "").trim();
}

function decideMemoryIndexAction(input: {
  embeddingsOptIn: boolean;
  source: Record<string, unknown>;
}) {
  const source = input.source || {};
  const sourceType = source.type === "checkin" ? "checkin" : "envie";
  const sourceId = String(source.sourceId || "");
  const substance = String(source.substance || "");
  if (!input.embeddingsOptIn) {
    return { action: "skip" as const, reason: "opt_in_off" };
  }
  if (source.deleted) {
    return { action: "delete" as const, sourceType, sourceId, substance };
  }
  let text = "";
  if (sourceType === "envie") {
    if (source.status !== "validee") {
      return { action: "delete" as const, sourceType, sourceId, substance };
    }
    text = normalizeIndexText(source.texteValide);
  } else {
    text = normalizeIndexText(source.note);
  }
  if (!text) {
    return { action: "delete" as const, sourceType, sourceId, substance };
  }
  return {
    action: "upsert" as const,
    sourceType,
    sourceId,
    substance,
    text,
  };
}

function cosine(a: number[], b: number[]) {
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
const VERDICT_RANK: Record<string, number> = {
  aide: 3,
  un_peu: 2,
  pas_aujourdhui: 1,
};

function rankSimilarMemories(input: {
  userId: string;
  substance: string;
  queryVector: number[];
  rows: Array<{
    userId: string;
    substance: string;
    sourceType: string;
    sourceId: string;
    vector: number[];
  }>;
  limit?: number;
  minScore?: number;
  excludeSourceId?: string | null;
  sourceTypes?: string[];
}) {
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
  const exclude = input.excludeSourceId ? String(input.excludeSourceId) : "";
  const allowedTypes =
    Array.isArray(input.sourceTypes) && input.sourceTypes.length
      ? new Set(input.sourceTypes.map(String))
      : new Set(["envie"]);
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

function pickBestLinkedEssai(
  essais: Array<{
    essaiId: string;
    actionId?: string | null;
    localDate?: string | null;
    updatedAt?: number;
    verdict?: string | null;
  }>,
) {
  const list = Array.isArray(essais) ? essais : [];
  if (!list.length) return null;
  let best: (typeof list)[number] | null = null;
  let bestRank = -1;
  let bestUpdated = -Infinity;
  for (const e of list) {
    const verdict = e && e.verdict != null ? String(e.verdict) : "";
    const rank = VERDICT_RANK[verdict] || 0;
    const updated = Number(e?.updatedAt) || 0;
    if (rank > bestRank || (rank === bestRank && updated >= bestUpdated)) {
      best = e;
      bestRank = rank;
      bestUpdated = updated;
    }
  }
  return best;
}

function buildSimilarSituations(input: {
  ranked: Array<{
    sourceType: string;
    sourceId: string;
    substance: string;
    score: number;
  }>;
  sourcesByKey: Record<
    string,
    { text?: string; envieLocalDate?: string | null; openedAt?: number | null }
  >;
  essaisByEnvieId: Record<
    string,
    Array<{
      essaiId: string;
      actionId?: string | null;
      localDate?: string | null;
      updatedAt?: number;
      verdict?: string | null;
    }>
  >;
}) {
  const sources = input.sourcesByKey || {};
  const essaisByEnvie = input.essaisByEnvieId || {};
  return (input.ranked || []).map((r) => {
    const key = `${r.sourceType}:${r.sourceId}`;
    const src = sources[key] || {};
    const best =
      r.sourceType === "envie"
        ? pickBestLinkedEssai(essaisByEnvie[r.sourceId] || [])
        : null;
    return {
      sourceType: r.sourceType,
      sourceId: r.sourceId,
      substance: r.substance,
      score: r.score,
      text: String(src.text || ""),
      envieLocalDate: src.envieLocalDate || null,
      envieOpenedAt: src.openedAt ?? null,
      essaiLocalDate: best?.localDate || null,
      actionId: best?.actionId || null,
      verdict: best?.verdict || null,
      essais: (r.sourceType === "envie" ? essaisByEnvie[r.sourceId] || [] : [])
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

function parseEmbedding(raw: unknown): number[] {
  if (Array.isArray(raw)) return raw.map((n) => Number(n) || 0);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((n) => Number(n) || 0);
    } catch {
      /* vector literal [1,2,3] */
    }
    const inner = raw.replace(/^\[|\]$/g, "");
    return inner ? inner.split(",").map((x) => Number(x.trim()) || 0) : [];
  }
  return [];
}

async function runOpenAiEmbedding(input: {
  apiKey: string;
  model: string;
  text: string;
  timeoutMs: number;
}) {
  const started = Date.now();
  if (!input.text.trim()) {
    return {
      ok: false as const,
      error: "empty_input",
      tokensIn: null as number | null,
      model: input.model,
      durationMs: 0,
      embedding: [] as number[],
    };
  }
  if (!input.apiKey) {
    return {
      ok: false as const,
      error: "missing_api_key",
      tokensIn: null,
      model: input.model,
      durationMs: 0,
      embedding: [],
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);
  try {
    const resp = await fetch(EMBED_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: input.model,
        input: input.text,
        encoding_format: "float",
        dimensions: DIM,
      }),
    });
    clearTimeout(timer);
    const durationMs = Date.now() - started;
    if (!resp.ok) {
      try {
        await resp.text();
      } catch {
        /* ignore */
      }
      return {
        ok: false as const,
        error: "provider_error",
        tokensIn: null,
        model: input.model,
        durationMs,
        embedding: [],
      };
    }
    const data = await resp.json();
    const embedding = data?.data?.[0]?.embedding;
    if (!Array.isArray(embedding) || !embedding.length) {
      return {
        ok: false as const,
        error: "provider_error",
        tokensIn: null,
        model: input.model,
        durationMs,
        embedding: [],
      };
    }
    const tokensIn =
      data?.usage?.prompt_tokens != null
        ? Number(data.usage.prompt_tokens)
        : data?.usage?.total_tokens != null
          ? Number(data.usage.total_tokens)
          : null;
    return {
      ok: true as const,
      embedding: embedding.map((n: number) => Number(n) || 0),
      tokensIn: Number.isFinite(tokensIn) ? tokensIn : null,
      model: input.model,
      durationMs,
    };
  } catch (err) {
    clearTimeout(timer);
    const aborted = err && (err as { name?: string }).name === "AbortError";
    return {
      ok: false as const,
      error: aborted ? "timeout" : "provider_error",
      tokensIn: null,
      model: input.model,
      durationMs: Date.now() - started,
      embedding: [],
    };
  }
}

async function readOptIn(
  admin: ReturnType<typeof createClient>,
  userId: string,
) {
  const { data } = await admin
    .from("coach_embeddings_opt_in")
    .select("embeddings_opt_in")
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data?.embeddings_opt_in);
}

async function writeOptIn(
  admin: ReturnType<typeof createClient>,
  userId: string,
  value: boolean,
) {
  const { error } = await admin.from("coach_embeddings_opt_in").upsert({
    user_id: userId,
    embeddings_opt_in: value,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

async function logEmbedding(
  admin: ReturnType<typeof createClient>,
  row: {
    userId: string;
    model: string;
    status: string;
    tokensIn: number | null;
    durationMs: number;
  },
) {
  await admin.from("coach_ai_call_log").insert({
    user_id: row.userId,
    feature_key: FEATURE,
    kind: "embedding",
    model: row.model,
    prompt_version: null,
    tokens_in: row.tokensIn,
    tokens_out: null,
    estimated_cost_usd: null,
    duration_ms: row.durationMs,
    status: row.status,
  });
}

async function applyDecision(
  admin: ReturnType<typeof createClient>,
  userId: string,
  decision: ReturnType<typeof decideMemoryIndexAction>,
  model: string,
  apiKey: string,
  timeoutMs: number,
) {
  if (decision.action === "skip") return { applied: "skip" };
  if (decision.action === "delete") {
    await admin
      .from("coach_memory_vectors")
      .delete()
      .eq("user_id", userId)
      .eq("source_type", decision.sourceType)
      .eq("source_id", decision.sourceId);
    return { applied: "delete" };
  }
  if (decision.action !== "upsert" || !("text" in decision) || !decision.text) {
    return { applied: "skip" };
  }
  const embedded = await runOpenAiEmbedding({
    apiKey,
    model,
    text: decision.text,
    timeoutMs,
  });
  if (!embedded.ok) {
    await logEmbedding(admin, {
      userId,
      model: embedded.model,
      status: embedded.error,
      tokensIn: null,
      durationMs: embedded.durationMs,
    });
    return { applied: "error", error: embedded.error };
  }
  const vectorLiteral = `[${embedded.embedding.join(",")}]`;
  const { error } = await admin.from("coach_memory_vectors").upsert(
    {
      user_id: userId,
      substance: decision.substance,
      source_type: decision.sourceType,
      source_id: decision.sourceId,
      model: embedded.model,
      embedding: vectorLiteral,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,source_type,source_id" },
  );
  if (error) {
    await logEmbedding(admin, {
      userId,
      model: embedded.model,
      status: "db_error",
      tokensIn: embedded.tokensIn,
      durationMs: embedded.durationMs,
    });
    return { applied: "error", error: "db_error" };
  }
  await logEmbedding(admin, {
    userId,
    model: embedded.model,
    status: "ok",
    tokensIn: embedded.tokensIn,
    durationMs: embedded.durationMs,
  });
  return { applied: "upsert" };
}

async function loadFeature(
  admin: ReturnType<typeof createClient>,
): Promise<{ model: string; timeoutMs: number; active: boolean }> {
  const { data } = await admin
    .from("coach_ai_feature_config")
    .select("model, timeout_ms, active")
    .eq("feature_key", FEATURE)
    .maybeSingle();
  return {
    model: String(data?.model || "text-embedding-3-small"),
    timeoutMs: Number(data?.timeout_ms) || 20000,
    active: data?.active !== false,
  };
}

async function profileSubstance(
  admin: ReturnType<typeof createClient>,
  userId: string,
) {
  const { data } = await admin
    .from("coach_profiles")
    .select("substance")
    .eq("user_id", userId)
    .maybeSingle();
  const s = data?.substance;
  return s === "verre" ? "verre" : "cigarette";
}

async function reindexUser(
  admin: ReturnType<typeof createClient>,
  userId: string,
  apiKey: string,
) {
  const optIn = await readOptIn(admin, userId);
  const feature = await loadFeature(admin);
  if (!feature.active) {
    return { ok: false as const, error: "feature_inactive", counts: {} };
  }
  const substanceDefault = await profileSubstance(admin, userId);
  const counts = { upsert: 0, delete: 0, skip: 0, error: 0 };
  const presentEnvie = new Set<string>();
  const presentCheckin = new Set<string>();

  const { data: envies } = await admin
    .from("coach_envies")
    .select("id, status, texte_valide")
    .eq("user_id", userId);
  for (const row of envies || []) {
    presentEnvie.add(String(row.id));
    const decision = decideMemoryIndexAction({
      embeddingsOptIn: optIn,
      source: {
        type: "envie",
        sourceId: row.id,
        substance: substanceDefault,
        status: row.status,
        texteValide: row.texte_valide,
      },
    });
    const out = await applyDecision(
      admin,
      userId,
      decision,
      feature.model,
      apiKey,
      feature.timeoutMs,
    );
    const key = out.applied === "error" ? "error" : out.applied;
    counts[key as keyof typeof counts] =
      (counts[key as keyof typeof counts] || 0) + 1;
  }

  const { data: checkins } = await admin
    .from("coach_checkins")
    .select("id, substance, note")
    .eq("user_id", userId);
  for (const row of checkins || []) {
    presentCheckin.add(String(row.id));
    const decision = decideMemoryIndexAction({
      embeddingsOptIn: optIn,
      source: {
        type: "checkin",
        sourceId: row.id,
        substance: row.substance === "verre" ? "verre" : "cigarette",
        note: row.note,
      },
    });
    const out = await applyDecision(
      admin,
      userId,
      decision,
      feature.model,
      apiKey,
      feature.timeoutMs,
    );
    const key = out.applied === "error" ? "error" : out.applied;
    counts[key as keyof typeof counts] =
      (counts[key as keyof typeof counts] || 0) + 1;
  }

  // Sources cloud absentes → retirer le vecteur (US delete).
  const { data: vectors } = await admin
    .from("coach_memory_vectors")
    .select("source_type, source_id")
    .eq("user_id", userId);
  for (const v of vectors || []) {
    const sid = String(v.source_id);
    const alive =
      v.source_type === "envie"
        ? presentEnvie.has(sid)
        : presentCheckin.has(sid);
    if (alive) continue;
    await admin
      .from("coach_memory_vectors")
      .delete()
      .eq("user_id", userId)
      .eq("source_type", v.source_type)
      .eq("source_id", sid);
    counts.delete += 1;
  }

  return { ok: true as const, counts, embeddingsOptIn: optIn };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return json(401, { error: "unauthorized" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const openAiKey = Deno.env.get("OPENAI_API_KEY") || "";
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json(500, { error: "server_misconfigured" });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return json(401, { error: "unauthorized" });
  const userId = userData.user.id;
  const email = String(userData.user.email || "").trim().toLowerCase();
  const isAdmin = email === ADMIN_EMAIL;
  const admin = createClient(supabaseUrl, serviceKey);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const action = String(body.action || "");

  if (action === "get_opt_in") {
    const embeddingsOptIn = await readOptIn(admin, userId);
    return json(200, { embeddingsOptIn });
  }

  if (action === "set_opt_in") {
    if (!isAdmin) return json(403, { error: "forbidden" });
    const next = Boolean(body.embeddingsOptIn);
    await writeOptIn(admin, userId, next);
    if (next) {
      const result = await reindexUser(admin, userId, openAiKey);
      return json(200, {
        embeddingsOptIn: true,
        backfill: result,
      });
    }
    return json(200, { embeddingsOptIn: false });
  }

  if (action === "reindex_user") {
    const result = await reindexUser(admin, userId, openAiKey);
    if (!result.ok) return json(500, result);
    return json(200, result);
  }

  if (action === "find_similar") {
    const substance =
      body.substance === "verre" ? "verre" : "cigarette";
    const queryText = normalizeIndexText(body.queryText);
    const limit = Math.min(MAX_SIMILAR, Math.max(1, Number(body.limit) || 5));
    const minScore =
      body.minScore === undefined || body.minScore === null
        ? DEFAULT_MIN_SCORE
        : Number(body.minScore);
    const excludeSourceId = body.excludeSourceId
      ? String(body.excludeSourceId)
      : null;
    const sourceTypes = Array.isArray(body.sourceTypes)
      ? body.sourceTypes.map(String)
      : ["envie"];
    if (!queryText) return json(400, { error: "query_required" });
    const optIn = await readOptIn(admin, userId);
    if (!optIn) return json(403, { error: "opt_in_off" });
    const feature = await loadFeature(admin);
    const embedded = await runOpenAiEmbedding({
      apiKey: openAiKey,
      model: feature.model,
      text: queryText,
      timeoutMs: feature.timeoutMs,
    });
    await logEmbedding(admin, {
      userId,
      model: embedded.model || feature.model,
      status: embedded.ok ? "ok" : embedded.error,
      tokensIn: embedded.ok ? embedded.tokensIn : null,
      durationMs: embedded.durationMs,
    });
    if (!embedded.ok) {
      return json(502, { error: embedded.error });
    }
    const { data: rows, error } = await admin
      .from("coach_memory_vectors")
      .select("source_type, source_id, substance, embedding")
      .eq("user_id", userId)
      .eq("substance", substance);
    if (error) return json(500, { error: "db_error" });

    const ranked = rankSimilarMemories({
      userId,
      substance,
      queryVector: embedded.embedding,
      rows: (rows || []).map((r) => ({
        userId,
        substance: String(r.substance),
        sourceType: String(r.source_type),
        sourceId: String(r.source_id),
        vector: parseEmbedding(r.embedding),
      })),
      limit,
      minScore,
      excludeSourceId,
      sourceTypes,
    });

    const envieIds = ranked
      .filter((r) => r.sourceType === "envie")
      .map((r) => r.sourceId);
    const checkinIds = ranked
      .filter((r) => r.sourceType === "checkin")
      .map((r) => r.sourceId);

    const sourcesByKey: Record<
      string,
      { text?: string; envieLocalDate?: string | null; openedAt?: number | null }
    > = {};

    if (envieIds.length) {
      const { data: envies } = await admin
        .from("coach_envies")
        .select("id, texte_valide, opened_at")
        .eq("user_id", userId)
        .in("id", envieIds);
      for (const row of envies || []) {
        // Pas de Jour local stocké sur coach_envies → null (pas de date UTC inventée).
        sourcesByKey[`envie:${row.id}`] = {
          text: normalizeIndexText(row.texte_valide),
          envieLocalDate: null,
          openedAt: (() => {
            const raw = row.opened_at;
            if (raw == null || raw === "") return null;
            const ms = typeof raw === "number" ? raw : Date.parse(String(raw));
            return Number.isFinite(ms) ? ms : null;
          })(),
        };
      }
    }
    if (checkinIds.length) {
      const { data: checkins } = await admin
        .from("coach_checkins")
        .select("id, note, local_date")
        .eq("user_id", userId)
        .in("id", checkinIds);
      for (const row of checkins || []) {
        sourcesByKey[`checkin:${row.id}`] = {
          text: normalizeIndexText(row.note),
          envieLocalDate: row.local_date ? String(row.local_date) : null,
        };
      }
    }

    const essaisByEnvieId: Record<
      string,
      Array<{
        essaiId: string;
        actionId?: string | null;
        localDate?: string | null;
        updatedAt?: number;
        verdict?: string | null;
      }>
    > = {};

    if (envieIds.length) {
      const { data: essais } = await admin
        .from("coach_essais")
        .select("id, envie_id, action_id, local_date, updated_at")
        .eq("user_id", userId)
        .in("envie_id", envieIds);
      const essaiIds = (essais || []).map((e) => String(e.id));
      const verdictByEssai = new Map<string, string>();
      if (essaiIds.length) {
        const { data: retours } = await admin
          .from("coach_retours")
          .select("essai_id, verdict, updated_at")
          .eq("user_id", userId)
          .in("essai_id", essaiIds);
        for (const r of retours || []) {
          if (r.essai_id) verdictByEssai.set(String(r.essai_id), String(r.verdict));
        }
      }
      for (const e of essais || []) {
        const envieId = String(e.envie_id);
        if (!essaisByEnvieId[envieId]) essaisByEnvieId[envieId] = [];
        essaisByEnvieId[envieId].push({
          essaiId: String(e.id),
          actionId: e.action_id ? String(e.action_id) : null,
          localDate: e.local_date ? String(e.local_date) : null,
          updatedAt: Number(e.updated_at) || 0,
          verdict: verdictByEssai.get(String(e.id)) || null,
        });
      }
    }

    const matches = buildSimilarSituations({
      ranked,
      sourcesByKey,
      essaisByEnvieId,
    });
    return json(200, { matches });
  }

  return json(400, { error: "unknown_action" });
});
