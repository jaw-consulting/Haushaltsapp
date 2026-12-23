-- Nutzertest R9 E30 (Erwachsene ohne Handy) und R2 E28 (letzte Person löscht den Haushalt)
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

insert into auth.users (id, email) values ('ce000000-0000-0000-0000-00000000000a', 'grosi@test');
select pg_temp.als('ce000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Grosi und Grosspapi', 'Rosmarie')::text;
with k as (insert into members (household_id, display_name, is_adult) values (pg_temp.c('hh'), 'Hans', true) returning id)
insert into ctx select 'hans', id::text from k;
with k as (insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Lio') returning id)
insert into ctx select 'lio', id::text from k;
select pg_temp.erwarte((select is_adult and share_weight = 1 from members where id = pg_temp.c('hans')), 'Erwachsener ohne Handy trägt mit (Gewicht 1)');
select pg_temp.erwarte((select not is_adult and share_weight = 0 from members where id = pg_temp.c('lio')), 'Kind wie bisher (Gewicht 0)');
update members set is_adult = false where id = pg_temp.c('hans');
select pg_temp.erwarte((select not is_adult from members where id = pg_temp.c('hans')), 'Erwachsen lässt sich ändern');

-- E28: Ämtli bei Hans, dann geht der ganze Haushalt
insert into tasks (household_id, title, assignee_id, assignment) values (pg_temp.c('hh'), 'Rasen mähen', pg_temp.c('hans'), 'person');
reset role;
delete from households where id = pg_temp.c('hh');
select pg_temp.erwarte(not exists (select 1 from members where household_id = pg_temp.c('hh')), 'E28: Haushalt mit Ämtli lässt sich ganz löschen');
