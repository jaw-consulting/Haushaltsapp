-- Tests für Auftrag 12, H1/H2 (Kategorien, Saison, Haushaltsprofil)
\set ON_ERROR_STOP 1
set timezone = 'Europe/Zurich';

create or replace function pg_temp.als(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), false);
  if p_user is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;
create or replace function pg_temp.erwarte(p_ok boolean, p_text text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FEHLGESCHLAGEN: %', p_text; end if;
  raise notice 'ok: %', p_text;
end $$;
create or replace function pg_temp.fehler(p_sql text, p_text text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then raise notice 'ok: %', p_text; return; end;
  raise exception 'FEHLGESCHLAGEN: % (kein Fehler)', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('b1000000-0000-0000-0000-0000000000a1', 'ada@saison.test'),
  ('b1000000-0000-0000-0000-0000000000b2', 'bea@saison.test');

select pg_temp.als('b1000000-0000-0000-0000-0000000000a1');
insert into ctx select 'hh', public.create_household('Saison', 'Ada')::text;
reset role;

-- season_due
select pg_temp.erwarte(public.season_due('2026-12-05', array[4,5,6,7,8,9,10]::smallint[]) = '2027-04-01', 'Dezember -> 1. April (Rasen)');
select pg_temp.erwarte(public.season_due('2026-05-10', array[4,5,6,7,8,9,10]::smallint[]) = '2026-05-10', 'in der Saison bleibt das Datum');
select pg_temp.erwarte(public.season_due('2026-12-05', null) = '2026-12-05', 'ohne Saison unverändert');
select pg_temp.erwarte(public.season_due('2026-05-01', array[10,11,12,1,2,3,4]::smallint[]) = '2026-10-01', 'Heizsaison über den Jahreswechsel');

-- Neue Kategorien und Saison beim Anlegen
select pg_temp.als('b1000000-0000-0000-0000-0000000000a1');
insert into tasks (household_id, title, category, effort, assignment, repeat_unit, repeat_every, due_on, season_months)
values (pg_temp.c('hh'), 'Rasen mähen', 'garden', 'm', 'open', 'week', 1, '2026-10-28', array[4,5,6,7,8,9,10]),
       (pg_temp.c('hh'), 'Reifendruck prüfen', 'vehicle', 's', 'open', 'month', 1, '2026-12-05', null);
select pg_temp.fehler($$insert into tasks (household_id, title, category, effort, assignment, repeat_unit, repeat_every, due_on, season_months)
  values (pg_temp.c('hh'), 'X', 'garden', 's', 'open', 'week', 1, '2026-12-05', array[13])$$, 'Monat 13 abgelehnt');
select pg_temp.fehler($$insert into tasks (household_id, title, category, effort, assignment, repeat_unit, repeat_every, due_on)
  values (pg_temp.c('hh'), 'X', 'unbekannt', 's', 'open', 'week', 1, '2026-12-05')$$, 'unbekannte Kategorie abgelehnt');

-- Abhaken: nächste Fälligkeit springt aus dem Winter in den April
insert into ctx select 'rasen', id::text from tasks where title = 'Rasen mähen';
select public.complete_task(pg_temp.c('rasen'));
select pg_temp.erwarte((select extract(month from due_on) = 4 and extract(day from due_on) = 1 from tasks where id = pg_temp.c('rasen')),
  'Rasen nach dem letzten Mähen im Oktober erst wieder im April');

-- Profil speichern
update households set profile = '{"home":"house","car":true,"kids":["baby"]}' where id = pg_temp.c('hh');
reset role;
select pg_temp.erwarte((select profile->>'home' = 'house' from households where id = pg_temp.c('hh')), 'Profil gespeichert');

-- Fremde dürfen das Profil nicht ändern
select pg_temp.als('b1000000-0000-0000-0000-0000000000b2');
update households set profile = '{"home":"apartment"}' where id = pg_temp.c('hh');
reset role;
select pg_temp.erwarte((select profile->>'home' = 'house' from households where id = pg_temp.c('hh')), 'Fremde ändern das Profil nicht');
