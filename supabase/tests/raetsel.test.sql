-- Tests für das Rätsel vor der Belohnung (spec 25)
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
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('c7000000-0000-0000-0000-00000000000a', 'raetsel-a@test'),
  ('c7000000-0000-0000-0000-00000000000c', 'raetsel-c@test');
select pg_temp.als('c7000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie R', 'Mia')::text;
with k as (insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Lou') returning id)
insert into ctx select 'lou', id::text from k;
insert into ctx select 'mia', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Mia';

-- Altersspanne
select public.set_kid_age(pg_temp.c('lou'), '6-8');
select pg_temp.erwarte((select age_band = '6-8' from members where id = pg_temp.c('lou')), 'Altersspanne gespeichert');
do $$ begin
  perform public.set_kid_age(pg_temp.c('lou'), '7');
  raise exception 'FEHLGESCHLAGEN: genaues Alter gespeichert';
exception when check_violation then raise notice 'ok: nur Altersspannen erlaubt';
end $$;
do $$ begin
  perform public.set_kid_age(pg_temp.c('mia'), '12+');
  raise exception 'FEHLGESCHLAGEN: Alter für Erwachsene';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Altersspanne nur für Kinder';
end $$;

-- Rätsel erst mit genug Sternen
with r as (insert into kid_rewards (household_id, title, stars) values (pg_temp.c('hh'), 'Glace', 2) returning id)
insert into ctx select 'glace', id::text from r;
do $$ begin
  perform public.solve_reward_riddle(pg_temp.c('glace'), pg_temp.c('lou'));
  raise exception 'FEHLGESCHLAGEN: Rätsel ohne Sterne gelöst';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Rätsel erst mit genug Sternen';
end $$;
select public.gift_star(pg_temp.c('lou'), 'Test 1');
select public.gift_star(pg_temp.c('lou'), 'Test 2');
select public.solve_reward_riddle(pg_temp.c('glace'), pg_temp.c('lou'));
select public.solve_reward_riddle(pg_temp.c('glace'), pg_temp.c('lou'));
select pg_temp.erwarte((select count(*) = 1 from reward_riddles where member_id = pg_temp.c('lou')), 'Gelöst zählt einmal');
do $$ begin
  insert into reward_riddles (reward_id, member_id, household_id) values (pg_temp.c('glace'), pg_temp.c('mia'), pg_temp.c('hh'));
  raise exception 'FEHLGESCHLAGEN: direkt eingefügt';
exception when insufficient_privilege then raise notice 'ok: Lösung nur über die Funktion';
end $$;

-- Trennung
select pg_temp.als('c7000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from reward_riddles), 'Fremde sehen keine gelösten Rätsel');
do $$ begin
  perform public.solve_reward_riddle(pg_temp.c('glace'), pg_temp.c('lou'));
  raise exception 'FEHLGESCHLAGEN: fremdes Rätsel gelöst';
exception when no_data_found or sqlstate 'P0002' then raise notice 'ok: Fremde können nicht lösen';
end $$;
do $$ begin
  perform public.set_kid_age(pg_temp.c('lou'), '3-5');
  raise exception 'FEHLGESCHLAGEN: fremdes Alter geändert';
exception when no_data_found or sqlstate 'P0002' then raise notice 'ok: Fremde ändern kein Alter';
end $$;

-- Nach dem Einlösen braucht es ein neues Rätsel
select pg_temp.als('c7000000-0000-0000-0000-00000000000a');
select public.redeem_reward(pg_temp.c('glace'), pg_temp.c('lou'));
select pg_temp.erwarte((select count(*) = 0 from reward_riddles), 'Einlösen verbraucht das Rätsel');
reset role;

\echo 'ALLE TESTS BESTANDEN'
