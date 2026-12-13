-- CONSO-94 : le quota produit devient un nombre de réussites par fonction,
-- distinct du journal d’appels. L’ancien drapeau (une ligne = une réussite envie)
-- est conservé : success_count = 1, scope = substance, fenêtre = jour local.

alter table public.coach_ai_feature_config
  add column if not exists quota_max integer,
  add column if not exists quota_window text,
  add column if not exists quota_scope text;

update public.coach_ai_feature_config
set quota_max = 1, quota_window = 'local_day', quota_scope = 'substance'
where feature_key = 'envie_propose' and quota_max is null;

update public.coach_ai_feature_config
set quota_max = 1, quota_window = 'civil_week', quota_scope = 'substance'
where feature_key = 'bilan_hebdo' and quota_max is null;

update public.coach_ai_feature_config
set quota_max = 0, quota_window = 'local_day', quota_scope = 'account'
where feature_key = 'chat_libre' and quota_max is null;

alter table public.coach_ai_quota
  add column if not exists feature_key text not null default 'envie_propose',
  add column if not exists scope_key text,
  add column if not exists window_key text,
  add column if not exists success_count integer not null default 1;

update public.coach_ai_quota
set scope_key = substance,
    window_key = local_date,
    success_count = 1
where scope_key is null or window_key is null;

alter table public.coach_ai_quota
  alter column scope_key set not null,
  alter column window_key set not null;

alter table public.coach_ai_quota drop constraint if exists coach_ai_quota_pkey;

alter table public.coach_ai_quota
  add constraint coach_ai_quota_pkey
  primary key (user_id, feature_key, scope_key, window_key);
