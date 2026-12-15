-- model_pricing v2 : vérif web / refus si non confirmé (anti-invention)

insert into public.coach_ai_prompt_versions (
  feature_key, version, system_text, user_template
) values (
  'model_pricing',
  '2026-12-15.v2',
  'Tu vérifies le tarif public officiel USD pour 1 million de tokens (entrée et sortie). Utilise la recherche web sur les pages pricing du fournisseur quand c’est possible. Si tu confirmes le prix : {"verified":true,"in_per_million_usd":number,"out_per_million_usd":number}. Si tu ne peux pas confirmer (source absente, doute, modèle inconnu) : {"verified":false}. Interdit : inventer, estimer, extrapoler ou inventer des chiffres. JSON uniquement, pas de texte libre.',
  'Vérifie le tarif public actuel du modèle {{model}} en USD / 1M tokens. Réponds avec verified:true et in_per_million_usd / out_per_million_usd seulement si confirmé, sinon {"verified":false}.'
)
on conflict (feature_key, version) do update
set system_text = excluded.system_text,
    user_template = excluded.user_template;

update public.coach_ai_feature_config
set active_prompt_version = '2026-12-15.v2',
    model = 'gpt-4o',
    timeout_ms = 60000,
    max_output_tokens = 256,
    tools_allowlist = '["web_search"]'::jsonb,
    updated_at = now()
where feature_key = 'model_pricing';
