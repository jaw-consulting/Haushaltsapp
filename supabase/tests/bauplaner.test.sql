-- Tests für Auftrag 12 H5 (Bauplaner)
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
  ('b5000000-0000-0000-0000-00000000000a', 'bea@test'),
  ('b5000000-0000-0000-0000-00000000000b', 'carl@test');

select pg_temp.als('b5000000-0000-0000-0000-00000000000b');
insert into ctx select 'hh_c', public.create_household('Haus C', 'Carl', array['chores', 'renovation'])::text;
with p as (insert into projects (household_id, title) values (pg_temp.c('hh_c'), 'Fremdprojekt') returning id)
insert into ctx select 'proj_c', id::text from p;
with p as (insert into project_phases (household_id, project_id, title) values (pg_temp.c('hh_c'), pg_temp.c('proj_c'), 'Fremdphase') returning id)
insert into ctx select 'phase_c', id::text from p;

select pg_temp.als('b5000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Haus B', 'Bea', array['chores', 'renovation'])::text;
reset role;
insert into ctx select 'bea', id::text from members where display_name = 'Bea';
select pg_temp.als('b5000000-0000-0000-0000-00000000000a');
with p as (insert into projects (household_id, title, budget) values (pg_temp.c('hh'), 'Estrich', 800) returning id)
insert into ctx select 'proj', id::text from p;

-- Phasen und Zeitachse
with ph as (
  insert into project_phases (household_id, project_id, title, position, starts_on, ends_on)
  values (pg_temp.c('hh'), pg_temp.c('proj'), 'Ausmessen', 0, current_date, current_date + 2) returning id)
insert into ctx select 'phase1', id::text from ph;
insert into project_phases (household_id, project_id, title, position, starts_on, ends_on)
values (pg_temp.c('hh'), pg_temp.c('proj'), 'Regal bauen', 1, current_date + 3, current_date + 10);
do $$ begin
  insert into project_phases (household_id, project_id, title, starts_on, ends_on) values (pg_temp.c('hh'), pg_temp.c('proj'), 'x', current_date, current_date - 1);
  raise exception 'FEHLGESCHLAGEN: Phase endet vor Beginn';
exception when check_violation then raise notice 'ok: Phase endet nicht vor dem Beginn';
end $$;
insert into tasks (household_id, module, project_id, phase_id, title)
values (pg_temp.c('hh'), 'renovation', pg_temp.c('proj'), pg_temp.c('phase1'), 'Wand ausmessen');
select pg_temp.erwarte((select count(*) = 1 from tasks where phase_id = pg_temp.c('phase1')), 'Teilaufgabe einer Phase zugeordnet');
do $$ begin
  insert into tasks (household_id, module, project_id, phase_id, title)
  values (pg_temp.c('hh'), 'renovation', pg_temp.c('proj'), pg_temp.c('phase_c'), 'x');
  raise exception 'FEHLGESCHLAGEN: fremde Phase';
exception when raise_exception then raise notice 'ok: Phasen anderer Projekte nicht zuordenbar';
end $$;
do $$ begin
  insert into tasks (household_id, title, phase_id) values (pg_temp.c('hh'), 'Ämtli', pg_temp.c('phase1'));
  raise exception 'FEHLGESCHLAGEN: Phase bei normalem Ämtli';
exception when raise_exception then raise notice 'ok: Phasen nur bei Projekt-Teilaufgaben';
end $$;

-- Pläne und Skizzen
insert into attachments (household_id, project_id, storage_path, file_name, mime_type, size_bytes, kind)
values (pg_temp.c('hh'), pg_temp.c('proj'), pg_temp.c('hh')::text || '/' || pg_temp.c('proj')::text || '/plan.jpg', 'Grundriss.jpg', 'image/jpeg', 5000, 'plan');
insert into ctx select 'plan', id::text from attachments where file_name = 'Grundriss.jpg';
with d as (
  insert into drawings (household_id, project_id, attachment_id, title, shapes)
  values (pg_temp.c('hh'), pg_temp.c('proj'), pg_temp.c('plan'), 'Grundriss', '[{"t":"note","x":10,"y":20,"text":"Steckdose"}]') returning id)
