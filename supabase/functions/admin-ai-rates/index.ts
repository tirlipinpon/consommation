import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  getDefaultProductModel,
  listCandidateModels,
  listModelRates,
  refreshModelRate,
  setDefaultProductModel,
} from "../coach-propose/model-rates.ts";

/** Même allowlist que js/compte-admin.js */
const ADMIN_EMAIL = "tonyski3d@gmail.com";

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
  const userId = userData.user.id;

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid_json" });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const action = String(body.action || "list");

  async function ratesPayload() {
    const listed = await listModelRates(admin);
    const candidates = await listCandidateModels(admin);
    const def = await getDefaultProductModel(admin);
    return {
      rates: listed.ok ? listed.rates : [],
      candidates,
      defaultProductModel: def.ok ? def.model : null,
    };
  }

  if (action === "list") {
    const listed = await listModelRates(admin);
    if (!listed.ok) return json(500, { error: listed.error });
    const payload = await ratesPayload();
    return json(200, payload);
  }

  if (action === "refresh") {
    const model = String(body.model || "").trim();
    if (!model) return json(400, { error: "model_required" });
    const result = await refreshModelRate({
      admin,
      userId,
      model,
      apiKey: Deno.env.get("OPENAI_API_KEY") || "",
    });
    const payload = await ratesPayload();
    if (!result.ok) {
      return json(502, {
        error: result.error,
        detail: result.detail || undefined,
        ...payload,
      });
    }
    return json(200, {
      ok: true,
      model,
      inPerMillionUsd: result.inPerMillionUsd,
      outPerMillionUsd: result.outPerMillionUsd,
      rateDate: result.rateDate,
      ...payload,
    });
  }

  if (action === "set_default") {
    const model = String(body.model || "").trim();
    if (!model) return json(400, { error: "model_required" });
    const result = await setDefaultProductModel(admin, model);
    const payload = await ratesPayload();
    if (!result.ok) {
      return json(400, { error: result.error, ...payload });
    }
    return json(200, { ok: true, defaultProductModel: result.model, ...payload });
  }

  return json(400, { error: "unknown_action" });
});
