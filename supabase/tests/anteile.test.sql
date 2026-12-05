-- Tests für Auftrag 10 (Kategorien, Anteil-Statistik, Zielanteil per Vorschlag)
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
create or replace function pg_temp.fehler(p_sql text, p_text text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then raise notice 'ok: %', p_text; return; end;
  raise exception 'FEHLGESCHLAGEN: % (kein Fehler)', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000a1', 'ada@anteile.test'),
  ('a0000000-0000-0000-0000-0000000000b2', 'ben@anteile.test'),
  ('a0000000-0000-0000-0000-0000000000c3', 'cleo@anteile.test');

select pg_temp.als('a0000000-0000-0000-0000-0000000000a1');
insert into ctx select 'hh', public.create_household('Anteile', 'Ada')::text;
insert into ctx select 'tok', token from public.create_invitation(pg_temp.c('hh'));
insert into members (household_id, display_name) values (pg_temp.c('hh'), 'Kind');
reset role;
insert into ctx select 'ada', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Ada';
insert into ctx select 'kind', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Kind';

-- Allein: Vorschlag gilt sofort
select pg_temp.als('a0000000-0000-0000-0000-0000000000a1');
select public.propose_shares(pg_temp.c('hh'), jsonb_build_object(pg_temp.c('ada'), 2));
reset role;
select pg_temp.erwarte((select share_weight = 2 from members where id = pg_temp.c('ada')), 'Allein: Zielanteil gilt sofort');

-- Ben tritt bei
select pg_temp.als('a0000000-0000-0000-0000-0000000000b2');
select public.accept_invitation((select v from ctx where k = 'tok'), 'Ben');
reset role;
insert into ctx select 'ben', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Ben';

-- Neue Kategorien sind erlaubt
select pg_temp.als('a0000000-0000-0000-0000-0000000000a1');
insert into tasks (household_id, title, category, repeat_unit, repeat_every, assignment, due_on)
  values (pg_temp.c('hh'), 'Holz heizen', 'heating', 'day', 1, 'open', current_date),
         (pg_temp.c('hh'), 'Spielsachen wegräumen', 'tidying', 'day', 1, 'open', current_date),
         (pg_temp.c('hh'), 'Rasen mähen', 'garden', 'week', 1, 'open', current_date);
select pg_temp.erwarte((select count(*) = 3 from tasks where household_id = pg_temp.c('hh')), 'Kategorien Heizen, Aufräumen, Garten speichern');

-- Direktes Ändern des Gewichts ist gesperrt
select pg_temp.fehler(format('update members set share_weight = 9 where id = %L', pg_temp.c('ada')), 'share_weight direkt ändern ist verboten');

-- Ungültige Vorschläge
select pg_temp.fehler(format('select public.propose_shares(%L, %L::jsonb)', pg_temp.c('hh'), jsonb_build_object(pg_temp.c('ada'), 3)), 'Vorschlag ohne alle Erwachsenen abgelehnt');
select pg_temp.fehler(format('select public.propose_shares(%L, %L::jsonb)', pg_temp.c('hh'), jsonb_build_object(pg_temp.c('ada'), 3, pg_temp.c('ben'), 11)), 'Gewicht über 10 abgelehnt');
select pg_temp.fehler(format('select public.propose_shares(%L, %L::jsonb)', pg_temp.c('hh'), jsonb_build_object(pg_temp.c('ada'), 3, pg_temp.c('ben'), 1, pg_temp.c('kind'), 1)), 'Person ohne Login im Vorschlag abgelehnt');

-- Ada schlägt 70/30 vor: gilt erst nach Bens Zustimmung
insert into ctx select 'p1', public.propose_shares(pg_temp.c('hh'), jsonb_build_object(pg_temp.c('ada'), 7, pg_temp.c('ben'), 3))::text;
reset role;
select pg_temp.erwarte((select share_weight = 2 from members where id = pg_temp.c('ada')), 'Vorschlag gilt noch nicht');
select pg_temp.als('a0000000-0000-0000-0000-0000000000b2');
select pg_temp.erwarte((select count(*) = 1 from share_proposals where status = 'open'), 'Ben sieht den offenen Vorschlag');
select pg_temp.erwarte(public.respond_share_proposal(pg_temp.c('p1'), true) = 'applied', 'Ben stimmt zu: gilt');
reset role;
select pg_temp.erwarte((select share_weight = 7 from members where id = pg_temp.c('ada')) and (select share_weight = 3 from members where id = pg_temp.c('ben')), 'Neue Gewichte 7/3 gespeichert');

-- Ablehnen
select pg_temp.als('a0000000-0000-0000-0000-0000000000b2');
insert into ctx select 'p2', public.propose_shares(pg_temp.c('hh'), jsonb_build_object(pg_temp.c('ada'), 9, pg_temp.c('ben'), 1))::text;
select pg_temp.als('a0000000-0000-0000-0000-0000000000a1');
select pg_temp.erwarte(public.respond_share_proposal(pg_temp.c('p2'), false) = 'rejected', 'Ada lehnt ab');
reset role;
select pg_temp.erwarte((select share_weight = 7 from members where id = pg_temp.c('ada')), 'Abgelehnt: Gewichte unverändert');

-- Neuer Vorschlag ersetzt offenen
select pg_temp.als('a0000000-0000-0000-0000-0000000000a1');
insert into ctx select 'p3', public.propose_shares(pg_temp.c('hh'), jsonb_build_object(pg_temp.c('ada'), 5, pg_temp.c('ben'), 5))::text;
insert into ctx select 'p4', public.propose_shares(pg_temp.c('hh'), jsonb_build_object(pg_temp.c('ada'), 6, pg_temp.c('ben'), 4))::text;
select pg_temp.erwarte((select status = 'replaced' from share_proposals where id = pg_temp.c('p3')), 'Älterer Vorschlag ersetzt');

-- Fremde sehen nichts und können nicht antworten
select pg_temp.als('a0000000-0000-0000-0000-0000000000c3');
select pg_temp.erwarte((select count(*) = 0 from share_proposals), 'Fremde sehen keine Vorschläge');
select pg_temp.fehler(format('select public.respond_share_proposal(%L, true)', pg_temp.c('p4')), 'Fremde können nicht zustimmen');
select pg_temp.erwarte((select count(*) = 0 from public.share_review(pg_temp.c('hh'), current_date - 30, current_date)), 'Fremde sehen keine Statistik');

-- Statistik: Ada erledigt Holz heizen (klein, 1 Punkt) und Rasen (Aufwand Standard)
select pg_temp.als('a0000000-0000-0000-0000-0000000000a1');
select public.complete_task((select id from tasks where household_id = pg_temp.c('hh') and title = 'Holz heizen'));
select pg_temp.erwarte((select actual_share = 1 and expected_share = 0.7 from public.share_review(pg_temp.c('hh'), date_trunc('month', current_date)::date, current_date) where member_id = pg_temp.c('ada')),
  'Monat: Ada 100 % erledigt, Ziel 70 %');
reset role;