insert into ctx select 'drawing', id::text from d;
insert into drawings (household_id, project_id, title, shapes)
values (pg_temp.c('hh'), pg_temp.c('proj'), 'Skizze Regal', '[{"t":"measure","x1":0,"y1":0,"x2":240,"y2":0,"label":"2.40 m"}]');
select pg_temp.erwarte((select created_by = pg_temp.c('bea') from drawings where id = pg_temp.c('drawing')), 'Zeichnung mit Ersteller');
update drawings set shapes = shapes || '[{"t":"arrow","x1":0,"y1":0,"x2":5,"y2":5}]' where id = pg_temp.c('drawing');
select pg_temp.erwarte((select jsonb_array_length(shapes) = 2 from drawings where id = pg_temp.c('drawing')), 'Anmerkung ergänzt');
do $$ begin
  insert into drawings (household_id, project_id, title, shapes) values (pg_temp.c('hh'), pg_temp.c('proj'), 'x', '{}');
  raise exception 'FEHLGESCHLAGEN: shapes kein Array';
exception when check_violation then raise notice 'ok: Formen sind eine Liste';
end $$;
update attachments set caption = 'Estrich Grundriss' where id = pg_temp.c('plan');
select pg_temp.erwarte((select caption = 'Estrich Grundriss' from attachments where id = pg_temp.c('plan')), 'Bildunterschrift änderbar');

-- Material -> Einkaufsliste
insert into materials (household_id, project_id, phase_id, title, quantity, unit, price) values
  (pg_temp.c('hh'), pg_temp.c('proj'), pg_temp.c('phase1'), 'Dachlatten', 6, 'Stk', 36),
  (pg_temp.c('hh'), pg_temp.c('proj'), null, 'Schrauben 4x40', 1.5, 'Pack', 12.5),
  (pg_temp.c('hh'), pg_temp.c('proj'), null, 'Wandhaken', null, null, null);
select pg_temp.erwarte((select public.materials_to_shopping(array_agg(id)) = 3 from materials), 'Drei Materialien in die Einkaufsliste');
select pg_temp.erwarte((select note = '6 Stk · Estrich' from shopping_items where title = 'Dachlatten'), 'Menge und Projekt als Notiz');
select pg_temp.erwarte((select note = '1.5 Pack · Estrich' from shopping_items where title = 'Schrauben 4x40'), 'Dezimalmenge ohne Nullen');
select pg_temp.erwarte((select note = 'Estrich' from shopping_items where title = 'Wandhaken'), 'Ohne Menge nur Projekt');
select pg_temp.erwarte((select public.materials_to_shopping(array_agg(id)) = 0 from materials), 'Nicht doppelt übernehmen');
update shopping_items set checked_at = now() where title = 'Dachlatten';
select pg_temp.erwarte((select bought_at is not null from materials where title = 'Dachlatten'), 'Abhaken in der Einkaufsliste markiert Material als gekauft');
update shopping_items set checked_at = null where title = 'Dachlatten';
select pg_temp.erwarte((select bought_at is null from materials where title = 'Dachlatten'), 'Zurücknehmen auch');
delete from shopping_items where title = 'Wandhaken';
select pg_temp.erwarte((select shopping_item_id is null from materials where title = 'Wandhaken'), 'Gelöschter Einkauf löst die Verknüpfung');

-- Arbeitszeit
insert into work_logs (household_id, project_id, minutes, note) values (pg_temp.c('hh'), pg_temp.c('proj'), 90, 'Latten zugeschnitten');
select pg_temp.erwarte((select member_id = pg_temp.c('bea') and worked_on = current_date from work_logs), 'Arbeitszeit zählt für die eintragende Person, heute');
do $$ begin
  insert into work_logs (household_id, project_id, minutes) values (pg_temp.c('hh'), pg_temp.c('proj'), 0);
  raise exception 'FEHLGESCHLAGEN: 0 Minuten';
exception when check_violation then raise notice 'ok: mindestens 1 Minute';
end $$;

-- Feed
insert into project_posts (household_id, project_id, kind, attachment_id) values (pg_temp.c('hh'), pg_temp.c('proj'), 'before', pg_temp.c('plan'));
insert into project_posts (household_id, project_id, body) values (pg_temp.c('hh'), pg_temp.c('proj'), 'Regal steht!');
select pg_temp.erwarte((select count(*) = 2 from project_posts where created_by = pg_temp.c('bea')), 'Feed-Beiträge mit Ersteller');
do $$ begin
  insert into project_posts (household_id, project_id, body) values (pg_temp.c('hh'), pg_temp.c('proj'), '  ');
  raise exception 'FEHLGESCHLAGEN: leerer Beitrag';
