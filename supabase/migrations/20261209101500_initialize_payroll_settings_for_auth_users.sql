create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.create_default_payroll_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.payroll_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.create_default_payroll_settings() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_payroll_settings on auth.users;
create trigger on_auth_user_created_payroll_settings
  after insert on auth.users
  for each row execute function private.create_default_payroll_settings();

insert into public.payroll_settings (user_id)
select id from auth.users
on conflict (user_id) do nothing;
