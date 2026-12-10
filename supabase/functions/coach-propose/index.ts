import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { CATALOGUE_IDS, filterProposeIds } from "./catalogue.ts";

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

async function callOpenAi(summary: Summary): Promise<string[]> {
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OPENAI_API_KEY missing");
  const model = Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini";
  const allowed = summary.idsCatalogueAutorises.filter((id) =>
    (CATALOGUE_IDS as readonly string[]).includes(id),
  );
  const prompt = [
    "Tu aides quelqu'un qui a une envie de consommer.",
    "Réponds UNIQUEMENT avec un JSON: {\"ids\":[...]} contenant 1 à 3 ids choisis STRICTEMENT dans cette liste:",
    JSON.stringify(allowed),
    `Substance: ${summary.substance}`,
    summary.mode ? `Mode: ${summary.mode}` : "",
    `Texte envie: ${summary.texteEnvieValide}`,
    "Pas de texte libre. Pas d'ids hors liste.",
  ]
    .filter(Boolean)
    .join("\n");

  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "Tu renvoies uniquement des IDs catalogue JSON." },
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`openai_${resp.status}:${text.slice(0, 200)}`);
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content || "{}";
  let parsed: { ids?: unknown };
  try {
    parsed = JSON.parse(content);
  } catch {
    parsed = {};
  }
  return asStringArray(parsed.ids);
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

  const { data: quotaRow } = await admin
    .from("coach_ai_quota")
    .select("user_id")
    .eq("user_id", userId)
    .eq("substance", summary.substance)
    .eq("local_date", summary.localDate)
    .maybeSingle();
  if (quotaRow) {
    return json(429, { error: "quota_exhausted", ids: [] });
  }

  let candidates: string[];
  try {
    candidates = await callOpenAi(summary);
  } catch (err) {
    console.error("openai", err);
    return json(502, { error: "provider_error" });
  }

  const ids = filterProposeIds({
    candidates,
    allowedCatalogueIds: summary.idsCatalogueAutorises,
    persoIds: summary.idsListePerso,
    max: 3,
  });

  const { error: idemErr } = await admin.from("coach_ai_idempotency").insert({
    user_id: userId,
    idem_key: idempotencyKey,
    response_ids: ids,
  });
  if (idemErr) {
    console.error("idempotency insert", idemErr);
    return json(500, { error: "idempotency_store_failed" });
  }

  const { error: quotaErr } = await admin.from("coach_ai_quota").insert({
    user_id: userId,
    substance: summary.substance,
    local_date: summary.localDate,
  });
  if (quotaErr) {
    console.error("quota insert", quotaErr);
    // response already idempotent; still return ids
  }

  return json(200, { ids });
});
