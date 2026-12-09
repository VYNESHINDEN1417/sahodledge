-- Preserve the original one-row-per-day table for older deployments while
-- introducing a multi-entry table for the upgraded ledger.
alter table public.payroll_settings
  add column if not exists multi_shift_enabled boolean not null default false;

create table if not exists public.payroll_shift_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  date date not null,
  time_in text not null check (time_in ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  time_out text not null check (time_out ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and time_out >= time_in),
  regular numeric not null check (regular >= 0),
  overtime_rate numeric not null check (overtime_rate >= 0),
  regular_end text not null check (regular_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payroll_shift_entries_user_date_time_in_key unique (user_id, date, time_in)
);

alter table public.payroll_shift_entries enable row level security;

create policy "Public access to single-user payroll shift entries"
  on public.payroll_shift_entries
  for all
  to anon, authenticated
  using (user_id = '00000000-0000-4000-8000-000000000001'::uuid)
  with check (user_id = '00000000-0000-4000-8000-000000000001'::uuid);

grant select, insert, update, delete on public.payroll_shift_entries to anon, authenticated;

insert into public.payroll_shift_entries
  (user_id, date, time_in, time_out, regular, overtime_rate, regular_end, note, created_at, updated_at)
select user_id, date, time_in, time_out, regular, overtime_rate, regular_end, note, created_at, updated_at
from public.payroll_shifts
on conflict (user_id, date, time_in) do nothing;

create or replace function public.restore_payroll(payload jsonb)
returns void
language plpgsql
set search_path to ''
as $function$
declare
  v_user_id uuid := '00000000-0000-4000-8000-000000000001'::uuid;
  v_settings jsonb := payload -> 'settings';
begin
  if jsonb_typeof(payload) <> 'object'
     or jsonb_typeof(payload -> 'shifts') <> 'array'
     or jsonb_typeof(v_settings) <> 'object' then
    raise exception 'Invalid payroll backup payload';
  end if;

  insert into public.payroll_settings (
    user_id, daily_salary, overtime_rate, time_in, regular_end, time_format, multi_shift_enabled, updated_at
  ) values (
    v_user_id,
    coalesce((v_settings ->> 'daily_salary')::numeric, 600),
    coalesce((v_settings ->> 'overtime_rate')::numeric, 93),
    coalesce(v_settings ->> 'time_in', '07:00'),
    coalesce(v_settings ->> 'regular_end', '15:30'),
    coalesce(v_settings ->> 'time_format', '12'),
    coalesce((v_settings ->> 'multi_shift_enabled')::boolean, false),
    now()
  )
  on conflict (user_id) do update set
    daily_salary = excluded.daily_salary,
    overtime_rate = excluded.overtime_rate,
    time_in = excluded.time_in,
    regular_end = excluded.regular_end,
    time_format = excluded.time_format,
    multi_shift_enabled = excluded.multi_shift_enabled,
    updated_at = now();

  delete from public.payroll_shift_entries where user_id = v_user_id;

  insert into public.payroll_shift_entries (
    user_id, date, time_in, time_out, regular, overtime_rate, regular_end, note
  )
  select
    v_user_id, x.date, x.time_in, x.time_out, x.regular, x.overtime_rate, x.regular_end, coalesce(x.note, '')
  from jsonb_to_recordset(payload -> 'shifts') as x(
    date date,
    time_in text,
    time_out text,
    regular numeric,
    overtime_rate numeric,
    regular_end text,
    note text
  );
end;
$function$;

grant execute on function public.restore_payroll(jsonb) to anon, authenticated;
