-- Tests für Auftrag 20 (Fixkosten) und 21 (Auto)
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
  ('c8000000-0000-0000-0000-00000000000a', 'eva8@test'),
  ('c8000000-0000-0000-0000-00000000000b', 'max8@test'),
  ('c8000000-0000-0000-0000-00000000000c', 'fremd3@test');

select pg_temp.als('c8000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh_f', public.create_household('Fremd', 'Fremd', array['chores', 'savings', 'car'])::text;
insert into vehicles (household_id, name) values (pg_temp.c('hh_f'), 'Fremdauto');
reset role;
insert into ctx select 'v_f', id::text from vehicles where name = 'Fremdauto';

select pg_temp.als('c8000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie', 'Eva', array['chores', 'savings'])::text;
reset role;
insert into ctx select 'eva', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Eva';
insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'c8000000-0000-0000-0000-00000000000b', 'Max');
insert into ctx select 'max', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Max';
insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Kind');
insert into ctx select 'kind', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Kind';
select pg_temp.als('c8000000-0000-0000-0000-00000000000a');

-- K10: Fixkosten ohne Plus
reset role;
update households set plus_until = now() - interval '1 day' where id = pg_temp.c('hh');
select pg_temp.als('c8000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((select not public.has_plus(pg_temp.c('hh'))), 'Haushalt hat kein Plus');
insert into recurring_expenses (household_id, title, amount, category, next_on, every_months) values (pg_temp.c('hh'), 'Serafe', 312, 'fees', current_date, 12);
select pg_temp.erwarte((select count(*) = 1 from public.run_recurring(pg_temp.c('hh')) where booked), 'Serafe ohne Plus gebucht');
select pg_temp.erwarte((select count(*) = 1 from household_expenses where household_id = pg_temp.c('hh') and category = 'fees' and recurring_id is not null), 'Kategorie Abgaben & Gebühren');

-- K13: Aufteilung 60/40
insert into recurring_expenses (household_id, title, amount, category, next_on, split_mode, split) values (pg_temp.c('hh'), 'Internet', 70, 'telecom', current_date, 'percent',
  jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('eva'), 'value', 60), jsonb_build_object('member_id', pg_temp.c('max'), 'value', 40)));
select count(*) from public.run_recurring(pg_temp.c('hh'));
select pg_temp.erwarte((select array_agg(s.amount order by s.amount) = array[28.00, 42.00] from expense_shares s join household_expenses e on e.id = s.expense_id where e.title = 'Internet'), 'Fixkosten 60/40 aufgeteilt');
do $$ begin
  insert into recurring_expenses (household_id, title, amount, category, next_on, split_mode, split) values (pg_temp.c('hh'), 'x', 70, 'telecom', current_date, 'percent',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('eva'), 'value', 60)));
  raise exception 'FEHLGESCHLAGEN: 60 Prozent angenommen';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Prozente müssen 100 ergeben';
end $$;
do $$ begin
  insert into recurring_expenses (household_id, title, amount, category, next_on, split_mode, split) values (pg_temp.c('hh'), 'x', 70, 'telecom', current_date, 'equal',
    jsonb_build_array(jsonb_build_object('member_id', pg_temp.c('kind'))));
  raise exception 'FEHLGESCHLAGEN: Kind in Aufteilung';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: nur Erwachsene in der Aufteilung';
end $$;

-- M1: Auto nur mit aktiver Funktion
do $$ begin
  insert into vehicles (household_id, name) values (pg_temp.c('hh'), 'Zoe');
  raise exception 'FEHLGESCHLAGEN: Auto ohne Funktion';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Funktion Auto muss aktiv sein';
end $$;
update households set enabled_modules = array['car', 'chores', 'savings'] where id = pg_temp.c('hh');
insert into vehicles (household_id, name, drive, monthly_budget, home_kwh_price, share_to_kasse) values (pg_temp.c('hh'), 'Zoe', 'electric', 200, 0.27, true);
insert into vehicles (household_id, name, drive) values (pg_temp.c('hh'), 'Golf', 'diesel');
reset role;
insert into ctx select 'zoe', id::text from vehicles where name = 'Zoe';
insert into ctx select 'golf', id::text from vehicles where name = 'Golf';
select pg_temp.als('c8000000-0000-0000-0000-00000000000a');

