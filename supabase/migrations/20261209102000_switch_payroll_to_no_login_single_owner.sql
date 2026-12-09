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
