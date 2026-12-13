-- Tests für Auftrag 4 (Sparziele)
\set ON_ERROR_STOP 1
set timezone = 'Europe/Zurich'; -- wie die App: "heute" ist Zürcher Datum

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
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('30000000-0000-0000-0000-00000000000a', 'jon@test'),
  ('30000000-0000-0000-0000-00000000000b', 'kim@test');

select pg_temp.als('30000000-0000-0000-0000-00000000000b');
insert into ctx select 'hh_k', public.create_household('Kim', 'Kim')::text;
do $$ begin
  insert into savings_goals (household_id, title, target_amount) values (pg_temp.c('hh_k'), 'Ferien', 1000);
  raise exception 'FEHLGESCHLAGEN: Sparziel ohne aktives Modul';
exception when raise_exception then raise notice 'ok: Sparziele nur mit aktivem Modul';
end $$;

select pg_temp.als('30000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Jon', 'Jon', array['savings'])::text;
reset role;
insert into ctx select 'jon', id::text from members where display_name = 'Jon';
select pg_temp.als('30000000-0000-0000-0000-00000000000a');
with g as (insert into savings_goals (household_id, title, target_amount, target_date)
           values (pg_temp.c('hh'), 'Velo', 2000, current_date + 200) returning id)
insert into ctx select 'goal', id::text from g;

insert into savings_deposits (household_id, goal_id, amount, member_id) values (pg_temp.c('hh'), pg_temp.c('goal'), 400, pg_temp.c('jon'));
select pg_temp.erwarte((select count(*) = 0 from savings_milestones), '20 %: noch kein Meilenstein');
insert into savings_deposits (household_id, goal_id, amount) values (pg_temp.c('hh'), pg_temp.c('goal'), 700);
select pg_temp.erwarte((select array_agg(percent order by percent) = array[25, 50] from savings_milestones), '55 %: Meilensteine 25 und 50 erreicht');
select pg_temp.erwarte(
  (select saved = 1100 and progress = 0.55 and per_month_needed > 0 and last_milestone = 50 from public.savings_summary(pg_temp.c('hh'))),
  'Übersicht: Stand, Fortschritt, Betrag pro Monat, letzter Meilenstein');
delete from savings_deposits where amount = 700;
insert into savings_deposits (household_id, goal_id, amount) values (pg_temp.c('hh'), pg_temp.c('goal'), 700);
select pg_temp.erwarte((select count(*) = 2 from savings_milestones), 'Meilensteine werden nicht doppelt gefeiert');
insert into savings_deposits (household_id, goal_id, amount) values (pg_temp.c('hh'), pg_temp.c('goal'), 5000);
select pg_temp.erwarte((select count(*) = 4 from savings_milestones), 'Ziel erreicht: alle vier Meilensteine');
select pg_temp.erwarte((select progress = 1 and per_month_needed is null from public.savings_summary(pg_temp.c('hh'))), 'Fortschritt bei 100 % gedeckelt');
do $$ begin
  insert into savings_deposits (household_id, goal_id, amount) values (pg_temp.c('hh'), pg_temp.c('goal'), 0);
  raise exception 'FEHLGESCHLAGEN: Einzahlung 0';
exception when check_violation then raise notice 'ok: Einzahlungen müssen positiv sein';
end $$;
do $$ begin
  insert into savings_milestones (goal_id, household_id, percent) values (pg_temp.c('goal'), pg_temp.c('hh'), 25);
  raise exception 'FEHLGESCHLAGEN: Meilenstein direkt angelegt';
exception when insufficient_privilege then raise notice 'ok: Meilensteine nur automatisch';
end $$;

-- Trennung
select pg_temp.als('30000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select count(*) = 0 from savings_goals) and (select count(*) = 0 from savings_deposits) and (select count(*) = 0 from savings_milestones),
  'Kim sieht keine Sparziele von Jon');
do $$ begin
  insert into savings_deposits (household_id, goal_id, amount) values (pg_temp.c('hh_k'), pg_temp.c('goal'), 10);
  raise exception 'FEHLGESCHLAGEN: Einzahlung auf fremdes Ziel';
exception when raise_exception then raise notice 'ok: keine Einzahlung auf fremde Ziele';
end $$;

\echo 'ALLE TESTS BESTANDEN'
