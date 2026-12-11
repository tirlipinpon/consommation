-- CONSO-33 : kind + acquittement Jour local sur coach_rappels
alter table public.coach_rappels
  add column if not exists kind text not null default 'checkin',
  add column if not exists last_ack_local_date text;

alter table public.coach_rappels
  drop constraint if exists coach_rappels_kind_check;

alter table public.coach_rappels
  add constraint coach_rappels_kind_check
  check (kind in ('checkin', 'habitude', 'anticipation'));
