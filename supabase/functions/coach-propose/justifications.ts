/** Faits de Justification (miroir js/coach-propose-justifications.js, ADR 0025). */

const VERDICT_RANK: Record<string, number> = {
  aide: 3,
  un_peu: 2,
  pas_aujourdhui: 1,
};

export type SituationLike = {
  actionId?: string | null;
  verdict?: string | null;
  verdicts?: string[] | null;
  essaiLocalDate?: string | null;
  envieLocalDate?: string | null;
  envieHour?: number | null;
  hour?: number | null;
  score?: number;
  text?: string;
};

export type JustificationFacts = {
  actionId: string;
  essaiLocalDate: string | null;
  envieLocalDate: string | null;
  retour: string | null;
  envieHour?: number | null;
};

function situationHour(situation: SituationLike | null | undefined): number | null {
  const raw = situation?.envieHour ?? situation?.hour;
  const h = Number(raw);
  if (!Number.isInteger(h) || h < 0 || h > 23) return null;
  return h;
}

export function creneauOfHour(hour: unknown): "matin" | "après-midi" | "soir" | "nuit" | null {
  const h = Number(hour);
  if (!Number.isInteger(h) || h < 0 || h > 23) return null;
  if (h >= 5 && h < 11) return "matin";
  if (h >= 11 && h < 17) return "après-midi";
  if (h >= 17 && h < 22) return "soir";
  return "nuit";
}

export function selectJustificationFacts(
  proposedIds: string[],
  situations: SituationLike[],
): JustificationFacts[] {
  const wanted = new Set((proposedIds || []).map(String).filter(Boolean));
  const best = new Map<
    string,
    JustificationFacts & { _rank: number; _score: number }
  >();

  for (const s of situations || []) {
    const actionId = s?.actionId != null ? String(s.actionId) : "";
    if (!actionId || !wanted.has(actionId)) continue;
    const retour =
      s.verdict != null && String(s.verdict) ? String(s.verdict) : null;
    if (!retour || !VERDICT_RANK[retour]) continue;
    const rank = VERDICT_RANK[retour];
    const score = Number(s.score) || 0;
    const prev = best.get(actionId);
    if (
      !prev ||
      rank > prev._rank ||
      (rank === prev._rank && score > prev._score)
    ) {
      best.set(actionId, {
        actionId,
        essaiLocalDate: s.essaiLocalDate || null,
        envieLocalDate: s.envieLocalDate || null,
        retour,
        envieHour: situationHour(s),
        _rank: rank,
        _score: score,
      });
    }
  }

  const out: JustificationFacts[] = [];
  for (const id of (proposedIds || []).map(String)) {
    const hit = best.get(id);
    if (!hit) continue;
    out.push({
      actionId: hit.actionId,
      essaiLocalDate: hit.essaiLocalDate,
      envieLocalDate: hit.envieLocalDate,
      retour: hit.retour,
      ...(hit.envieHour != null ? { envieHour: hit.envieHour } : {}),
    });
  }
  return out;
}

export function situationsPromptBlock(situations: SituationLike[]): string {
  if (!situations.length) return "";
  const lines = situations.slice(0, 5).map((s, i) => {
    const bits = [
      `#${i + 1}`,
      s.actionId ? `action=${s.actionId}` : "action=?",
      s.verdict ? `retour=${s.verdict}` : "retour=inconnu",
      s.verdicts && s.verdicts.length ? `suite=${s.verdicts.join(">")}` : null,
      situationHour(s) != null ? `heure=${situationHour(s)}` : null,
      s.essaiLocalDate || s.envieLocalDate
        ? `date=${s.essaiLocalDate || s.envieLocalDate}`
        : null,
      typeof s.score === "number" ? `score=${s.score.toFixed(2)}` : null,
      s.text ? `texte=${String(s.text).slice(0, 120)}` : null,
    ].filter(Boolean);
    return `- ${bits.join(" | ")}`;
  });
  return [
    "Situations passées similaires (faits ; oriente les ids ; n'invente rien) :",
    "Le serveur remettra en tête une aide claire du même moment de la journée.",
    ...lines,
  ].join("\n");
}

