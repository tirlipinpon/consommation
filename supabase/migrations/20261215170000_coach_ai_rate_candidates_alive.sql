-- Catalogue Tokens vivant : model_pricing + Envies → gpt-6-luna ;
-- purge tarifs des modèles retirés / bientôt coupés du sélecteur.

update public.coach_ai_feature_config
set model = 'gpt-6-luna',
    updated_at = now()
where feature_key in ('model_pricing', 'envie_propose');

delete from public.coach_ai_model_rates
where model in (
  'deepseek-chat',
  'deepseek-reasoner',
  'deepseek-v4-flash',
  'deepseek-v4-flash-vision-exp',
  'gpt-4o',
  'gpt-4o-2024-08-06',
  'gpt-4o-2024-11-20',
  'gpt-4o-mini',
  'gpt-4o-mini-2024-07-18',
  'gpt-4.1',
  'gpt-4.1-2025-04-14',
  'gpt-4.1-mini',
  'gpt-4.1-mini-2025-04-14'
);
