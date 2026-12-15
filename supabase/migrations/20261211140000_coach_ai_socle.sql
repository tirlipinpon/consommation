-- CONSO-120 / CONSO-121 : Socle IA (config feature, prompts versionnés, journal)
-- Réutilise le modèle service-role de coach_ai_quota / coach_ai_idempotency (pas d’accès client).

create table if not exists public.coach_ai_quota (
  user_id uuid not null references auth.users (id) on delete cascade,
  substance text not null,
  local_date text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, substance, local_date)
);

alter table public.coach_ai_quota enable row level security;

create table if not exists public.coach_ai_idempotency (
  user_id uuid not null references auth.users (id) on delete cascade,
  idem_key text not null,
  response_ids jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, idem_key)
);

alter table public.coach_ai_idempotency enable row level security;

create table if not exists public.coach_ai_feature_config (
  feature_key text primary key,
  kind text not null check (kind in ('generation', 'embedding')),
  model text not null,
  max_output_tokens integer not null default 256,
  timeout_ms integer not null default 20000,
  tools_allowlist jsonb not null default '[]'::jsonb,
  active_prompt_version text null,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.coach_ai_feature_config enable row level security;

create table if not exists public.coach_ai_prompt_versions (
  feature_key text not null references public.coach_ai_feature_config (feature_key) on delete cascade,
  version text not null,
  system_text text not null,
  user_template text not null,
  created_at timestamptz not null default now(),
  primary key (feature_key, version)
);

alter table public.coach_ai_prompt_versions enable row level security;

create table if not exists public.coach_ai_call_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  feature_key text not null,
  kind text not null check (kind in ('generation', 'embedding')),
  model text not null,
  prompt_version text null,
  tokens_in integer null,
  tokens_out integer null,
  estimated_cost_usd numeric(12, 8) null,
  duration_ms integer null,
  status text not null,
  created_at timestamptz not null default now()
);

create index if not exists coach_ai_call_log_user_created
  on public.coach_ai_call_log (user_id, created_at desc);

create index if not exists coach_ai_call_log_feature_created
  on public.coach_ai_call_log (feature_key, created_at desc);

alter table public.coach_ai_call_log enable row level security;

-- Seed : envie_propose actif + stubs inactifs (bilans / chat)
insert into public.coach_ai_feature_config (
  feature_key, kind, model, max_output_tokens, timeout_ms, tools_allowlist, active_prompt_version, active
) values
  ('envie_propose', 'generation', 'gpt-4o-mini', 256, 20000, '[]'::jsonb, '2026-12-11.v1', true),
  ('bilan_hebdo', 'generation', 'gpt-4o-mini', 512, 30000, '[]'::jsonb, null, false),
  ('chat_libre', 'generation', 'gpt-4o-mini', 1024, 30000, '[]'::jsonb, null, false)
on conflict (feature_key) do nothing;

insert into public.coach_ai_prompt_versions (
  feature_key, version, system_text, user_template
) values (
  'envie_propose',
  '2026-12-11.v1',
  'Tu renvoies uniquement des IDs catalogue JSON.',
  E'Tu aides quelqu''un qui a une envie de consommer.\nRéponds UNIQUEMENT avec un JSON: {"ids":[...]} contenant 1 à 3 ids choisis STRICTEMENT dans cette liste:\n{{allowed_ids}}\nSubstance: {{substance}}\n{{mode_line}}\nTexte envie: {{texte_envie}}\nPas de texte libre. Pas d''ids hors liste.'
)
on conflict (feature_key, version) do nothing;
