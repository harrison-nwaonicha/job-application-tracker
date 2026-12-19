-- Local-only feature migration. Do not apply to production without separate approval.
-- Daily request counting is atomic and server-side; browser roles cannot read or modify it.
create table if not exists public.resume_ai_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  uses integer not null default 0 check (uses >= 0 and uses <= 50),
  primary key (user_id, usage_date)
);

alter table public.resume_ai_daily_usage enable row level security;

revoke all on table public.resume_ai_daily_usage from public, anon, authenticated;
grant all on table public.resume_ai_daily_usage to service_role;

create or replace function public.claim_resume_ai_use(p_user_id uuid, p_usage_date date)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  new_uses integer;
begin
  insert into public.resume_ai_daily_usage as usage_row (user_id, usage_date, uses)
  values (p_user_id, p_usage_date, 1)
  on conflict (user_id, usage_date)
  do update set uses = usage_row.uses + 1
  where usage_row.uses < 50
  returning uses into new_uses;

  -- No row is returned when the caller has already used all 50 requests.
  return new_uses;
end;
$$;

revoke all on function public.claim_resume_ai_use(uuid, date) from public, anon, authenticated;
grant execute on function public.claim_resume_ai_use(uuid, date) to service_role;
