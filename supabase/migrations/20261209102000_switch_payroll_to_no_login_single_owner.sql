-- This app intentionally has one shared, no-login payroll ledger.
-- Anyone with the public app URL can read and modify this single ledger.
alter table public.payroll_settings drop constraint if exists payroll_settings_user_id_fkey;
alter table public.payroll_shifts drop constraint if exists payroll_shifts_user_id_fkey;

drop policy if exists "Users can view their own payroll settings" on public.payroll_settings;
drop policy if exists "Users can insert their own payroll settings" on public.payroll_settings;
drop policy if exists "Users can update their own payroll settings" on public.payroll_settings;
drop policy if exists "Users can view their own payroll shifts" on public.payroll_shifts;
drop policy if exists "Users can insert their own payroll shifts" on public.payroll_shifts;
drop policy if exists "Users can update their own payroll shifts" on public.payroll_shifts;
drop policy if exists "Users can delete their own payroll shifts" on public.payroll_shifts;

create policy "Public access to single-user payroll settings"
  on public.payroll_settings for all to anon, authenticated
  using (user_id = '00000000-0000-4000-8000-000000000001'::uuid)
  with check (user_id = '00000000-0000-4000-8000-000000000001'::uuid);

create policy "Public access to single-user payroll shifts"
  on public.payroll_shifts for all to anon, authenticated
  using (user_id = '00000000-0000-4000-8000-000000000001'::uuid)
  with check (user_id = '00000000-0000-4000-8000-000000000001'::uuid);

insert into public.payroll_settings (user_id)
values ('00000000-0000-4000-8000-000000000001'::uuid)
on conflict (user_id) do nothing;

drop trigger if exists on_auth_user_created_payroll_settings on auth.users;

grant select, insert, update, delete on public.payroll_settings to anon;
grant select, insert, update, delete on public.payroll_shifts to anon;

create or replace function public.restore_payroll(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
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
    user_id, daily_salary, overtime_rate, time_in, regular_end, time_format, updated_at
  ) values (
    v_user_id,
    coalesce((v_settings ->> 'daily_salary')::numeric, 600),
    coalesce((v_settings ->> 'overtime_rate')::numeric, 93),
    coalesce(v_settings ->> 'time_in', '07:00'),
    coalesce(v_settings ->> 'regular_end', '15:30'),
    coalesce(v_settings ->> 'time_format', '12'),
    now()
  )
  on conflict (user_id) do update set
    daily_salary = excluded.daily_salary,
    overtime_rate = excluded.overtime_rate,
    time_in = excluded.time_in,
    regular_end = excluded.regular_end,
    time_format = excluded.time_format,
    updated_at = now();

  delete from public.payroll_shifts where user_id = v_user_id;

  insert into public.payroll_shifts (
    user_id, date, time_in, time_out, regular, overtime_rate, regular_end, note
  )
  select
    v_user_id, x.date, x.time_in, x.time_out, x.regular,
    x.overtime_rate, x.regular_end, coalesce(x.note, '')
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
$$;

revoke all on function public.restore_payroll(jsonb) from public, authenticated;
grant execute on function public.restore_payroll(jsonb) to anon;
