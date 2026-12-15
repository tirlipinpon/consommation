/** Faits de Justification (miroir js/coach-propose-justifications.js, ADR 0025). */

const VERDICT_RANK: Record<string, number> = {
  aide: 3,
  un_peu: 2,
  pas_aujourdhui: 1,
};

export type SituationLike = {
  actionId?: string | null;
  verdict?: string | null;
  essaiLocalDate?: string | null;
  envieLocalDate?: string | null;
  score?: number;
  text?: string;
};

export type JustificationFacts = {
  actionId: string;
  essaiLocalDate: string | null;
  envieLocalDate: string | null;
  retour: string | null;
};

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
    ...lines,
  ].join("\n");
}

export function justificationsToSnake(facts: JustificationFacts[]) {
  return facts.map((f) => ({
    action_id: f.actionId,
    essai_local_date: f.essaiLocalDate,
    envie_local_date: f.envieLocalDate,
    retour: f.retour,
  }));
}
