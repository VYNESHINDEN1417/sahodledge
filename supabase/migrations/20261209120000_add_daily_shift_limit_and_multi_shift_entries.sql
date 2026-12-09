-- Add an opt-in override for recording more than one shift per date.
alter table public.payroll_settings
  add column if not exists multi_shift_enabled boolean not null default false;

-- The original primary key allowed only one shift per date. Include time_in so
-- distinct shifts can coexist while preventing duplicate start times.
alter table public.payroll_shifts
  drop constraint if exists payroll_shifts_pkey;

alter table public.payroll_shifts
  add constraint payroll_shifts_pkey primary key (user_id, date, time_in);

-- Enforce the default one-shift-per-day rule in the database as well as the UI.
create or replace function public.enforce_payroll_daily_shift_limit()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_multi_shift_enabled boolean := false;
begin
  if tg_op = 'INSERT' then
    select coalesce(multi_shift_enabled, false)
      into v_multi_shift_enabled
      from public.payroll_settings
      where user_id = new.user_id;

    if not v_multi_shift_enabled and exists (
      select 1
      from public.payroll_shifts s
      where s.user_id = new.user_id
        and s.date = new.date
    ) then
      raise exception 'A shift is already recorded for this date. Enable multi-shift recording in Settings to add another.';
    end if;
  elsif tg_op = 'UPDATE' and new.date is distinct from old.date then
    select coalesce(multi_shift_enabled, false)
      into v_multi_shift_enabled
      from public.payroll_settings
      where user_id = new.user_id;

    if not v_multi_shift_enabled and exists (
      select 1
      from public.payroll_shifts s
      where s.user_id = new.user_id
        and s.date = new.date
        and not (s.date = old.date and s.time_in = old.time_in)
    ) then
      raise exception 'A shift is already recorded for this date. Enable multi-shift recording in Settings to add another.';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists enforce_payroll_daily_shift_limit on public.payroll_shifts;
create trigger enforce_payroll_daily_shift_limit
before insert or update of date on public.payroll_shifts
for each row
execute function public.enforce_payroll_daily_shift_limit();

-- Keep backup/restore compatible with multiple same-day shifts and the override.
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

  delete from public.payroll_shifts where user_id = v_user_id;

  insert into public.payroll_shifts (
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
