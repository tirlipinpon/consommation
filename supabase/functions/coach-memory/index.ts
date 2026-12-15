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

  const [eventsRes, zerosRes] = await Promise.all([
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
  ]);

  if (eventsRes.error) {
    console.error("events", eventsRes.error);
    return json(500, { error: "events_load_failed" });
  }
  if (zerosRes.error) {
    console.error("zeros", zerosRes.error);
    return json(500, { error: "zeros_load_failed" });
  }

  const events = (eventsRes.data || []).map((r) => ({
    type: r.type === "verre" ? "verre" : "cigarette",
    ts: Number(r.ts),
  }));
  const zeroDays = (zerosRes.data || []).map((r) => ({
    substance: r.substance === "verre" ? "verre" : "cigarette",
    localDate: String(r.local_date),
  }));

  const result = buildMemoryPack({
    profile,
    events,
    zeroDays,
    request: rangeRequest,
  });
  if (!result.ok) return json(400, { error: result.error });

  return json(200, { pack: result.pack });
});
