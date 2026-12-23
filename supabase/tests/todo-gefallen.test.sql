-- Tests für die private To-do-Liste mit Gefallen (spec 26)
\set ON_ERROR_STOP 1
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
-- Der Befehl muss mit einem Fehler enden
create or replace function pg_temp.verboten(p_sql text, p_text text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok: % (%)', p_text, sqlerrm;
    return;
  end;
  raise exception 'FEHLGESCHLAGEN: %', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- Mami ist Admin, Papi und Tina haben ein Konto, Lia nicht; Fremd wohnt woanders
insert into auth.users (id, email) values
  ('d6000000-0000-0000-0000-00000000000a', 'mami26@test'), ('d6000000-0000-0000-0000-00000000000b', 'papi26@test'),
  ('d6000000-0000-0000-0000-00000000000c', 'tina26@test'), ('d6000000-0000-0000-0000-00000000000d', 'fremd26@test');
select pg_temp.als('d6000000-0000-0000-0000-00000000000d');
insert into ctx select 'hh2', public.create_household('Fremde', 'Fremd')::text;
select pg_temp.als('d6000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie T', 'Mami')::text;
reset role;
insert into ctx select 'mami', id::text from members where household_id = pg_temp.c('hh');
insert into ctx select 'fremd', id::text from members where household_id = pg_temp.c('hh2');
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'd6000000-0000-0000-0000-00000000000b', 'Papi') returning id)
insert into ctx select 'papi', id::text from m;
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'd6000000-0000-0000-0000-00000000000c', 'Tina') returning id)
insert into ctx select 'tina', id::text from m;
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), null, 'Lia') returning id)
insert into ctx select 'lia', id::text from m;

