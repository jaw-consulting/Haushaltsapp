-- Tests für Auftrag 3 (Bau & Umbau)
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
  ('20000000-0000-0000-0000-00000000000a', 'hans@test'),
  ('20000000-0000-0000-0000-00000000000b', 'ida@test');

select pg_temp.als('20000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Haus H', 'Hans', array['renovation'])::text;
select pg_temp.als('20000000-0000-0000-0000-00000000000b');
insert into ctx select 'hh_i', public.create_household('Wohnung I', 'Ida')::text;
do $$ begin
  insert into projects (household_id, title) values (pg_temp.c('hh_i'), 'Küche');
  raise exception 'FEHLGESCHLAGEN: Projekt ohne aktives Modul';
exception when raise_exception then raise notice 'ok: Projekte nur mit aktivem Modul Bau & Umbau';
end $$;
with c as (insert into contacts (household_id, name, trade) values (pg_temp.c('hh_i'), 'Fremdfirma', 'Maler') returning id)
insert into ctx select 'fremdkontakt', id::text from c;

-- Projekt mit Teilaufgaben
select pg_temp.als('20000000-0000-0000-0000-00000000000a');
reset role;
insert into ctx select 'hans', id::text from members where display_name = 'Hans';
select pg_temp.als('20000000-0000-0000-0000-00000000000a');
with p as (
  insert into projects (household_id, title, status, owner_id, budget, due_on)
  values (pg_temp.c('hh'), 'Estrich Outdoor-Ecke', 'planned', pg_temp.c('hans'), 1500, current_date + 30) returning id)
insert into ctx select 'proj', id::text from p;
select pg_temp.erwarte((select created_by = pg_temp.c('hans') and currency = 'CHF' from projects where id = pg_temp.c('proj')), 'Projekt mit Budget in CHF, Ersteller gesetzt');

with t as (
  insert into tasks (household_id, module, project_id, title, assignment, assignee_id, due_on)
  values (pg_temp.c('hh'), 'renovation', pg_temp.c('proj'), 'Regal ausmessen', 'person', pg_temp.c('hans'), current_date) returning id)
insert into ctx select 'sub', id::text from t;
insert into tasks (household_id, module, project_id, title, due_on)
values (pg_temp.c('hh'), 'renovation', pg_temp.c('proj'), 'Hakenleiste kaufen', current_date + 3);
select pg_temp.erwarte((select count(*) = 1 from tasks where due_on <= current_date and assignee_id = pg_temp.c('hans') and module = 'renovation'),
  'Fällige Teilaufgabe erscheint in der Heute-Abfrage');
select public.complete_task(pg_temp.c('sub'));
select pg_temp.erwarte((select done_at is not null from tasks where id = pg_temp.c('sub')), 'Teilaufgabe abhaken');
do $$ begin
  insert into tasks (household_id, module, title) values (pg_temp.c('hh'), 'renovation', 'ohne Projekt');
  raise exception 'FEHLGESCHLAGEN: Bau-Aufgabe ohne Projekt';
exception when check_violation then raise notice 'ok: Bau-Teilaufgaben brauchen ein Projekt';
end $$;

-- Kosten und Kontakte
with c as (insert into contacts (household_id, name, trade, phone) values (pg_temp.c('hh'), 'Schreinerei Muster', 'Schreiner', '+41 44 000 00 00') returning id)
insert into ctx select 'kontakt', id::text from c;
insert into project_contacts (project_id, contact_id, household_id) values (pg_temp.c('proj'), pg_temp.c('kontakt'), pg_temp.c('hh'));
insert into expenses (household_id, project_id, kind, title, amount, contact_id) values
  (pg_temp.c('hh'), pg_temp.c('proj'), 'offer', 'Offerte Regal', 1200, pg_temp.c('kontakt')),
  (pg_temp.c('hh'), pg_temp.c('proj'), 'invoice', 'Anzahlung', 400, pg_temp.c('kontakt')),
  (pg_temp.c('hh'), pg_temp.c('proj'), 'purchase', 'Haken Baumarkt', 49.90, null);
select pg_temp.erwarte(
  (select offered = 1200 and spent = 449.90 and open_tasks = 1 and done_tasks = 1 and next_due = current_date + 3
   from public.project_summary(pg_temp.c('hh')) where project_id = pg_temp.c('proj')),
  'Übersicht: Offerten, effektive Kosten, Teilaufgaben, nächster Termin');
do $$ begin
  insert into expenses (household_id, project_id, title, amount, contact_id) values (pg_temp.c('hh'), pg_temp.c('proj'), 'x', 1, pg_temp.c('fremdkontakt'));
  raise exception 'FEHLGESCHLAGEN: fremder Kontakt verknüpft';
exception when raise_exception then raise notice 'ok: Kontakte anderer Haushalte nicht verknüpfbar';
end $$;
do $$ begin
  insert into expenses (household_id, project_id, title, amount) values (pg_temp.c('hh'), pg_temp.c('proj'), 'x', -5);
  raise exception 'FEHLGESCHLAGEN: negativer Betrag';
exception when check_violation then raise notice 'ok: keine negativen Beträge';
end $$;

-- Anhänge
insert into attachments (household_id, project_id, storage_path, file_name, mime_type, size_bytes)
values (pg_temp.c('hh'), pg_temp.c('proj'), pg_temp.c('hh')::text || '/' || pg_temp.c('proj')::text || '/a.jpg', 'Rechnung.jpg', 'image/jpeg', 120000);
do $$ begin
  insert into attachments (household_id, project_id, storage_path, file_name, mime_type, size_bytes)
  values (pg_temp.c('hh'), pg_temp.c('proj'), pg_temp.c('hh_i')::text || '/x.jpg', 'x.jpg', 'image/jpeg', 1);
  raise exception 'FEHLGESCHLAGEN: Anhang mit fremdem Pfad';
exception when check_violation then raise notice 'ok: Anhang-Pfad muss im eigenen Haushalt liegen';
end $$;

-- Trennung
select pg_temp.als('20000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select count(*) = 0 from projects) and (select count(*) = 0 from expenses) and (select count(*) = 0 from attachments),
  'Ida sieht keine Projekte, Kosten oder Anhänge von Haus H');
select pg_temp.erwarte((select count(*) = 1 from contacts), 'Ida sieht nur ihre eigenen Kontakte');
select pg_temp.erwarte((select count(*) = 0 from public.project_summary(pg_temp.c('hh'))), 'Fremde Projektübersicht ist leer');
do $$ begin
  insert into tasks (household_id, module, project_id, title) values (pg_temp.c('hh_i'), 'renovation', pg_temp.c('proj'), 'x');
  raise exception 'FEHLGESCHLAGEN: Teilaufgabe an fremdes Projekt gehängt';
exception when raise_exception then raise notice 'ok: Teilaufgaben nur an Projekte des eigenen Haushalts';
end $$;
update projects set budget = 0;
reset role;
select pg_temp.erwarte((select budget = 1500 from projects where id = pg_temp.c('proj')), 'Fremdes Update auf Projekt wirkungslos');

-- Projekt löschen entfernt Teilaufgaben und Kosten
select pg_temp.als('20000000-0000-0000-0000-00000000000a');
delete from projects where id = pg_temp.c('proj');
reset role;
select pg_temp.erwarte((select count(*) = 0 from tasks where project_id = pg_temp.c('proj')) and (select count(*) = 0 from expenses where project_id = pg_temp.c('proj')),
  'Projekt löschen entfernt Teilaufgaben und Kosten');

\echo 'ALLE TESTS BESTANDEN'