export function justificationsToSnake(facts: JustificationFacts[]) {
  return facts.map((f) => ({
    action_id: f.actionId,
    essai_local_date: f.essaiLocalDate,
    envie_local_date: f.envieLocalDate,
    retour: f.retour,
    ...(f.envieHour != null ? { envie_hour: f.envieHour } : {}),
  }));
}

type RankEvent = {
  actionId: string;
  verdict: string;
  hour: number | null;
  date: string;
  score: number;
  order: number;
  essaiLocalDate: string | null;
  envieLocalDate: string | null;
};

function situationEvents(situations: SituationLike[]): RankEvent[] {
  const events: RankEvent[] = [];
  for (const s of situations || []) {
    const actionId = s?.actionId != null ? String(s.actionId) : "";
    if (!actionId) continue;
    const verdicts = Array.isArray(s.verdicts) && s.verdicts.length
      ? s.verdicts.map((v) => String(v))
      : s.verdict
      ? [String(s.verdict)]
      : [];
    const hour = situationHour(s);
    const date = String(s.essaiLocalDate || s.envieLocalDate || "");
    verdicts.forEach((verdict, order) => {
      if (!VERDICT_RANK[verdict]) return;
      events.push({
        actionId,
        verdict,
        hour,
        date,
        score: Number(s.score) || 0,
        order,
        essaiLocalDate: s.essaiLocalDate || null,
        envieLocalDate: s.envieLocalDate || null,
      });
    });
  }
  events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const ha = a.hour == null ? -1 : a.hour;
    const hb = b.hour == null ? -1 : b.hour;
    if (ha !== hb) return ha - hb;
    return a.order - b.order;
  });
  return events;
}

function actionKind(actionId: string, events: RankEvent[], nowCreneau: string | null) {
  const mine = events.filter((e) => e.actionId === actionId);
  const same = mine.filter((e) => nowCreneau && creneauOfHour(e.hour) === nowCreneau);
  if (same.length) {
    const last = same[same.length - 1].verdict;
    const hadAide = same.some((e) => e.verdict === "aide");
    if (hadAide && last === "un_peu") return "faiblit";
    if (last === "aide") return "claire";
    if (last === "pas_aujourdhui") return "pas";
    if (last === "un_peu") return "faible";
  }
  if (mine.some((e) => creneauOfHour(e.hour) && creneauOfHour(e.hour) !== nowCreneau)) {
    return "autre";
  }
  return "aucun";
}

function factFromEvent(event: RankEvent): JustificationFacts {
  return {
    actionId: event.actionId,
    essaiLocalDate: event.essaiLocalDate,
    envieLocalDate: event.envieLocalDate,
    retour: event.verdict,
    envieHour: event.hour,
  };
}

function displayFact(
  actionId: string,
  kind: string,
  events: RankEvent[],
  nowCreneau: string | null,
): JustificationFacts | null {
  const mine = events.filter((e) => e.actionId === actionId);
  const same = mine.filter((e) => nowCreneau && creneauOfHour(e.hour) === nowCreneau);
  if (kind === "claire") {
    const aides = same.filter((e) => e.verdict === "aide").sort((a, b) =>
      b.score - a.score || (a.date < b.date ? 1 : -1)
    );
    return aides[0] ? factFromEvent(aides[0]) : null;
  }
  if (kind === "faiblit" || kind === "faible") {
    const ups = same.filter((e) => e.verdict === "un_peu");
    return ups.length ? factFromEvent(ups[ups.length - 1]) : null;
  }
  if (kind === "pas") {
    const bad = same.filter((e) => e.verdict === "pas_aujourdhui");
    return bad.length ? factFromEvent(bad[bad.length - 1]) : null;
  }
  if (kind === "autre") {
    const aides = mine.filter((e) => e.verdict === "aide").sort((a, b) =>
      b.score - a.score || (a.date < b.date ? 1 : -1)
    );
    return aides[0] ? factFromEvent(aides[0]) : null;
  }
  return null;
}

