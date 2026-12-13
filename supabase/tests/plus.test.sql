-- Tests für Auftrag 7 (Haushalt Plus)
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

insert into auth.users (id, email) values ('70000000-0000-0000-0000-00000000000a', 'olga@p7.test');

select pg_temp.als('70000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie O', 'Olga', array['renovation', 'savings'])::text;
select pg_temp.erwarte((select plus_until between now() + interval '29 days 23 hours' and now() + interval '30 days 1 hour'
  and plus_source = 'trial' from households), 'Neuer Haushalt: 30 Tage Plus gratis');
select pg_temp.erwarte(public.has_plus(pg_temp.c('hh')), 'Testphase zählt als Plus');

do $$ begin
  update households set plus_until = now() + interval '10 years' where id = pg_temp.c('hh');
  raise exception 'FEHLGESCHLAGEN: App kann Plus selbst verlängern';
exception when insufficient_privilege then raise notice 'ok: Plus kann nur der Server setzen';
end $$;

-- Während der Testphase: alles erfassen
with p as (insert into projects (household_id, title) values (pg_temp.c('hh'), 'Bad') returning id)
insert into ctx select 'bad', id::text from p;
with g as (insert into savings_goals (household_id, title, target_amount) values (pg_temp.c('hh'), 'Ferien', 2000) returning id)
insert into ctx select 'ferien', id::text from g;
with l as (insert into shopping_lists (household_id, name) values (pg_temp.c('hh'), 'Baumarkt') returning id)
insert into ctx select 'baumarkt', id::text from l;
insert into shopping_items (household_id, title, list_id) values (pg_temp.c('hh'), 'Silikon', pg_temp.c('baumarkt'));

-- Testphase vorbei
reset role;
update households set plus_until = now() - interval '1 day' where id = pg_temp.c('hh');
select pg_temp.als('70000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(not public.has_plus(pg_temp.c('hh')), 'Nach 30 Tagen kein Plus mehr');
select pg_temp.erwarte((select count(*) = 1 from projects) and (select count(*) = 1 from savings_goals)
  and (select count(*) = 1 from shopping_items where list_id = pg_temp.c('baumarkt')), 'Alles bleibt lesbar');

do $$
declare v_case text;
begin
  foreach v_case in array array['projekt', 'aufgabe', 'kosten', 'sparziel', 'einzahlung', 'liste', 'listeneintrag'] loop
    begin
      case v_case
        when 'projekt' then insert into projects (household_id, title) values (pg_temp.c('hh'), 'Küche');
        when 'aufgabe' then insert into tasks (household_id, module, project_id, title) values (pg_temp.c('hh'), 'renovation', pg_temp.c('bad'), 'Fliesen');
        when 'kosten' then insert into expenses (household_id, project_id, kind, title, amount) values (pg_temp.c('hh'), pg_temp.c('bad'), 'purchase', 'Farbe', 49.9);
        when 'sparziel' then insert into savings_goals (household_id, title, target_amount) values (pg_temp.c('hh'), 'Auto', 9000);
        when 'einzahlung' then insert into savings_deposits (household_id, goal_id, amount) values (pg_temp.c('hh'), pg_temp.c('ferien'), 100);
        when 'liste' then insert into shopping_lists (household_id, name) values (pg_temp.c('hh'), 'Apotheke');
        when 'listeneintrag' then insert into shopping_items (household_id, title, list_id) values (pg_temp.c('hh'), 'Dübel', pg_temp.c('baumarkt'));
      end case;
      raise exception 'FEHLGESCHLAGEN: % ohne Plus erfasst', v_case;
    exception when raise_exception then
      if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
      raise notice 'ok: % braucht Plus', v_case;
    end;
  end loop;
end $$;

-- Gratis bleibt gratis
insert into shopping_items (household_id, title) values (pg_temp.c('hh'), 'Milch');
insert into tasks (household_id, title) values (pg_temp.c('hh'), 'Abfall');
update projects set status = 'done' where id = pg_temp.c('bad');
select pg_temp.erwarte((select status = 'done' from projects where id = pg_temp.c('bad')), 'Bestehendes bleibt bearbeitbar');
select pg_temp.erwarte((select count(*) = 1 from shopping_items where list_id is null), 'Hauptliste und Ämtli bleiben gratis');

\echo 'ALLE TESTS BESTANDEN'
