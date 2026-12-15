/** Miroir de js/coach-memory-pack.js (ADR 0019 / 0020, CONSO-87 / 135). */

const PRESETS = new Set([7, 30, 90]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SPAN_DAYS = 90;

export type DayState = "zero_confirme" | "conso" | "sans_saisie";

export type MemoryDay = {
  localDate: string;
  count: number;
  state: DayState;
};

export type MemoryCadre = {
  mode: "reduction" | "arret";
  objectifPlafondSemaine?: number;
  pendingObjectifPlafond?: number;
  debutAbstinence?: number;
};

export type MemoryPlan = {
  id: string;
  actionId: string;
  libelle: string;
  rappelAt?: number;
  dureeJours?: number;
  envieId?: string;
  propositionId?: string;
  updatedAt: number;
};

export type MemoryRappel = {
  id: string;
  label: string;
  kind: string;
  minuteOfDay: number;
  lastAckLocalDate?: string;
  updatedAt: number;
};

export type MemoryEssaiFin = {
  id: string;
  actionId: string;
  essaiId?: string;
  envieId?: string;
  endsAt: number;
  pushRequested?: boolean;
  updatedAt: number;
};

export type MemoryEssai = {
  id: string;
  envieId: string;
  actionId: string;
  propositionId?: string;
  substance?: string;
  localDate?: string;
  updatedAt: number;
};

export type MemoryRetour = {
  id: string;
  verdict?: string;
  essaiId?: string;
  actionId?: string;
  envieId?: string;
  propositionId?: string;
  substance?: string;
  localDate?: string;
  updatedAt: number;
};

export type MemoryPack = {
  substance: "cigarette" | "verre";
  timezone: string;
  from: string;
  to: string;
  total: number;
  days: MemoryDay[];
  cadre: MemoryCadre;
  plan: MemoryPlan | null;
  rappels: MemoryRappel[];
  essaiFinRappels: MemoryEssaiFin[];
  essais: MemoryEssai[];
  retours: MemoryRetour[];
};

export type CoachProfileRow = {
  substance: string;
  mode: string;
  timezone?: string | null;
  debutAbstinence?: number | null;
  objectifPlafondSemaine?: number | null;
  pendingObjectifPlafond?: number | null;
};

function formatLocalDate(ms: number, timeZone: string): string {
  const tz = timeZone && String(timeZone).trim() ? String(timeZone) : "UTC";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  if (!y || !m || !d) return "1970-01-01";
  return `${y}-${m}-${d}`;
}

function addCalendarDays(yyyyMmDd: string, days: number): string {
  const [y, m, d] = yyyyMmDd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function inclusiveDayCount(from: string, to: string): number {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.floor((b - a) / 86_400_000) + 1;
}

export function enumerateLocalDates(from: string, to: string): string[] {
  const out: string[] = [];
  let cur = from;
  while (cur <= to) {
    out.push(cur);
    cur = addCalendarDays(cur, 1);
  }
  return out;
}

function countCoachConsoOnLocalDay(
  events: { type?: string; ts: number }[],
  substance: string,
  timeZone: string,
  localDate: string,
): number {
  const track = substance === "verre" ? "verre" : "cigarette";
  let n = 0;
  for (const e of events || []) {
    if (e?.type !== track) continue;
    if (formatLocalDate(Number(e.ts), timeZone) === localDate) n += 1;
  }
  return n;
}

function substanceMatches(
  rowSubstance: string | null | undefined,
  profileSubstance: "cigarette" | "verre",
): boolean {
  if (rowSubstance == null || rowSubstance === "") return true;
  const s = rowSubstance === "verre" ? "verre" : "cigarette";
  return s === profileSubstance;
}

function inLocalWindow(
  localDate: string | null | undefined,
  from: string,
  to: string,
): boolean {
  if (!localDate || !DATE_RE.test(localDate)) return false;
  return localDate >= from && localDate <= to;
}

// deno-lint-ignore no-explicit-any
function snapshotActivePlan(plans: any[]): MemoryPlan | null {
  if (!Array.isArray(plans) || !plans.length) return null;
  const best = [...plans].sort(
    (a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0),
  )[0];
  if (!best?.id) return null;
  const out: MemoryPlan = {
    id: String(best.id),
    actionId: String(best.actionId),
    libelle: String(best.libelle ?? ""),
    updatedAt: Number(best.updatedAt),
  };
  if (best.rappelAt != null) out.rappelAt = Number(best.rappelAt);
  if (best.dureeJours != null) out.dureeJours = Number(best.dureeJours);
  if (best.envieId) out.envieId = String(best.envieId);
  if (best.propositionId) out.propositionId = String(best.propositionId);
  return out;
}

// deno-lint-ignore no-explicit-any
function snapshotRappels(rappels: any[]): MemoryRappel[] {
  if (!Array.isArray(rappels)) return [];
  const out: MemoryRappel[] = [];
  for (const r of rappels) {
    if (!r || r.enabled !== true) continue;
    const snap: MemoryRappel = {
      id: String(r.id),
      label: String(r.label ?? ""),
      kind: String(r.kind ?? ""),
      minuteOfDay: Number(r.minuteOfDay),
      updatedAt: Number(r.updatedAt),
    };
    if (r.lastAckLocalDate) snap.lastAckLocalDate = String(r.lastAckLocalDate);
    out.push(snap);
  }
  return out;
}

// deno-lint-ignore no-explicit-any
function snapshotEssaiFin(rows: any[]): MemoryEssaiFin[] {
  if (!Array.isArray(rows)) return [];
  const out: MemoryEssaiFin[] = [];
  for (const r of rows) {
    if (!r || (r.status || "active") !== "active") continue;
    const snap: MemoryEssaiFin = {
      id: String(r.id),
      actionId: String(r.actionId),
      endsAt: Number(r.endsAt),
      updatedAt: Number(r.updatedAt),
    };
    if (r.essaiId) snap.essaiId = String(r.essaiId);
    if (r.envieId) snap.envieId = String(r.envieId);
    if (r.pushRequested) snap.pushRequested = true;
    out.push(snap);
  }
  return out;
}

function snapshotEssais(
  // deno-lint-ignore no-explicit-any
  essais: any[],
  substance: "cigarette" | "verre",
  from: string,
  to: string,
): MemoryEssai[] {
  if (!Array.isArray(essais)) return [];
  const out: MemoryEssai[] = [];
  for (const e of essais) {
    if (!e?.id) continue;
    if (!inLocalWindow(e.localDate, from, to)) continue;
    if (!substanceMatches(e.substance, substance)) continue;
    const snap: MemoryEssai = {
      id: String(e.id),
      envieId: String(e.envieId),
      actionId: String(e.actionId),
      updatedAt: Number(e.updatedAt),
    };
    if (e.propositionId) snap.propositionId = String(e.propositionId);
    if (e.substance) snap.substance = String(e.substance);
    if (e.localDate) snap.localDate = String(e.localDate);
    out.push(snap);
  }
  return out;
}

function snapshotRetours(
  // deno-lint-ignore no-explicit-any
  retours: any[],
  substance: "cigarette" | "verre",
  from: string,
  to: string,
): MemoryRetour[] {
  if (!Array.isArray(retours)) return [];
  const out: MemoryRetour[] = [];
  for (const r of retours) {
    if (!r?.id) continue;
    if (!inLocalWindow(r.localDate, from, to)) continue;
    if (!substanceMatches(r.substance, substance)) continue;
    const snap: MemoryRetour = {
      id: String(r.id),
      updatedAt: Number(r.updatedAt),
    };
    if (r.verdict) snap.verdict = String(r.verdict);
    if (r.essaiId) snap.essaiId = String(r.essaiId);
    if (r.actionId) snap.actionId = String(r.actionId);
    if (r.envieId) snap.envieId = String(r.envieId);
    if (r.propositionId) snap.propositionId = String(r.propositionId);
    if (r.substance) snap.substance = String(r.substance);
    if (r.localDate) snap.localDate = String(r.localDate);
    out.push(snap);
  }
  return out;
}

export function parseMemoryRequest(
  raw: unknown,
):
  | { ok: true; value: { period?: 7 | 30 | 90; from?: string; to?: string } }
  | { ok: false; error: string } {
  if (raw == null || typeof raw !== "object") {
    return { ok: false, error: "body_required" };
  }
  const b = raw as Record<string, unknown>;
  const hasFrom = b.from != null || b.fromDate != null;
  const hasTo = b.to != null || b.toDate != null;
  if (hasFrom || hasTo) {
    const from = String(b.from ?? b.fromDate ?? "").trim();
    const to = String(b.to ?? b.toDate ?? "").trim();
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return { ok: false, error: "period_invalid" };
    }
    return { ok: true, value: { from, to } };
  }
  const period = Number(b.period ?? b.days);
  if (!PRESETS.has(period)) {
    return { ok: false, error: "period_invalid" };
  }
  return { ok: true, value: { period: period as 7 | 30 | 90 } };
}

export function resolveMemoryPeriod(
  request: { period?: 7 | 30 | 90; from?: string; to?: string },
  timeZone: string,
  now = Date.now(),
):
  | { ok: true; value: { from: string; to: string; dayCount: number } }
  | { ok: false; error: string } {
  const tz = timeZone && String(timeZone).trim() ? String(timeZone) : "UTC";
  let from: string;
  let to: string;
  if (request.from && request.to) {
    from = request.from;
    to = request.to;
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
      return { ok: false, error: "period_invalid" };
    }
    if (from > to) return { ok: false, error: "period_invalid" };
  } else if (request.period && PRESETS.has(request.period)) {
    to = formatLocalDate(now, tz);
    from = addCalendarDays(to, -(request.period - 1));
  } else {
    return { ok: false, error: "period_invalid" };
  }
  const dayCount = inclusiveDayCount(from, to);
  if (dayCount < 1) return { ok: false, error: "period_invalid" };
  if (dayCount > MAX_SPAN_DAYS) return { ok: false, error: "period_too_long" };
  return { ok: true, value: { from, to, dayCount } };
}

