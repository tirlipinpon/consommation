-- CONSO-86 : sync Essai + lien retour / fin d'essai (ADR 0018)

create table if not exists public.coach_essais (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  envie_id uuid not null,
  action_id text not null,
  proposition_id uuid null,
  substance text null,
  local_date text null,
  updated_at bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists coach_essais_user_updated
  on public.coach_essais (user_id, updated_at);

alter table public.coach_essais enable row level security;

drop policy if exists coach_essais_select_own on public.coach_essais;
create policy coach_essais_select_own
  on public.coach_essais for select
  using (auth.uid() = user_id);

drop policy if exists coach_essais_insert_own on public.coach_essais;
create policy coach_essais_insert_own
  on public.coach_essais for insert
  with check (auth.uid() = user_id);

drop policy if exists coach_essais_update_own on public.coach_essais;
create policy coach_essais_update_own
  on public.coach_essais for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists coach_essais_delete_own on public.coach_essais;
create policy coach_essais_delete_own
  on public.coach_essais for delete
  using (auth.uid() = user_id);

alter table public.coach_retours add column if not exists essai_id uuid null;
alter table public.coach_retours add column if not exists proposition_id uuid null;
alter table public.coach_retours add column if not exists substance text null;
alter table public.coach_retours add column if not exists local_date text null;

alter table public.coach_essai_fin_rappels add column if not exists essai_id uuid null;
