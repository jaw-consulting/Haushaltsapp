-- Geld fordern, Teilzahlung, «eine Person übernimmt alles» (spec 37)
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
create or replace function pg_temp.scheitert(p_sql text, p_text text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then raise notice 'ok: % (%)', p_text, sqlerrm; return; end;
  raise exception 'FEHLGESCHLAGEN: %', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
create or replace function pg_temp.netto(p_k text) returns numeric language sql as $$
  select net from public.cash_balances(pg_temp.c('hh')) where member_id = pg_temp.c(p_k) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values ('fa000000-0000-0000-0000-00000000000a', 'ga@test'),
  ('fa000000-0000-0000-0000-00000000000b', 'gb@test'), ('fa000000-0000-0000-0000-00000000000c', 'gc@test'),
  ('fa000000-0000-0000-0000-00000000000d', 'gd@test');
select pg_temp.als('fa000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Forderung', 'Anna', array['chores', 'savings'])::text;
reset role;
insert into members (household_id, user_id, display_name) values
  (pg_temp.c('hh'), 'fa000000-0000-0000-0000-00000000000b', 'Ben'), (pg_temp.c('hh'), 'fa000000-0000-0000-0000-00000000000c', 'Cleo');
insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Lio');
insert into ctx select lower(display_name), id::text from members where household_id = pg_temp.c('hh');

select pg_temp.als('fa000000-0000-0000-0000-00000000000a');
create or replace function pg_temp.teilen(p_ids text[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', pg_temp.c(x), 'value', 1)) from unnest(p_ids) x $$;
insert into ctx select 'e1', public.save_household_expense(pg_temp.c('hh'), 'Migros', 90, 'groceries', current_date, pg_temp.c('anna'), 'equal', pg_temp.teilen('{anna,ben}'))::text;
select pg_temp.erwarte(pg_temp.netto('ben') = -45, 'Ben hat 45 offen');

-- treat
insert into ctx select 'e2', public.save_household_expense(pg_temp.c('hh'), 'Pizza', 60, 'leisure', current_date, pg_temp.c('anna'), 'treat', pg_temp.teilen('{anna}'))::text;
select pg_temp.erwarte(pg_temp.netto('ben') = -45 and pg_temp.netto('anna') = 45, 'Spendiert ändert den Ausgleich nicht');
select pg_temp.scheitert($q$select public.save_household_expense(pg_temp.c('hh'), 'x', 60, 'leisure', current_date, null, 'treat', pg_temp.teilen('{anna,ben}'))$q$, 'treat nur mit einer Person');

-- fordern
select pg_temp.scheitert($q$select public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 46)$q$, 'nicht mehr als offen ist');
select pg_temp.scheitert($q$select public.request_money(pg_temp.c('hh'), pg_temp.c('anna'), 5)$q$, 'nicht von sich selbst');
select pg_temp.scheitert($q$select public.request_money(pg_temp.c('hh'), pg_temp.c('lio'), 5, 'x', true)$q$, 'nicht von einem Kind');
select pg_temp.scheitert($q$select public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 5, ' ', true)$q$, 'neuer Betrag braucht einen Grund');
insert into ctx select 'r1', public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 40)::text;
insert into ctx values ('dummy', null);
update ctx set v = public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 45)::text where k = 'r1';
select pg_temp.erwarte((select count(*) = 1 and min(amount) = 45 from money_requests), 'Neu fordern ersetzt die alte Forderung');
insert into ctx select 'r2', public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 20, 'Kinobillett', true)::text;
select pg_temp.erwarte(pg_temp.netto('ben') = -65, 'Neuer Betrag ist gleich verbucht');
select pg_temp.scheitert($q$insert into money_requests (household_id, creditor_id, debtor_id, amount, month) values (pg_temp.c('hh'), pg_temp.c('anna'), pg_temp.c('ben'), 1, '2026-12-01')$q$, 'kein direktes Schreiben');

-- nur die Beteiligten
select pg_temp.als('fa000000-0000-0000-0000-00000000000c');
select pg_temp.erwarte((select count(*) = 0 from money_requests), 'Cleo sieht die Forderung nicht');
select pg_temp.scheitert($q$select public.confirm_money_received(pg_temp.c('hh'), pg_temp.c('ben'), 45, pg_temp.c('r1'))$q$, 'Cleo kann nicht bestätigen');
select pg_temp.scheitert($q$select public.withdraw_money_request(pg_temp.c('r1'))$q$, 'Cleo kann nicht zurückziehen');
select pg_temp.als('fa000000-0000-0000-0000-00000000000d');
select pg_temp.scheitert($q$select public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 1, 'x', true)$q$, 'Fremde können nicht fordern');
select pg_temp.als(null);
select pg_temp.scheitert($q$select public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 1, 'x', true)$q$, 'anon kann nicht fordern');

