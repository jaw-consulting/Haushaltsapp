-- Auftrag 6: Datenschutz (spec Abschnitt 7)
-- D8: Einwilligung zur anonymen Nutzungsstatistik pro Person. null = noch nicht gefragt (App fragt beim Einrichten).
alter table public.profiles
  add column analytics_consent boolean,
  add column analytics_consent_at timestamptz;

create or replace function public.profiles_consent_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.analytics_consent is distinct from (case when tg_op = 'UPDATE' then old.analytics_consent end) then
    new.analytics_consent_at := case when new.analytics_consent is null then null else now() end;
  end if;
  return new;
end $$;
create trigger profiles_consent_time before insert or update on public.profiles
  for each row execute function public.profiles_consent_time();
