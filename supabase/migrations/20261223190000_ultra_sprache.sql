-- Abo «Ultra» mit KI-Sprachsteuerung (spec 27, Jamal 2026-12-23: «nur beim Abo Ultra»).
-- Ultra gilt pro Haushalt und wird wie Plus nur vom Server gesetzt, nie von der App. Keine Testphase.
-- Jeder KI-Befehl kostet Geld, darum zählt die Datenbank mit und stoppt bei der Monatsgrenze.

alter table public.households add column ultra_until timestamptz;
-- Falls Schreibrechte auf der ganzen Tabelle bestehen, schützt dieser Trigger das Feld trotzdem
create function public.households_ultra_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.ultra_until := null;
    elsif new.ultra_until is distinct from old.ultra_until then
      raise exception 'Ultra kann nur der Server setzen.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger households_ultra_guard before insert or update on public.households
  for each row execute function public.households_ultra_guard();

-- Nur die Anzahl, nie der gesprochene Text
create table public.voice_usage (
  household_id uuid not null references public.households (id) on delete cascade,
  month date not null,
  used integer not null default 0,
  primary key (household_id, month)
);
alter table public.voice_usage enable row level security;
revoke all on public.voice_usage from anon, authenticated;

-- Zum Ändern reicht «create or replace» dieser einen Funktion: best = Befehle pro Monat mit der stärksten KI, total = danach Schluss
create function public.voice_limits(out best integer, out total integer)
language sql immutable set search_path = '' as $$ select 100, 500 $$;
revoke execute on function public.voice_limits() from public, anon, authenticated;

-- Stand für die App: Ultra aktiv, wie viele Befehle bleiben diesen Monat
create function public.ultra_state(p_household_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_active boolean;
  v_used integer;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Kein Zugriff.' using errcode = '42501';
  end if;
  select coalesce(ultra_until > now(), false) into v_active from public.households where id = p_household_id;
  select used into v_used from public.voice_usage
   where household_id = p_household_id and month = date_trunc('month', now() at time zone 'Europe/Zurich')::date;
  return jsonb_build_object('active', v_active, 'left', greatest(0, (select total from public.voice_limits()) - coalesce(v_used, 0)));
end $$;
revoke execute on function public.ultra_state(uuid) from public, anon;
grant execute on function public.ultra_state(uuid) to authenticated;

-- Einen KI-Befehl verbrauchen: 'best' (stärkste KI), 'light' (günstige KI), 'limit' oder 'ultra_required'.
-- Aufruf durch netlify/functions/voice.mts mit dem Login der Person.
create function public.use_voice(p_household_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_used integer;
  v_best integer;
  v_total integer;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Kein Zugriff.' using errcode = '42501';
  end if;
  select best, total into v_best, v_total from public.voice_limits();
  if not exists (select 1 from public.households where id = p_household_id and ultra_until > now()) then
    return 'ultra_required';
  end if;
  insert into public.voice_usage as u (household_id, month, used)
  values (p_household_id, date_trunc('month', now() at time zone 'Europe/Zurich')::date, 1)
  on conflict (household_id, month) do update set used = u.used + 1 where u.used < v_total
  returning used into v_used;
  return case when v_used is null then 'limit' when v_used <= v_best then 'best' else 'light' end;
end $$;
revoke execute on function public.use_voice(uuid) from public, anon;
grant execute on function public.use_voice(uuid) to authenticated;