export function buildMemoryPack(input: {
  profile: CoachProfileRow | null | undefined;
  events: { type?: string; ts: number }[];
  zeroDays: { substance?: string; localDate: string }[];
  request: { period?: 7 | 30 | 90; from?: string; to?: string } | unknown;
  now?: number;
  // deno-lint-ignore no-explicit-any
  plans?: any[];
  // deno-lint-ignore no-explicit-any
  rappels?: any[];
  // deno-lint-ignore no-explicit-any
  essaiFinRappels?: any[];
  // deno-lint-ignore no-explicit-any
  essais?: any[];
  // deno-lint-ignore no-explicit-any
  retours?: any[];
}): { ok: true; pack: MemoryPack } | { ok: false; error: string } {
  const profile = input.profile;
  if (!profile) return { ok: false, error: "profile_required" };

  let request: { period?: 7 | 30 | 90; from?: string; to?: string };
  if (
    input.request &&
    typeof input.request === "object" &&
    ("period" in input.request || "from" in input.request || "to" in input.request)
  ) {
    request = input.request as {
      period?: 7 | 30 | 90;
      from?: string;
      to?: string;
    };
  } else {
    const parsed = parseMemoryRequest(input.request);
    if (!parsed.ok) return parsed;
    request = parsed.value;
  }

  const tz =
    profile.timezone && String(profile.timezone).trim()
      ? String(profile.timezone)
      : "UTC";
  const substance = profile.substance === "verre" ? "verre" : "cigarette";
  const period = resolveMemoryPeriod(request, tz, input.now);
  if (!period.ok) return period;

  const { from, to } = period.value;
  const dates = enumerateLocalDates(from, to);
  const zeroSet = new Set(
    (input.zeroDays || [])
      .filter((z) =>
        (z.substance === "verre" ? "verre" : "cigarette") === substance
      )
      .map((z) => z.localDate),
  );

  const days: MemoryDay[] = [];
  let total = 0;
  for (const localDate of dates) {
    const count = countCoachConsoOnLocalDay(
      input.events || [],
      substance,
      tz,
      localDate,
    );
    total += count;
    let state: DayState = "sans_saisie";
    if (count > 0) state = "conso";
    else if (zeroSet.has(localDate)) state = "zero_confirme";
    days.push({ localDate, count, state });
  }

  const mode = profile.mode === "arret" ? "arret" : "reduction";
  const cadre: MemoryCadre = { mode };
  if (mode === "arret") {
    if (typeof profile.debutAbstinence === "number") {
      cadre.debutAbstinence = profile.debutAbstinence;
    }
  } else {
    if (typeof profile.objectifPlafondSemaine === "number") {
      cadre.objectifPlafondSemaine = profile.objectifPlafondSemaine;
    }
    if (typeof profile.pendingObjectifPlafond === "number") {
      cadre.pendingObjectifPlafond = profile.pendingObjectifPlafond;
    }
  }

  return {
    ok: true,
    pack: {
      substance,
      timezone: tz,
      from,
      to,
      total,
      days,
      cadre,
      plan: snapshotActivePlan(input.plans || []),
      rappels: snapshotRappels(input.rappels || []),
      essaiFinRappels: snapshotEssaiFin(input.essaiFinRappels || []),
      essais: snapshotEssais(input.essais || [], substance, from, to),
      retours: snapshotRetours(input.retours || [], substance, from, to),
    },
  };
}
