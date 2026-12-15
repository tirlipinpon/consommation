-- model_pricing : gpt-4o pour web_search Responses (meilleure vérif tarif)

update public.coach_ai_feature_config
set model = 'gpt-4o',
    updated_at = now()
where feature_key = 'model_pricing';
