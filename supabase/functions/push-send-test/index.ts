import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";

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

const MINIMAL_TITLE = "Rappel Consommation";
const MINIMAL_BODY = "Ouvre l’app pour voir ton rappel.";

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
  if (userErr || !userData.user) {
    return json(401, { error: "unauthorized" });
  }
  const userId = userData.user.id;

  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY") || "";
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY") || "";
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:tonyski3d@gmail.com";
  if (!vapidPublic || !vapidPrivate) {
    return json(500, { error: "vapid_not_configured" });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: rows, error: listErr } = await admin
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId);

  if (listErr) {
    return json(500, { error: "list_failed", detail: listErr.message });
  }
  if (!rows?.length) {
    return json(400, { error: "no_subscriptions" });
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  const payload = JSON.stringify({ title: MINIMAL_TITLE, body: MINIMAL_BODY });

  let sent = 0;
  const failures: { endpoint: string; statusCode?: number; message?: string }[] = [];

  for (const row of rows) {
    try {
      await webpush.sendNotification(
        {
          endpoint: row.endpoint,
          keys: { p256dh: row.p256dh, auth: row.auth },
        },
        payload,
      );
      sent += 1;
    } catch (err: unknown) {
      const e = err as { statusCode?: number; message?: string; body?: string };
      failures.push({
        endpoint: row.endpoint.slice(0, 48),
        statusCode: e.statusCode,
        message: e.message || String(err),
      });
      if (e.statusCode === 404 || e.statusCode === 410) {
        await admin
          .from("push_subscriptions")
          .delete()
          .eq("user_id", userId)
          .eq("endpoint", row.endpoint);
      }
    }
  }

  if (sent === 0) {
    return json(502, { error: "send_failed", failures });
  }
  return json(200, { ok: true, sent, failed: failures.length, failures });
});
