alter table public.payroll_settings
  add column if not exists monthly_tax_deduction numeric(12, 2) not null default 308;
