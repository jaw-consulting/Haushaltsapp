-- Tests für Auftrag 14 (Haushaltskasse)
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
  ('b7000000-0000-0000-0000-00000000000a', 'sara@test'),
  ('b7000000-0000-0000-0000-00000000000b', 'tim@test'),
  ('b7000000-0000-0000-0000-00000000000c', 'fremd2@test');

select pg_temp.als('b7000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_f', public.create_household('Fremd', 'Fremd', array['chores', 'savings'])::text;

select pg_temp.als('b7000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('WG', 'Sara', array['chores', 'savings'])::text;
with k as (insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Kind') returning id)
insert into ctx select 'kind', id::text from k;
reset role;
insert into ctx select 'sara', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Sara';
insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'b7000000-0000-0000-0000-00000000000b', 'Tim');
insert into ctx select 'tim', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Tim';
select pg_temp.als('b7000000-0000-0000-0000-00000000000a');

-- K1: Einzahlungen
insert into cash_plans (household_id, member_id, amount) values (pg_temp.c('hh'), pg_temp.c('sara'), 600), (pg_temp.c('hh'), pg_temp.c('tim'), 400);
insert into cash_deposits (household_id, member_id, amount, month) values
  (pg_temp.c('hh'), pg_temp.c('sara'), 600, date_trunc('month', current_date)::date),
  (pg_temp.c('hh'), pg_temp.c('tim'), 400, date_trunc('month', current_date)::date);
do $$ begin
  insert into cash_deposits (household_id, member_id, amount, month) values (pg_temp.c('hh'), pg_temp.c('kind'), 5, date_trunc('month', current_date)::date);
  raise exception 'FEHLGESCHLAGEN: Kind zahlt ein';
exception when raise_exception then raise notice 'ok: Kinder haben nichts mit der Kasse zu tun';
end $$;

-- K2: Ausgaben mit Aufteilung
insert into ctx select 'e1', public.save_household_expense(pg_temp.c('hh'), 'Wocheneinkauf', 100, 'groceries', current_date, null)::text; -- aus der Kasse, gleich
select pg_temp.erwarte((select count(*) = 2 and sum(amount) = 100 from expense_shares where expense_id = pg_temp.c('e1')), 'Kasse-Ausgabe gleich auf beide Erwachsenen');
insert into ctx select 'e2', public.save_household_expense(pg_temp.c('hh'), 'Strom', 100.01, 'energy', current_date, pg_temp.c('tim'), 'equal',
  jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('sara')), jsonb_build_object('member_id', pg_temp.c('tim'))))::text;
select pg_temp.erwarte((select array_agg(amount order by amount) = array[50.00, 50.01] from expense_shares where expense_id = pg_temp.c('e2')), 'Rundungsrappen bleibt nicht liegen');
insert into ctx select 'e3', public.save_household_expense(pg_temp.c('hh'), 'Velo Tim', 80, 'mobility', current_date, pg_temp.c('sara'), 'amount',
  jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('tim'), 'value', 80)))::text;
select public.save_household_expense(pg_temp.c('hh'), 'Möbel', 200, 'household', current_date, pg_temp.c('sara'), 'percent',
  jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('sara'), 'value', 60), jsonb_build_object('member_id', pg_temp.c('tim'), 'value', 40)));
do $$ begin
  perform public.save_household_expense(pg_temp.c('hh'), 'x', 10, 'other', current_date, null, 'percent',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('sara'), 'value', 60)));
  raise exception 'FEHLGESCHLAGEN: Prozente ungleich 100';
exception when raise_exception then raise notice 'ok: Prozente müssen 100 ergeben';
end $$;
do $$ begin
  perform public.save_household_expense(pg_temp.c('hh'), 'x', 10, 'other', current_date, null, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('kind'))));
  raise exception 'FEHLGESCHLAGEN: Kind als Anteil';
exception when raise_exception then raise notice 'ok: Aufteilen nur auf Erwachsene';
end $$;
do $$ begin
  insert into household_expenses (household_id, title, amount) values (pg_temp.c('hh'), 'direkt', 5);
  raise exception 'FEHLGESCHLAGEN: direkt eingefügt';
exception when insufficient_privilege then raise notice 'ok: Ausgaben nur mit Anteilen (über die Funktion)';
end $$;

