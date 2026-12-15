import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  buildMemoryPack,
  parseMemoryRequest,
  resolveMemoryPeriod,
} from "./pack.ts";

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

/** Bornes ts larges autour d’une plage YYYY-MM-DD (fuseau traité dans le pack). */
function roughTsBounds(from: string, to: string): { gte: number; lt: number } {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  const gte = Date.UTC(y1, m1 - 1, d1) - 2 * 86_400_000;
  const lt = Date.UTC(y2, m2 - 1, d2 + 1) + 2 * 86_400_000;
  return { gte, lt };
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
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!anonKey) {
    console.error("SUPABASE_ANON_KEY missing");
    return json(500, { error: "server_misconfigured" });
  }
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return json(401, { error: "unauthorized" });
  }
  const userId = userData.user.id;

  let bodyJson: unknown;
  try {
    bodyJson = await req.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }

  const parsed = parseMemoryRequest(bodyJson);
  if (!parsed.ok) return json(400, { error: parsed.error });

  const { data: profileRow, error: profileErr } = await userClient
    .from("coach_profiles")
    .select(
      "substance, mode, timezone, debut_abstinence, objectif_plafond_semaine, pending_objectif_plafond",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (profileErr) {
    console.error("coach_profiles", profileErr);
    return json(500, { error: "profile_load_failed" });
  }
  if (!profileRow) {
    return json(400, { error: "profile_required" });
  }

  const profile = {
    substance: profileRow.substance === "verre" ? "verre" : "cigarette",
    mode: profileRow.mode === "arret" ? "arret" : "reduction",
    timezone: String(profileRow.timezone || "UTC"),
    debutAbstinence: profileRow.debut_abstinence != null
      ? Number(profileRow.debut_abstinence)
      : null,
    objectifPlafondSemaine: profileRow.objectif_plafond_semaine != null
      ? Number(profileRow.objectif_plafond_semaine)
      : null,
    pendingObjectifPlafond: profileRow.pending_objectif_plafond != null
      ? Number(profileRow.pending_objectif_plafond)
      : null,
  };

  const period = resolveMemoryPeriod(parsed.value, profile.timezone);
  if (!period.ok) return json(400, { error: period.error });

  const { gte, lt } = roughTsBounds(period.value.from, period.value.to);
  const substance = profile.substance;
  const rangeRequest = {
    from: period.value.from,
    to: period.value.to,
  };

  const [
    eventsRes,
    zerosRes,
    plansRes,
    rappelsRes,
    essaiFinRes,
    essaisRes,
    retoursRes,
  ] = await Promise.all([
    userClient
      .from("events")
      .select("ts, type")
      .eq("user_id", userId)
      .eq("type", substance)
      .gte("ts", gte)
      .lt("ts", lt),
    userClient
      .from("coach_zero_days")
      .select("substance, local_date")
      .eq("user_id", userId)
      .eq("substance", substance)
      .gte("local_date", period.value.from)
      .lte("local_date", period.value.to),
    userClient
      .from("coach_plans")
      .select(
        "id, envie_id, proposition_id, action_id, libelle, rappel_at, duree_jours, updated_at",
      )
      .eq("user_id", userId),
    userClient
      .from("coach_rappels")
      .select(
        "id, label, kind, minute_of_day, enabled, last_ack_local_date, updated_at",
      )
      .eq("user_id", userId),
    userClient
      .from("coach_essai_fin_rappels")
      .select(
        "id, action_id, envie_id, essai_id, ends_at, status, push_requested, updated_at",
      )
      .eq("user_id", userId)
      .eq("status", "active"),
    userClient
      .from("coach_essais")
      .select(
        "id, envie_id, action_id, proposition_id, substance, local_date, updated_at",
      )
      .eq("user_id", userId)
      .gte("local_date", period.value.from)
      .lte("local_date", period.value.to),
    userClient
      .from("coach_retours")
      .select(
        "id, envie_id, action_id, verdict, essai_id, proposition_id, substance, local_date, updated_at",
      )
      .eq("user_id", userId)
      .gte("local_date", period.value.from)
      .lte("local_date", period.value.to),
  ]);

  if (eventsRes.error) {
    console.error("events", eventsRes.error);
    return json(500, { error: "events_load_failed" });
  }
  if (zerosRes.error) {
    console.error("zeros", zerosRes.error);
    return json(500, { error: "zeros_load_failed" });
  }
  if (plansRes.error) {
    console.error("plans", plansRes.error);
    return json(500, { error: "plans_load_failed" });
  }
  if (rappelsRes.error) {
    console.error("rappels", rappelsRes.error);
    return json(500, { error: "rappels_load_failed" });
  }
  if (essaiFinRes.error) {
    console.error("essai_fin", essaiFinRes.error);
    return json(500, { error: "essai_fin_load_failed" });
  }
  if (essaisRes.error) {
    console.error("essais", essaisRes.error);
    return json(500, { error: "essais_load_failed" });
  }
  if (retoursRes.error) {
    console.error("retours", retoursRes.error);
    return json(500, { error: "retours_load_failed" });
  }

  const events = (eventsRes.data || []).map((r) => ({
    type: r.type === "verre" ? "verre" : "cigarette",
    ts: Number(r.ts),
  }));
  const zeroDays = (zerosRes.data || []).map((r) => ({
    substance: r.substance === "verre" ? "verre" : "cigarette",
    localDate: String(r.local_date),
  }));
  const plans = (plansRes.data || []).map((r) => ({
    id: r.id,
    envieId: r.envie_id ? String(r.envie_id) : undefined,
    propositionId: r.proposition_id ? String(r.proposition_id) : undefined,
    actionId: String(r.action_id),
    libelle: String(r.libelle ?? ""),
    ...(r.rappel_at != null ? { rappelAt: Number(r.rappel_at) } : {}),
    ...(r.duree_jours != null ? { dureeJours: Number(r.duree_jours) } : {}),
    updatedAt: Number(r.updated_at),
  }));
  const rappels = (rappelsRes.data || []).map((r) => ({
    id: r.id,
    label: String(r.label ?? ""),
    kind: String(r.kind ?? ""),
    minuteOfDay: Number(r.minute_of_day),
    enabled: Boolean(r.enabled),
    ...(r.last_ack_local_date
      ? { lastAckLocalDate: String(r.last_ack_local_date) }
      : {}),
    updatedAt: Number(r.updated_at),
  }));
  const essaiFinRappels = (essaiFinRes.data || []).map((r) => ({
    id: r.id,
    actionId: String(r.action_id),
    ...(r.envie_id ? { envieId: String(r.envie_id) } : {}),
    ...(r.essai_id ? { essaiId: String(r.essai_id) } : {}),
    endsAt: Number(r.ends_at),
    status: r.status || "active",
    ...(r.push_requested ? { pushRequested: true } : {}),
    updatedAt: Number(r.updated_at),
  }));
  const essais = (essaisRes.data || []).map((r) => ({
    id: r.id,
    envieId: String(r.envie_id),
    actionId: String(r.action_id),
    ...(r.proposition_id ? { propositionId: String(r.proposition_id) } : {}),
    ...(r.substance ? { substance: String(r.substance) } : {}),
    ...(r.local_date ? { localDate: String(r.local_date) } : {}),
    updatedAt: Number(r.updated_at),
  }));
  const retours = (retoursRes.data || []).map((r) => ({
    id: r.id,
    ...(r.verdict ? { verdict: String(r.verdict) } : {}),
    ...(r.essai_id ? { essaiId: String(r.essai_id) } : {}),
    ...(r.action_id ? { actionId: String(r.action_id) } : {}),
    ...(r.envie_id ? { envieId: String(r.envie_id) } : {}),
    ...(r.proposition_id ? { propositionId: String(r.proposition_id) } : {}),
    ...(r.substance ? { substance: String(r.substance) } : {}),
    ...(r.local_date ? { localDate: String(r.local_date) } : {}),
    updatedAt: Number(r.updated_at),
  }));

  const result = buildMemoryPack({
    profile,
    events,
    zeroDays,
    request: rangeRequest,
    plans,
    rappels,
    essaiFinRappels,
    essais,
    retours,
  });
  if (!result.ok) return json(400, { error: result.error });

  return json(200, { pack: result.pack });
});
