-- CONSO-120 follow-up : prompt user versionné réel + stub embeddings + hook réindex

alter table public.coach_ai_feature_config
  add column if not exists reindex_hook text null;

update public.coach_ai_prompt_versions
set user_template = E'Tu aides quelqu''un qui a une envie de consommer.\nRéponds UNIQUEMENT avec un JSON: {"ids":[...]} contenant 1 à 3 ids choisis STRICTEMENT dans cette liste:\n{{allowed_ids}}\nSubstance: {{substance}}\n{{mode_line}}\nTexte envie: {{texte_envie}}\nPas de texte libre. Pas d''ids hors liste.'
where feature_key = 'envie_propose'
  and version = '2026-12-11.v1';

insert into public.coach_ai_feature_config (
  feature_key, kind, model, max_output_tokens, timeout_ms, tools_allowlist,
  active_prompt_version, active, reindex_hook
) values (
  'memoire_embedding',
  'embedding',
  'text-embedding-3-small',
  0,
  20000,
  '[]'::jsonb,
  null,
  false,
  'On embedding model change: rebuild all vectors for the Compte (pgvector) before serving find_similar; log each batch as kind=embedding.'
)
on conflict (feature_key) do update
set kind = excluded.kind,
    model = excluded.model,
    reindex_hook = excluded.reindex_hook,
    active = excluded.active;
