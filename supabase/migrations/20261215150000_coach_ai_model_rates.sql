-- CONSO-130 : Tarif modèle stocké (USD / 1M tokens, jour UTC)
-- Lecture / écriture service-role uniquement (comme le reste du Socle IA).

create table if not exists public.coach_ai_model_rates (
  model text primary key,
  in_per_million_usd numeric(12, 6) not null check (in_per_million_usd >= 0),
  out_per_million_usd numeric(12, 6) not null check (out_per_million_usd >= 0),
  rate_date text not null check (rate_date ~ '^\d{4}-\d{2}-\d{2}$'),
  updated_at timestamptz not null default now()
);

alter table public.coach_ai_model_rates enable row level security;