-- Ben bezahlt, Anna bestätigt eine Teilzahlung
select pg_temp.als('fa000000-0000-0000-0000-00000000000b');
select pg_temp.scheitert($q$select public.confirm_money_received(pg_temp.c('hh'), pg_temp.c('ben'), 45, pg_temp.c('r1'))$q$, 'Ben kann seine Zahlung nicht selbst bestätigen');
select public.mark_money_sent(pg_temp.c('hh'), pg_temp.c('anna'), 45, pg_temp.c('r1'));
select pg_temp.erwarte(pg_temp.netto('ben') = -65, 'Gebucht wird erst nach der Bestätigung');
select pg_temp.als('fa000000-0000-0000-0000-00000000000a');
select public.confirm_money_received(pg_temp.c('hh'), pg_temp.c('ben'), 30, pg_temp.c('r1'));
select pg_temp.erwarte((select status = 'open' and received = 30 and notify = 'partial' from money_requests where id = pg_temp.c('r1')), 'Teilzahlung: Rest bleibt offen');
select pg_temp.erwarte(pg_temp.netto('ben') = -35 and pg_temp.netto('anna') = 35, 'Teilzahlung ist gebucht');
select public.confirm_money_received(pg_temp.c('hh'), pg_temp.c('ben'), 25, pg_temp.c('r1'));
select pg_temp.erwarte((select status = 'paid' from money_requests where id = pg_temp.c('r1')) and
  (select received = 10 and status = 'open' from money_requests where id = pg_temp.c('r2')), 'Mehr bezahlt: Rest zählt an die andere Forderung');
select pg_temp.scheitert($q$select public.confirm_money_received(pg_temp.c('hh'), pg_temp.c('ben'), 45, pg_temp.c('r1'))$q$, 'nicht doppelt bestätigen');
select public.confirm_money_received(pg_temp.c('hh'), pg_temp.c('ben'), 10);
select pg_temp.erwarte(pg_temp.netto('ben') = 0 and not exists (select 1 from money_requests where status <> 'paid'), 'Ohne Angabe: alles beglichen');

-- Stimmt nicht / zurückziehen / Betrag korrigieren
insert into ctx select 'r3', public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 12, 'Taxi', true)::text;
select public.save_household_expense(pg_temp.c('hh'), 'Taxi', 14, 'other', current_date, pg_temp.c('anna'), 'equal', pg_temp.teilen('{ben}'), null, null,
  (select expense_id from money_requests where id = pg_temp.c('r3')));
select pg_temp.erwarte((select amount = 14 from money_requests where id = pg_temp.c('r3')), 'Korrigierter Betrag gilt auch für die Forderung');
select pg_temp.als('fa000000-0000-0000-0000-00000000000b');
select public.decline_money_request(pg_temp.c('r3'));
select pg_temp.erwarte(pg_temp.netto('ben') = 0 and (select status = 'declined' from money_requests where id = pg_temp.c('r3')), 'Stimmt nicht: Eintrag fällt weg, Anna sieht es');
select pg_temp.als('fa000000-0000-0000-0000-00000000000a');
select public.withdraw_money_request(pg_temp.c('r3'));
insert into ctx select 'r4', public.request_money(pg_temp.c('hh'), pg_temp.c('ben'), 8, 'Znüni', true)::text;
select public.withdraw_money_request(pg_temp.c('r4'));
select pg_temp.erwarte(pg_temp.netto('ben') = 0 and not exists (select 1 from money_requests where status <> 'paid'), 'Zurückgezogen: nichts bleibt');

-- Ohne Forderung bezahlt
select public.save_household_expense(pg_temp.c('hh'), 'Coop', 20, 'groceries', current_date, pg_temp.c('anna'), 'equal', pg_temp.teilen('{anna,ben}'));
select pg_temp.als('fa000000-0000-0000-0000-00000000000b');
select public.mark_money_sent(pg_temp.c('hh'), pg_temp.c('anna'), 10);
select public.mark_money_sent(pg_temp.c('hh'), pg_temp.c('anna'), 10);
select pg_temp.scheitert($q$select public.mark_money_sent(pg_temp.c('hh'), pg_temp.c('lio'), 10)$q$, 'ohne Konto keine Bestätigung');
select pg_temp.als('fa000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((select count(*) = 1 from money_requests where status = 'sent'), 'Bezahlt ohne Forderung: eine Bestätigung wartet');
select public.confirm_money_received(pg_temp.c('hh'), pg_temp.c('ben'), 10, (select id from money_requests where status = 'sent'));
select pg_temp.erwarte(pg_temp.netto('ben') = 0, 'Alles ausgeglichen');
reset role;