-- K4: Bilanz. Einzahlungen 600/400, Kasse zahlt 100 (50/50), Tim zahlt Strom 100.01 (50.00 Sara / 50.01 Tim, Rappen an Sara?)
select pg_temp.erwarte((select sum(net) = 1000 - 100 from public.cash_balances(pg_temp.c('hh'))), 'Summe der Salden = Kassenstand');
select pg_temp.erwarte((select deposited = 600 and paid = 280 from public.cash_balances(pg_temp.c('hh')) where member_id = pg_temp.c('sara')), 'Sara: eingezahlt und privat bezahlt');
select pg_temp.erwarte((select share = 50 + 50.01 + 80 + 80 from public.cash_balances(pg_temp.c('hh')) where member_id = pg_temp.c('tim'))
  or (select share = 50 + 50.00 + 80 + 80 from public.cash_balances(pg_temp.c('hh')) where member_id = pg_temp.c('tim')), 'Tim: Anteil über alle Ausgaben');

-- Ändern ersetzt die Anteile
select public.save_household_expense(pg_temp.c('hh'), 'Wocheneinkauf', 120, 'groceries', current_date, null, 'equal', '[]'::jsonb, null, null, pg_temp.c('e1'));
select pg_temp.erwarte((select sum(amount) = 120 from expense_shares where expense_id = pg_temp.c('e1')), 'Geänderte Ausgabe mit neuen Anteilen');

-- K5: Ausgleich
insert into settlements (household_id, from_member, to_member, amount) values (pg_temp.c('hh'), pg_temp.c('tim'), pg_temp.c('sara'), 20);
select pg_temp.erwarte((select settled_out = 20 from public.cash_balances(pg_temp.c('hh')) where member_id = pg_temp.c('tim')), 'Ausgleich als erledigt markiert');
do $$ begin
  insert into settlements (household_id, from_member, to_member, amount) values (pg_temp.c('hh'), pg_temp.c('tim'), pg_temp.c('tim'), 1);
  raise exception 'FEHLGESCHLAGEN: an sich selbst';
exception when check_violation then raise notice 'ok: Ausgleich zwischen zwei Personen';
end $$;

-- K3 (Plus): wiederkehrend
reset role;
update households set plus_until = current_date + 30 where id = pg_temp.c('hh');
select pg_temp.als('b7000000-0000-0000-0000-00000000000a');
insert into recurring_expenses (household_id, title, amount, category, next_on) values (pg_temp.c('hh'), 'Miete', 2000, 'rent', current_date - 40);
insert into recurring_expenses (household_id, title, amount, category, next_on, ask_amount) values (pg_temp.c('hh'), 'Strom', 1, 'energy', current_date, true);
select pg_temp.erwarte((select count(*) filter (where booked) = 2 and count(*) filter (where not booked) = 1 from public.run_recurring(pg_temp.c('hh'))), 'Miete zweimal nachgebucht, Strom fragt');
select pg_temp.erwarte((select count(*) = 2 from household_expenses where title = 'Miete'), 'Zwei Mietbuchungen');
select pg_temp.erwarte((select count(*) = 0 from public.run_recurring(pg_temp.c('hh')) where booked), 'Nicht doppelt gebucht');
select public.book_recurring((select id from recurring_expenses where title = 'Strom'), 87.40);
select pg_temp.erwarte((select next_on > current_date from recurring_expenses where title = 'Strom')
  and exists (select 1 from household_expenses where title = 'Strom' and amount = 87.40), 'Erfragter Betrag gebucht, nächster Termin gesetzt');

-- Trennung
select pg_temp.als('b7000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from household_expenses) and (select count(*) = 0 from expense_shares) and (select count(*) = 0 from cash_deposits)
  and (select count(*) = 0 from public.cash_balances(pg_temp.c('hh'))), 'Fremde sehen nichts von der Kasse');
do $$ begin
  perform public.save_household_expense(pg_temp.c('hh'), 'x', 1);
  raise exception 'FEHLGESCHLAGEN: fremde Ausgabe';
exception when sqlstate 'P0002' then raise notice 'ok: Fremde können nichts erfassen';
end $$;
select pg_temp.als(null);
do $$ begin
  perform 1 from public.household_expenses;
  raise exception 'FEHLGESCHLAGEN: anon';
exception when insufficient_privilege then raise notice 'ok: anon hat keinen Zugriff';
end $$;

\echo 'ALLE TESTS BESTANDEN'
