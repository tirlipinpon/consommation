-- CONSO-88 : Mémoire sémantique (pgvector + Opt-in embeddings + feature active)

create extension if not exists vector;

create table if not exists public.coach_embeddings_opt_in (
  user_id uuid primary key references auth.users (id) on delete cascade,
  embeddings_opt_in boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.coach_embeddings_opt_in enable row level security;

drop policy if exists coach_embeddings_opt_in_select_own on public.coach_embeddings_opt_in;
create policy coach_embeddings_opt_in_select_own
  on public.coach_embeddings_opt_in
  for select
  using (auth.uid() = user_id);

-- Pas d’insert/update client : Edge (service role) seulement.

create table if not exists public.coach_memory_vectors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  substance text not null check (substance in ('cigarette', 'verre')),
  source_type text not null check (source_type in ('envie', 'checkin')),
  source_id text not null,
  model text not null,
  embedding vector(1536) not null,
  updated_at timestamptz not null default now(),
  unique (user_id, source_type, source_id)
);

create index if not exists coach_memory_vectors_user_substance
  on public.coach_memory_vectors (user_id, substance);

alter table public.coach_memory_vectors enable row level security;
-- Accès vecteurs : service role / Edge seulement (pas de policy client).

comment on table public.coach_memory_vectors is
  'Mémoire sémantique CONSO-88 : lien source + vecteur, pas de copie du texte.';

update public.coach_ai_feature_config
set active = true,
    model = coalesce(nullif(model, ''), 'text-embedding-3-small'),
    updated_at = now()
where feature_key = 'memoire_embedding';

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
  true,
  'On embedding model change: rebuild all vectors for the Compte (pgvector) before serving find_similar; log each batch as kind=embedding.'
)
on conflict (feature_key) do update
set kind = excluded.kind,
    model = excluded.model,
    active = true,
    reindex_hook = excluded.reindex_hook,
    updated_at = now();
