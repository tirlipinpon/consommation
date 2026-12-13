import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

/** Même allowlist que js/compte-admin.js — contrôle serveur, pas seulement la page. */
const ADMIN_EMAIL = "tonyski3d@gmail.com";

const FEATURES = ["envie_propose", "bilan_hebdo", "chat_libre"] as const;

const DEFAULTS: Record<string, { max: number; window: string }> = {
  envie_propose: { max: 1, window: "local_day" },
  bilan_hebdo: { max: 1, window: "civil_week" },
  chat_libre: { max: 0, window: "local_day" },
};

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

function addLocalDays(localDate: string, days: number) {
  const [y, m, d] = localDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${mm}-${dd}`;
}

function mondayOfLocalDate(localDate: string) {
  const [y, m, d] = localDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay() || 7;
  return addLocalDays(localDate, 1 - day);
}

function tzParts(date: Date, timeZone: string) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = Object.fromEntries(
    dtf.formatToParts(date).map((p) => [p.type, p.value]),
  );
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

function startOfLocalDayUtc(localDate: string, timeZone: string) {
  const [y, m, d] = localDate.split("-").map(Number);
  let utc = Date.UTC(y, m - 1, d, 0, 0, 0);
  const offsetAt = (ms: number) => {
    const parts = tzParts(new Date(ms), timeZone);
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    return asUtc - ms;
  };
  const offset = offsetAt(utc);
  utc -= offset;
  const offset2 = offsetAt(utc);
  if (offset2 !== offset) utc -= offset2 - offset;
  return new Date(utc);
}

type Policy = { featureKey: string; max: number; window: string };
type CallRow = {
  featureKey: string;
  status: string;
  kind?: string;
  createdAt: string;
  estimatedCostUsd?: number | null;
};

function summarize(
  policies: Policy[],
  calls: CallRow[],
  adminLocalDate: string,
  timeZone: string,
) {
  const weekStart = mondayOfLocalDate(adminLocalDate);
  return policies.map((policy) => {
    const start = policy.window === "civil_week"
      ? startOfLocalDayUtc(weekStart, timeZone)
      : startOfLocalDayUtc(adminLocalDate, timeZone);
    const end = policy.window === "civil_week"
      ? startOfLocalDayUtc(addLocalDays(weekStart, 7), timeZone)
      : startOfLocalDayUtc(addLocalDays(adminLocalDate, 1), timeZone);
    const matched = calls.filter((call) => {
      if (call.featureKey !== policy.featureKey) return false;
      if (call.kind === "embedding") return false;
      if (call.status !== "success") return false;
      const t = new Date(call.createdAt).getTime();
      return t >= start.getTime() && t < end.getTime();
    });
    const cost = matched.reduce(
      (sum, call) => sum + (Number(call.estimatedCostUsd) || 0),
      0,
    );
    return {
      featureKey: policy.featureKey,
      max: policy.max,
      successes: matched.length,
      costUsd: Math.round(cost * 1e8) / 1e8,
    };
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return json(401, { error: "unauthorized" });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json(500, { error: "server_misconfigured" });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return json(401, { error: "unauthorized" });
  const email = String(userData.user.email || "").trim().toLowerCase();
  if (email !== ADMIN_EMAIL) return json(403, { error: "forbidden" });

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const localDate = String(body.localDate || "");
  const timeZone = String(body.timeZone || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate) || timeZone.length < 1 || timeZone.length > 80) {
    return json(400, { error: "window_required" });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const action = String(body.action || "read");
  if (action === "set") {
    const featureKey = String(body.featureKey || "");
    const quotaMax = Number(body.quotaMax);
    if (!FEATURES.includes(featureKey as (typeof FEATURES)[number])) {
      return json(400, { error: "unknown_feature" });
    }
    if (!Number.isInteger(quotaMax) || quotaMax < 0 || quotaMax > 999) {
      return json(400, { error: "invalid_max" });
    }
    const { error } = await admin
      .from("coach_ai_feature_config")
      .update({ quota_max: quotaMax, updated_at: new Date().toISOString() })
      .eq("feature_key", featureKey);
    if (error) return json(500, { error: "update_failed" });
  } else if (action !== "read") {
    return json(400, { error: "unknown_action" });
  }

  const { data: configs, error: cfgErr } = await admin
    .from("coach_ai_feature_config")
    .select("feature_key, quota_max, quota_window")
    .in("feature_key", [...FEATURES]);
  if (cfgErr) return json(500, { error: "config_failed" });

  const policies: Policy[] = FEATURES.map((featureKey) => {
    const row = (configs || []).find((c) => c.feature_key === featureKey);
    const fallback = DEFAULTS[featureKey];
    return {
      featureKey,
      max: row?.quota_max == null ? fallback.max : Number(row.quota_max),
      window: row?.quota_window || fallback.window,
    };
  });

  const weekStart = startOfLocalDayUtc(mondayOfLocalDate(localDate), timeZone);
  const { data: rawCalls, error: callErr } = await admin
    .from("coach_ai_call_log")
    .select("feature_key, status, kind, created_at, estimated_cost_usd")
    .gte("created_at", weekStart.toISOString())
    .in("feature_key", [...FEATURES]);
  if (callErr) return json(500, { error: "log_failed" });

  const calls: CallRow[] = (rawCalls || []).map((row) => ({
    featureKey: String(row.feature_key),
    status: String(row.status),
    kind: row.kind == null ? undefined : String(row.kind),
    createdAt: String(row.created_at),
    estimatedCostUsd: row.estimated_cost_usd == null
      ? null
      : Number(row.estimated_cost_usd),
  }));

  return json(200, {
    lines: summarize(policies, calls, localDate, timeZone),
  });
});