-- M3 + M7: Laden zuhause, gemeinsames Auto bucht in der Kasse
insert into ctx select 'c1', public.save_vehicle_cost(pg_temp.c('zoe'), 'energy', 10.80, current_date, 12000, 40, null, 'home', false, null, null, pg_temp.c('eva'), 'Zoe: Laden')::text;
select pg_temp.erwarte((select household_expense_id is not null from vehicle_costs where id = pg_temp.c('c1')), 'Auto-Kosten in der Kasse gespiegelt');
select pg_temp.erwarte((select category = 'mobility' and amount = 10.80 and paid_by = pg_temp.c('eva') and vehicle_cost_id = pg_temp.c('c1')
  from household_expenses where id = (select household_expense_id from vehicle_costs where id = pg_temp.c('c1'))), 'Kassen-Ausgabe Mobilität, bezahlt von Eva');
select public.save_vehicle_cost(pg_temp.c('zoe'), 'energy', 25, current_date, 12300, 30, null, 'away', true, 'Kunde Bern', null, pg_temp.c('eva'), 'Zoe: Laden', pg_temp.c('c1'));
select pg_temp.erwarte((select e.amount = 25 from household_expenses e join vehicle_costs c on c.household_expense_id = e.id where c.id = pg_temp.c('c1')), 'Ändern bleibt synchron');
select pg_temp.erwarte((select count(*) = 1 from household_expenses where vehicle_cost_id = pg_temp.c('c1')), 'keine doppelte Kassen-Ausgabe');
-- nicht gemeinsames Auto: nichts in der Kasse
insert into ctx select 'c2', public.save_vehicle_cost(pg_temp.c('golf'), 'energy', 90, current_date, 50000, null, 50, null)::text;
select pg_temp.erwarte((select household_expense_id is null from vehicle_costs where id = pg_temp.c('c2')), 'Privates Auto bleibt aus der Kasse');
do $$ begin
  perform public.save_vehicle_cost(pg_temp.c('golf'), 'service', 90, current_date, null, null, null, 'home');
  raise exception 'FEHLGESCHLAGEN: Ladeort ohne kWh';
exception when check_violation then raise notice 'ok: Ladeort nur mit kWh';
end $$;
-- Löschen entfernt die Kassen-Ausgabe
delete from vehicle_costs where id = pg_temp.c('c1');
select pg_temp.erwarte((select count(*) = 0 from household_expenses where vehicle_cost_id = pg_temp.c('c1')), 'Löschen entfernt die Kassen-Ausgabe');

-- M5: Fahrtenbuch
insert into vehicle_trips (household_id, vehicle_id, km, purpose) values (pg_temp.c('hh'), pg_temp.c('zoe'), 84.5, 'Kunde Bern');
select pg_temp.erwarte((select count(*) = 1 and bool_and(business) from vehicle_trips where vehicle_id = pg_temp.c('zoe')), 'Geschäftsfahrt erfasst');

-- Fremde Haushalte
do $$ begin
  perform public.save_vehicle_cost(pg_temp.c('v_f'), 'energy', 10);
  raise exception 'FEHLGESCHLAGEN: fremdes Auto';
exception when no_data_found then raise notice 'ok: fremdes Auto nicht erreichbar';
end $$;
do $$ begin
  insert into vehicle_trips (household_id, vehicle_id, km, purpose) values (pg_temp.c('hh'), pg_temp.c('v_f'), 10, 'x');
  raise exception 'FEHLGESCHLAGEN: fremdes Fahrzeug im Fahrtenbuch';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Fahrtenbuch nur eigene Fahrzeuge';
end $$;
select pg_temp.erwarte((select count(*) = 0 from vehicles where id = pg_temp.c('v_f')), 'fremde Fahrzeuge unsichtbar');
select pg_temp.als('c8000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from vehicle_costs where household_id = pg_temp.c('hh')), 'fremde Kosten unsichtbar');
do $$ begin
  insert into vehicle_costs (household_id, vehicle_id, kind, amount) values (pg_temp.c('hh_f'), pg_temp.c('v_f'), 'other', 5);
  raise exception 'FEHLGESCHLAGEN: direkt eingefügt';
exception when insufficient_privilege then raise notice 'ok: Kosten nur über save_vehicle_cost';
end $$;
reset role;
