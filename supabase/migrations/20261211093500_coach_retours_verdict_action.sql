-- CONSO-32 : Retour d'essai structuré (Liste personnelle)
alter table public.coach_retours add column if not exists action_id text;
alter table public.coach_retours add column if not exists verdict text;