/** Miroir de orderProposeFromSituations (js/coach-propose-justifications.js, ADR 0026 / 0027). */
export function orderProposeFromSituations(input: {
  nowHour: number | null;
  situations?: SituationLike[];
  modelIds?: string[];
  allowedIds?: string[];
  max?: number;
  lieu?: "chez_toi" | "dehors" | "passe" | null;
}): { ids: string[]; justifications: JustificationFacts[]; ask: boolean } {
  const nowCreneau = creneauOfHour(input?.nowHour);
  const events = situationEvents(input?.situations || []);
  const allowed = new Set((input?.allowedIds || []).map(String).filter(Boolean));
  const max = Number.isInteger(input?.max) && (input.max as number) > 0
    ? (input.max as number)
    : 3;
  const claire = new Map<string, { score: number; date: string }>();
  for (const event of events) {
    if (actionKind(event.actionId, events, nowCreneau) !== "claire") continue;
    if (event.verdict !== "aide") continue;
    if (creneauOfHour(event.hour) !== nowCreneau) continue;
    const prev = claire.get(event.actionId);
    if (
      !prev ||
      event.score > prev.score ||
      (event.score === prev.score && event.date > prev.date)
    ) {
      claire.set(event.actionId, { score: event.score, date: event.date });
    }
  }
  const head = [...claire.entries()].sort((a, b) =>
    b[1].score - a[1].score || (a[1].date < b[1].date ? 1 : -1)
  )[0]?.[0] || null;
  const homeIds = new Set(["tea", "cold_water"]);
  const outsideIds = new Set(["walk_10", "fresh_air"]);
  const bestExcept = (excluded: Set<string>) => {
    let bestId: string | null = null;
    let bestScore = -Infinity;
    let bestDate = "";
    for (const [actionId, meta] of claire) {
      if (excluded.has(actionId)) continue;
      if (
        !bestId ||
        meta.score > bestScore ||
        (meta.score === bestScore && meta.date > bestDate)
      ) {
        bestId = actionId;
        bestScore = meta.score;
        bestDate = meta.date;
      }
    }
    return bestId;
  };
  const homeHead = bestExcept(outsideIds);
  const outsideHead = bestExcept(homeIds);
  const ask = Boolean(homeHead && outsideHead && homeHead !== outsideHead);
  let chosen = head;
  if (ask && input?.lieu === "chez_toi" && homeHead && allowed.has(homeHead)) {
    chosen = homeHead;
  } else if (ask && input?.lieu === "dehors" && outsideHead && allowed.has(outsideHead)) {
    chosen = outsideHead;
  }
  const ids: string[] = [];
  if (chosen && allowed.has(chosen)) ids.push(chosen);
  for (const raw of input?.modelIds || []) {
    const id = String(raw);
    if (!id || ids.includes(id) || !allowed.has(id)) continue;
    ids.push(id);
  }
  const ineligible = (id: string) =>
    ["pas", "faiblit", "autre", "faible"].includes(actionKind(id, events, nowCreneau));
  if (!chosen) {
    let guard = ids.length;
    while (
      guard-- > 0 &&
      ids.length > 1 &&
      ineligible(ids[0]) &&
      ids.some((id) => !ineligible(id))
    ) {
      const first = ids.shift();
      if (first) ids.push(first);
    }
  }
  const kept = ids.slice(0, max);
  const justifications: JustificationFacts[] = [];
  for (const id of kept) {
    const fact = displayFact(id, actionKind(id, events, nowCreneau), events, nowCreneau);
    if (fact) justifications.push(fact);
  }
  return { ids: kept, justifications, ask };
}