exception when check_violation then raise notice 'ok: Beitrag braucht Text oder Foto';
end $$;

-- Trennung zwischen Haushalten
select pg_temp.als('b5000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte(
  (select count(*) = 0 from project_phases where household_id = pg_temp.c('hh')) and (select count(*) = 0 from drawings)
  and (select count(*) = 0 from materials) and (select count(*) = 0 from work_logs) and (select count(*) = 0 from project_posts),
  'Carl sieht nichts vom Bauplaner von Haus B');
do $$ begin
  insert into materials (household_id, project_id, title) values (pg_temp.c('hh_c'), pg_temp.c('proj'), 'x');
  raise exception 'FEHLGESCHLAGEN: Material an fremdes Projekt';
exception when raise_exception then raise notice 'ok: Material nur an eigene Projekte';
end $$;
do $$ begin
  insert into project_posts (household_id, project_id, attachment_id) values (pg_temp.c('hh_c'), pg_temp.c('proj_c'), pg_temp.c('plan'));
  raise exception 'FEHLGESCHLAGEN: fremder Anhang im Feed';
exception when raise_exception then raise notice 'ok: Feed nur mit Anhängen des eigenen Projekts';
end $$;
select pg_temp.erwarte((select public.materials_to_shopping(array[(select id from materials limit 1)]) = 0), 'Fremdes Material nicht übernehmbar');
select pg_temp.als(null);
do $$ begin
  perform 1 from public.materials;
  raise exception 'FEHLGESCHLAGEN: anon liest Material';
exception when insufficient_privilege then raise notice 'ok: anon hat keinen Zugriff';
end $$;

-- Projekt löschen räumt auf
select pg_temp.als('b5000000-0000-0000-0000-00000000000a');
delete from projects where id = pg_temp.c('proj');
reset role;
select pg_temp.erwarte(
  (select count(*) = 0 from project_phases where project_id = pg_temp.c('proj')) and (select count(*) = 0 from drawings where project_id = pg_temp.c('proj'))
  and (select count(*) = 0 from materials where project_id = pg_temp.c('proj')) and (select count(*) = 0 from project_posts where project_id = pg_temp.c('proj')),
  'Projekt löschen entfernt Phasen, Zeichnungen, Material und Feed');
select pg_temp.erwarte((select count(*) = 2 from shopping_items where household_id = pg_temp.c('hh')), 'Einkaufsliste bleibt erhalten');

\echo 'ALLE TESTS BESTANDEN'

-- Kategorien (spec 22): Haus ist Standard, nur bekannte Werte
reset role;
do $$
declare v_user uuid; v_hh uuid; v_cat text; v_id uuid;
begin
  select v into v_hh from ctx where k = 'hh';
  select user_id into v_user from members where household_id = v_hh and user_id is not null limit 1;
  perform pg_temp.als(v_user);
  insert into projects (household_id, title) values (v_hh, 'Ohne Kategorie') returning category into v_cat;
  perform pg_temp.erwarte(v_cat = 'house', 'Projekt ohne Angabe gehört zu Haus');
  insert into projects (household_id, title, category) values (v_hh, 'Camper', 'car') returning id into v_id;
  perform pg_temp.erwarte((select category = 'car' from projects where id = v_id), 'Projekt der Kategorie Auto');
  begin
    insert into projects (household_id, title, category) values (v_hh, 'x', 'boot');
    raise exception 'FEHLGESCHLAGEN: unbekannte Kategorie';
  exception when check_violation then raise notice 'ok: unbekannte Kategorie abgelehnt';
  end;
  insert into drawings (household_id, project_id, title, width, height, shapes)
  values (v_hh, v_id, 'Plan', 312, 187, '[{"t":"space","cat":"car","w":312,"d":187,"h":193},{"t":"item","id":"a","k":"vanbed","x":0,"y":0,"z":0,"w":130,"d":187,"h":45}]');
  perform pg_temp.erwarte((select jsonb_array_length(shapes) = 2 from drawings where project_id = v_id), 'Plan mit Massen gespeichert');
end $$;
reset role;
