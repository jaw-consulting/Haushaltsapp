-- Testkunden Runde 23: Menüplan der Woche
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
  ('ef200000-0000-0000-0000-00000000000a', 'nina-menu@test'),
  ('ef200000-0000-0000-0000-00000000000b', 'fremd-menu@test');
select pg_temp.als('ef200000-0000-0000-0000-00000000000b');
insert into ctx select 'hh_f', public.create_household('Fremd', 'Fremd')::text;

select pg_temp.als('ef200000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie', 'Nina')::text;
insert into ctx select 'nina', id::text from members where household_id = pg_temp.c('hh');

with m as (insert into meals (household_id, day, title, ingredients)
  values (pg_temp.c('hh'), current_date, 'Spaghetti Bolognese', array['Spaghetti', 'Hackfleisch', 'Tomaten']) returning id)
insert into ctx select 'm1', id::text from m;
select pg_temp.erwarte((select created_by = pg_temp.c('nina') and cardinality(ingredients) = 3 from meals where id = pg_temp.c('m1')), 'Gericht eingetragen, created_by gesetzt');
update meals set day = current_date + 1, ingredients = array['Spaghetti'] where id = pg_temp.c('m1');
select pg_temp.erwarte((select day = current_date + 1 from meals where id = pg_temp.c('m1')), 'Gericht verschieben und ändern');
do $$ begin
  update meals set created_by = null where id = pg_temp.c('m1');
  raise exception 'FEHLGESCHLAGEN: created_by änderbar';
exception when insufficient_privilege then raise notice 'ok: created_by nicht änderbar';
end $$;
do $$ begin
  insert into meals (household_id, day, title) values (pg_temp.c('hh_f'), current_date, 'x');
  raise exception 'FEHLGESCHLAGEN: fremder Haushalt';
exception when insufficient_privilege then raise notice 'ok: kein Gericht in fremdem Haushalt';
end $$;
do $$ begin
  insert into meals (household_id, day, title) values (pg_temp.c('hh'), current_date, '  ');
  raise exception 'FEHLGESCHLAGEN: leerer Titel';
exception when check_violation then raise notice 'ok: Titel nötig';
end $$;

select pg_temp.als('ef200000-0000-0000-0000-00000000000b');
select pg_temp.erwarte(not exists (select 1 from meals where household_id = pg_temp.c('hh')), 'Fremde sehen keine Gerichte');
update meals set title = 'gehackt' where id = pg_temp.c('m1');
reset role;
select pg_temp.erwarte((select title = 'Spaghetti Bolognese' from meals where id = pg_temp.c('m1')), 'Fremde ändern nichts');

delete from households where id = pg_temp.c('hh');
select pg_temp.erwarte(not exists (select 1 from meals where household_id = pg_temp.c('hh')), 'Haushalt löschen nimmt Gerichte mit');
delete from households where id = pg_temp.c('hh_f');
delete from auth.users where email like '%-menu@test';
