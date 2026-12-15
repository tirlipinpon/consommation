-- CONSO-137 : Fonctionnalité IA model_pricing (seed) — refresh tarif = CONSO-130
-- Hors quotas produit envie / bilan / chat (quota_max null).

insert into public.coach_ai_feature_config (
  feature_key,
  kind,
  model,
  max_output_tokens,
  timeout_ms,
  tools_allowlist,
  active_prompt_version,
  active,
  quota_max,
  quota_window,
  quota_scope
) values (
  'model_pricing',
  'generation',
  'gpt-4o-mini',
  64,
  15000,
  '[]'::jsonb,
  '2026-12-15.v1',
  true,
  null,
  'local_day',
  'account'
)
on conflict (feature_key) do update
set kind = excluded.kind,
    model = excluded.model,
    max_output_tokens = excluded.max_output_tokens,
    timeout_ms = excluded.timeout_ms,
    active_prompt_version = excluded.active_prompt_version,
    active = excluded.active,
    quota_max = excluded.quota_max,
    quota_window = excluded.quota_window,
    quota_scope = excluded.quota_scope;

insert into public.coach_ai_prompt_versions (
  feature_key, version, system_text, user_template
) values (
  'model_pricing',
  '2026-12-15.v1',
  'Tu renvoies uniquement un JSON: {"in_per_million_usd":number,"out_per_million_usd":number} — prix public courant USD pour 1 million de tokens entrée et sortie. Pas de texte libre.',
  'Quel est le tarif public actuel du modèle {{model}} en USD pour 1 million de tokens en entrée (in_per_million_usd) et en sortie (out_per_million_usd) ?'
)
on conflict (feature_key, version) do update
set system_text = excluded.system_text,
    user_template = excluded.user_template;
