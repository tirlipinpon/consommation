-- CONSO-34 : Rappel fin d'essai ponctuel (hors des 3 slots récurrents)
create table if not exists public.coach_essai_fin_rappels (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  action_id text not null,
  envie_id uuid null,
  ends_at bigint not null,
  status text not null default 'active'
    check (status in ('active', 'cancelled', 'consumed')),
  push_requested boolean not null default false,
  push_sent_at bigint null,
  updated_at bigint not null,
  created_at timestamptz not null default now()
);

create index if not exists coach_essai_fin_rappels_user_ends
  on public.coach_essai_fin_rappels (user_id, ends_at)
  where status = 'active';

alter table public.coach_essai_fin_rappels enable row level security;

drop policy if exists coach_essai_fin_select_own on public.coach_essai_fin_rappels;
create policy coach_essai_fin_select_own
  on public.coach_essai_fin_rappels for select
  using (auth.uid() = user_id);

drop policy if exists coach_essai_fin_insert_own on public.coach_essai_fin_rappels;
create policy coach_essai_fin_insert_own
  on public.coach_essai_fin_rappels for insert
  with check (auth.uid() = user_id);

drop policy if exists coach_essai_fin_update_own on public.coach_essai_fin_rappels;
create policy coach_essai_fin_update_own
  on public.coach_essai_fin_rappels for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists coach_essai_fin_delete_own on public.coach_essai_fin_rappels;
create policy coach_essai_fin_delete_own
  on public.coach_essai_fin_rappels for delete
  using (auth.uid() = user_id);
