export const CATALOGUE_VERSION = "2026-03-10.v1";

export const CATALOGUE_IDS = [
  "walk_10",
  "water",
  "breath_3",
  "stretch",
  "fresh_air",
  "tea",
  "hands_busy",
  "message_friend",
  "delay_10",
  "chew_gum",
  "cold_water",
  "music_one",
] as const;

const CATALOGUE_SET = new Set<string>(CATALOGUE_IDS);

export function isCatalogueId(id: string): boolean {
  return CATALOGUE_SET.has(id);
}

export function filterProposeIds(opts: {
  candidates: string[];
  allowedCatalogueIds?: string[];
  persoIds?: string[];
  max?: number;
}): string[] {
  const allowedCat = new Set(
    (opts.allowedCatalogueIds || []).map(String).filter((id) => isCatalogueId(id)),
  );
  const perso = new Set((opts.persoIds || []).map(String).filter(Boolean));
  const out: string[] = [];
  const seen = new Set<string>();
  const max = opts.max ?? 3;

  for (const raw of opts.candidates || []) {
    const id = String(raw);
    if (!id || seen.has(id)) continue;
    const ok = (isCatalogueId(id) && allowedCat.has(id)) || perso.has(id);
    if (!ok) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}
