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

const MINIMAL_TITLE = "Essai terminé";
const MINIMAL_BODY = "Ouvre l’app pour donner ton retour.";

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
  const token = authHeader.slice("Bearer ".length).trim();

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const cronSecret = Deno.env.get("PUSH_ESSAI_FIN_CRON_SECRET") || "";
  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json(500, { error: "server_misconfigured" });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const now = Date.now();
  let userFilter: string | null = null;

  if (cronSecret && token === cronSecret) {
    userFilter = null;
  } else {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return json(401, { error: "unauthorized" });
    }
    userFilter = userData.user.id;
  }

  let query = admin
    .from("coach_essai_fin_rappels")
    .select("id, user_id, push_requested, push_sent_at, ends_at, status")
    .eq("status", "active")
    .eq("push_requested", true)
    .is("push_sent_at", null)
    .lte("ends_at", now);

  if (userFilter) {
    query = query.eq("user_id", userFilter);
  }

  const { data: dueRows, error: listErr } = await query;
  if (listErr) {
    return json(500, { error: "list_failed", detail: listErr.message });
  }
  if (!dueRows?.length) {
    return json(200, { ok: true, sent: 0, rows: 0 });
  }

  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY") || "";
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY") || "";
  const vapidSubject =
    Deno.env.get("VAPID_SUBJECT") || "mailto:tonyski3d@gmail.com";
  if (!vapidPublic || !vapidPrivate) {
    return json(500, { error: "vapid_not_configured" });
  }
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  const payload = JSON.stringify({ title: MINIMAL_TITLE, body: MINIMAL_BODY });

  let sent = 0;
  const failures: { id: string; message?: string }[] = [];

  for (const row of dueRows) {
    const { data: subs, error: subErr } = await admin
      .from("push_subscriptions")
      .select("endpoint, p256dh, auth")
      .eq("user_id", row.user_id);
    if (subErr || !subs?.length) {
      failures.push({ id: row.id, message: "no_subscriptions" });
      continue;
    }

    let rowSent = 0;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
        );
        rowSent += 1;
        sent += 1;
      } catch (err: unknown) {
        const e = err as { statusCode?: number; message?: string };
        if (e.statusCode === 404 || e.statusCode === 410) {
          await admin
            .from("push_subscriptions")
            .delete()
            .eq("user_id", row.user_id)
            .eq("endpoint", sub.endpoint);
        }
      }
    }

    if (rowSent > 0) {
      await admin
        .from("coach_essai_fin_rappels")
        .update({ push_sent_at: now, updated_at: now })
        .eq("id", row.id);
    } else {
      failures.push({ id: row.id, message: "send_failed" });
    }
  }

  return json(200, {
    ok: true,
    sent,
    rows: dueRows.length,
    failed: failures.length,
    failures,
  });
});
