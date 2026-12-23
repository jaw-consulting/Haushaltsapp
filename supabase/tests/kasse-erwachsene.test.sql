-- E30b: Erwachsene ohne Handy zählen in der Haushaltskasse, sind aber keine Kinder. Plus Sicherheits-Aufräumen.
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

insert into auth.users (id, email) values ('cf000000-0000-0000-0000-00000000000a', 'rosmarie@test');
select pg_temp.als('cf000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Grosseltern', 'Rosmarie', array['chores', 'savings', 'car'])::text;
with k as (insert into members (household_id, display_name, is_adult) values (pg_temp.c('hh'), 'Hans', true) returning id)
insert into ctx select 'hans', id::text from k;
with k as (insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Lio') returning id)
insert into ctx select 'lio', id::text from k;
insert into ctx select 'ros', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Rosmarie';

-- Kasse
insert into cash_deposits (household_id, member_id, amount, month) values (pg_temp.c('hh'), pg_temp.c('hans'), 300, date_trunc('month', current_date)::date);
select pg_temp.erwarte(true, 'Hans zahlt in die Kasse ein');
insert into ctx select 'e1', public.save_household_expense(pg_temp.c('hh'), 'Wocheneinkauf', 100, 'groceries', current_date, pg_temp.c('hans'))::text;
select pg_temp.erwarte((select count(*) = 2 and sum(amount) = 100 and bool_or(member_id = pg_temp.c('hans')) from expense_shares where expense_id = pg_temp.c('e1')),
  'Leere Aufteilung = beide Erwachsenen (mit und ohne Handy)');
select pg_temp.erwarte((select net = 350 from public.cash_balances(pg_temp.c('hh')) where member_id = pg_temp.c('hans')), 'Hans steht in der Abrechnung');
select pg_temp.erwarte(not exists (select 1 from public.cash_balances(pg_temp.c('hh')) where member_id = pg_temp.c('lio')), 'Kind nicht in der Abrechnung');
do $$ begin
  insert into cash_deposits (household_id, member_id, amount, month) values (pg_temp.c('hh'), pg_temp.c('lio'), 5, date_trunc('month', current_date)::date);
  raise exception 'FEHLGESCHLAGEN: Kind zahlt ein';
exception when raise_exception then raise notice 'ok: Kinder bleiben aus der Kasse';
end $$;
insert into recurring_expenses (household_id, title, amount, category, every_months, next_on, split_mode, split)
values (pg_temp.c('hh'), 'Krankenkasse Hans', 400, 'health', 1, current_date, 'amount',
  jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('hans'), 'value', 400)));
select pg_temp.erwarte(true, 'Fixkosten nur für Hans erlaubt');

-- Kinder-Funktionen
with t as (insert into tasks (household_id, title, assignment) values (pg_temp.c('hh'), 'Tisch decken', 'open') returning id)
insert into ctx select 't1', id::text from t;
select public.kid_claim(pg_temp.c('t1'), pg_temp.c('lio'));
select pg_temp.erwarte(true, 'Kind meldet Ämtli');
do $$ begin
  perform public.kid_claim(pg_temp.c('t1'), pg_temp.c('hans'));
  raise exception 'FEHLGESCHLAGEN: Hans als Kind';
exception when raise_exception then raise notice 'ok: Erwachsener ohne Handy ist kein Kind';
end $$;
do $$ begin
  perform public.gift_star(pg_temp.c('hans'), 'brav');
  raise exception 'FEHLGESCHLAGEN: Stern an Hans';
exception when sqlstate 'P0002' then raise notice 'ok: keine Kinder-Sterne für Erwachsene';
end $$;
select pg_temp.erwarte(not exists (select 1 from public.kid_stars(pg_temp.c('hh')) where member_id = pg_temp.c('hans')), 'Hans nicht in der Sterne-Liste');

-- Sicherheit aufräumen
select pg_temp.erwarte(not has_function_privilege('anon', 'public.share_review(uuid, date, date)', 'execute'), 'anon darf share_review nicht');
select pg_temp.erwarte(not has_table_privilege('anon', 'public.share_proposals', 'select'), 'anon liest share_proposals nicht');
reset role;
insert into auth.users (id, email) values ('cf000000-0000-0000-0000-00000000000b', 'fremd-e30b@test');
select pg_temp.als('cf000000-0000-0000-0000-00000000000b');
insert into ctx select 'hh_f', public.create_household('Fremd', 'Fremd')::text;
do $$ begin
  insert into areas (household_id, name, member_id) values (pg_temp.c('hh_f'), 'Küche', pg_temp.c('hans'));
  raise exception 'FEHLGESCHLAGEN: fremde Person im Ressort';
exception when raise_exception then raise notice 'ok: Ressort nur für Personen im eigenen Haushalt';
end $$;

\echo 'ALLE TESTS BESTANDEN'
