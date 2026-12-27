-- KI-Entwurf im Bauplaner (spec 32), nur mit Abo «Ultra». Jeder Entwurf kostet Geld, darum zählt die Datenbank mit
-- und stoppt bei der Monatsgrenze. Gleiches Muster wie die Sprachsteuerung (voice_usage). Entwürfe liegen in drawings.

-- Nur die Anzahl, nie der Wunsch
create table public.build_usage (
  household_id uuid not null references public.households (id) on delete cascade,
  month date not null,
  used integer not null default 0,
  primary key (household_id, month)
);
alter table public.build_usage enable row level security;
revoke all on public.build_usage from anon, authenticated;

-- Entwürfe und Änderungen pro Monat und Haushalt. Zum Ändern reicht «create or replace» dieser Funktion.
create function public.build_limit() returns integer
language sql immutable set search_path = '' as $$ select 20 $$;
revoke execute on function public.build_limit() from public, anon, authenticated;

-- Stand für die App: Ultra aktiv, wie viele Entwürfe bleiben diesen Monat
create function public.build_state(p_household_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_active boolean;
  v_used integer;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Kein Zugriff.' using errcode = '42501';
  end if;
  select coalesce(ultra_until > now(), false) into v_active from public.households where id = p_household_id;
  select used into v_used from public.build_usage
   where household_id = p_household_id and month = date_trunc('month', now() at time zone 'Europe/Zurich')::date;
  return jsonb_build_object('active', v_active, 'left', greatest(0, public.build_limit() - coalesce(v_used, 0)));
end $$;
revoke execute on function public.build_state(uuid) from public, anon;
grant execute on function public.build_state(uuid) to authenticated;

-- Einen Entwurf verbrauchen: 'ok', 'limit' oder 'ultra_required'. Aufruf durch netlify/functions/build.mts mit dem Login der Person.
create function public.use_build(p_household_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_used integer;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Kein Zugriff.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.households where id = p_household_id and ultra_until > now()) then
    return 'ultra_required';
  end if;
  insert into public.build_usage as u (household_id, month, used)
  values (p_household_id, date_trunc('month', now() at time zone 'Europe/Zurich')::date, 1)
  on conflict (household_id, month) do update set used = u.used + 1 where u.used < public.build_limit()
  returning used into v_used;
  return case when v_used is null then 'limit' else 'ok' end;
end $$;
revoke execute on function public.use_build(uuid) from public, anon;
grant execute on function public.use_build(uuid) to authenticated;