-- Privat: Papi schreibt, sonst sieht es niemand, auch nicht die Admin-Person
select pg_temp.als('d6000000-0000-0000-0000-00000000000b');
with t as (insert into todos (household_id, member_id, title) values (pg_temp.c('hh'), pg_temp.c('papi'), 'Paket zur Post') returning id)
insert into ctx select 't', id::text from t;
insert into todos (household_id, member_id, title) values (pg_temp.c('hh'), pg_temp.c('papi'), 'Geschenk für Mami');
select pg_temp.erwarte((select count(*) = 2 from todos), 'Papi sieht seine To-dos');
select pg_temp.als('d6000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((select count(*) = 0 from todos), 'Admin sieht keine fremden To-dos');
update todos set title = 'x'; delete from todos;
select pg_temp.verboten(format('insert into todos (household_id, member_id, title) values (%L, %L, ''x'')', pg_temp.c('hh'), pg_temp.c('papi')), 'niemand schreibt in fremde Listen');
select pg_temp.verboten(format('select public.set_todo_done(%L, true)', pg_temp.c('t')), 'fremdes To-do nicht abhakbar');
select pg_temp.verboten(format('select public.ask_favor(%L, %L)', pg_temp.c('t'), pg_temp.c('tina')), 'fremdes To-do nicht verschickbar');
select pg_temp.verboten(format('select public.answer_favor(%L, true)', pg_temp.c('t')), 'ohne Anfrage keine Zusage');
select pg_temp.als('d6000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select count(*) = 2 and bool_and(title <> 'x') from todos), 'nichts verändert oder gelöscht');
select pg_temp.verboten(format('insert into todos (household_id, member_id, title) values (%L, %L, ''x'')', pg_temp.c('hh2'), pg_temp.c('papi')), 'nicht in fremden Haushalt');
select pg_temp.verboten(format('update todos set favor_to = %L', pg_temp.c('mami')), 'Gefallen nur über die Funktionen');
select pg_temp.als(null);
select pg_temp.verboten('select count(*) from todos', 'ohne Login kein Zugriff');

-- Anfrage: nur an Personen mit Login im gleichen Haushalt
select pg_temp.als('d6000000-0000-0000-0000-00000000000b');
select pg_temp.verboten(format('select public.ask_favor(%L, %L)', pg_temp.c('t'), pg_temp.c('papi')), 'nicht an sich selbst');
select pg_temp.verboten(format('select public.ask_favor(%L, %L)', pg_temp.c('t'), pg_temp.c('lia')), 'nicht an Personen ohne Login');
select pg_temp.verboten(format('select public.ask_favor(%L, %L)', pg_temp.c('t'), pg_temp.c('fremd')), 'nicht an Fremde');
select public.ask_favor(pg_temp.c('t'), pg_temp.c('mami'));
select pg_temp.verboten(format('select public.ask_favor(%L, %L)', pg_temp.c('t'), pg_temp.c('tina')), 'nur eine Anfrage aufs Mal');
update todos set title = 'Etwas ganz anderes' where id = pg_temp.c('t');
select pg_temp.erwarte((select title = 'Paket zur Post' and favor_notify = 'asked' from todos where id = pg_temp.c('t')), 'Text ist während der Anfrage fest, Mitteilung wartet');
select pg_temp.als('d6000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from todos), 'Tina sieht die Anfrage an Mami nicht');
select pg_temp.verboten(format('select public.answer_favor(%L, true)', pg_temp.c('t')), 'Tina kann nicht für Mami zusagen');

-- Mami sieht nur das eine To-do, lehnt ab, danach ist es wieder privat
select pg_temp.als('d6000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((select count(*) = 1 and min(title) = 'Paket zur Post' from todos), 'Mami sieht genau das angefragte To-do');
select pg_temp.verboten(format('select public.set_todo_done(%L, true)', pg_temp.c('t')), 'abhaken erst nach Zusage');
delete from todos;
select public.answer_favor(pg_temp.c('t'), false);
select pg_temp.erwarte((select count(*) = 0 from todos), 'nach dem Ablehnen nicht mehr sichtbar');
select pg_temp.verboten(format('select public.answer_favor(%L, true)', pg_temp.c('t')), 'abgelehnt bleibt abgelehnt');
select pg_temp.als('d6000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select favor_status = 'declined' and favor_notify = 'declined' from todos where id = pg_temp.c('t')), 'Papi erfährt die Absage');

-- Neue Anfrage an Tina, zurückgezogen, dann Mami sagt zu und erledigt es
select public.ask_favor(pg_temp.c('t'), pg_temp.c('tina'));
select public.withdraw_favor(pg_temp.c('t'));
select public.ask_favor(pg_temp.c('t'), pg_temp.c('mami'));
select pg_temp.als('d6000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from todos), 'zurückgezogene Anfrage ist weg');
select pg_temp.als('d6000000-0000-0000-0000-00000000000a');
select public.answer_favor(pg_temp.c('t'), true);
select public.set_todo_done(pg_temp.c('t'), true);
select pg_temp.als('d6000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select done_by = pg_temp.c('mami') and favor_notify = 'done' from todos where id = pg_temp.c('t')), 'Papi sieht: Mami hat es erledigt');
select pg_temp.verboten(format('select public.withdraw_favor(%L)', pg_temp.c('t')), 'Erledigtes nicht zurückziehen');
select public.set_todo_done(pg_temp.c('t'), false);
select pg_temp.erwarte((select done_at is null and done_by is null and favor_status = 'accepted' from todos where id = pg_temp.c('t')), 'zurücknehmen lässt die Zusage stehen');

-- Austritt: Helferin geht, To-do bleibt und ist wieder frei; Verfasser geht, seine To-dos verschwinden
reset role;
update members set role = 'admin' where id = pg_temp.c('tina');
delete from members where id = pg_temp.c('mami');
select pg_temp.erwarte((select count(*) = 2 and bool_and(favor_to is null) from todos where household_id = pg_temp.c('hh')), 'Austritt der Helferin löscht nichts');
select pg_temp.als('d6000000-0000-0000-0000-00000000000b');
select public.ask_favor(pg_temp.c('t'), pg_temp.c('tina'));
reset role;
delete from members where id = pg_temp.c('papi');
select pg_temp.erwarte((select count(*) = 0 from todos where household_id = pg_temp.c('hh')), 'Austritt löscht die eigenen To-dos');
