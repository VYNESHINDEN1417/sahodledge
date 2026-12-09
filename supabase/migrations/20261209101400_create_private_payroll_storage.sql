create table if not exists public.payroll_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_salary numeric(12,2) not null default 600 check (daily_salary >= 0),
  overtime_rate numeric(12,2) not null default 93 check (overtime_rate >= 0),
  time_in text not null default '07:00' check (time_in ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  regular_end text not null default '15:30' check (regular_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  time_format text not null default '12' check (time_format in ('12','24')),
  updated_at timestamptz not null default now()
);

create table if not exists public.payroll_shifts (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  time_in text not null check (time_in ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  time_out text not null check (time_out ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  regular numeric(12,2) not null check (regular >= 0),
  overtime_rate numeric(12,2) not null check (overtime_rate >= 0),
  regular_end text not null check (regular_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, date),
  check (time_out >= time_in)
);

create index if not exists payroll_shifts_user_date_idx
  on public.payroll_shifts (user_id, date desc);

alter table public.payroll_settings enable row level security;
alter table public.payroll_shifts enable row level security;

drop policy if exists "Users can view their own payroll settings" on public.payroll_settings;
create policy "Users can view their own payroll settings"
  on public.payroll_settings for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own payroll settings" on public.payroll_settings;
create policy "Users can insert their own payroll settings"
  on public.payroll_settings for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own payroll settings" on public.payroll_settings;
create policy "Users can update their own payroll settings"
  on public.payroll_settings for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can view their own payroll shifts" on public.payroll_shifts;
create policy "Users can view their own payroll shifts"
  on public.payroll_shifts for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own payroll shifts" on public.payroll_shifts;
create policy "Users can insert their own payroll shifts"
  on public.payroll_shifts for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own payroll shifts" on public.payroll_shifts;
create policy "Users can update their own payroll shifts"
  on public.payroll_shifts for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own payroll shifts" on public.payroll_shifts;
create policy "Users can delete their own payroll shifts"
  on public.payroll_shifts for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.payroll_settings to authenticated;
grant select, insert, update, delete on public.payroll_shifts to authenticated;

create or replace function public.restore_payroll(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_settings jsonb := payload -> 'settings';
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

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

revoke all on function public.restore_payroll(jsonb) from public, anon;
grant execute on function public.restore_payroll(jsonb) to authenticated;
