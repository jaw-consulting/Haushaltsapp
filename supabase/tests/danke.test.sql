-- Tests für Auftrag 17 (Beide/Alle, Zusammen gemacht, Überspringen)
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
  ('c4000000-0000-0000-0000-00000000000a', 'mami18@test'),
  ('c4000000-0000-0000-0000-00000000000b', 'papi18@test');

select pg_temp.als('c4000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie D', 'Mami')::text;
reset role;
insert into ctx select 'mami', id::text from members where household_id = pg_temp.c('hh') and display_name = 'Mami';
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'c4000000-0000-0000-0000-00000000000b', 'Papi') returning id)
insert into ctx select 'papi', id::text from m;
with m as (insert into members (household_id, user_id, display_name, share_weight) values (pg_temp.c('hh'), null, 'Lia', 0) returning id)
insert into ctx select 'lia', id::text from m;

-- T1/T2: Papi dankt Mami mit Vorlage (Aufwand mittel)
select pg_temp.als('c4000000-0000-0000-0000-00000000000b');
insert into ctx select 't1', public.send_thanks(pg_temp.c('hh'), pg_temp.c('mami'), 'Wäsche aufgehängt', 'laundry', 'm')::text;
select pg_temp.erwarte((select th.kind = 'thanks' and th.giver_xp = 5 and c.member_id = pg_temp.c('mami') and c.points = 2
  from thanks th join completions c on c.id = th.completion_id where th.id = pg_temp.c('t1')), 'Danke legt Erledigt-Eintrag bei Mami an, Papi +5 XP');
do $$ begin
  perform public.send_thanks(pg_temp.c('hh'), pg_temp.c('mami'), 'wäsche aufgehängt');
  raise exception 'FEHLGESCHLAGEN: doppelt';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: pro Person und Sache ein Danke pro Tag';
end $$;
-- freier Text = klein
insert into ctx select 't2', public.send_thanks(pg_temp.c('hh'), pg_temp.c('mami'), 'Bett gemacht')::text;
select pg_temp.erwarte((select c.points = 1 from thanks th join completions c on c.id = th.completion_id where th.id = pg_temp.c('t2')), 'Freier Text zählt als klein');
do $$ begin
  perform public.send_thanks(pg_temp.c('hh'), pg_temp.c('papi'), 'Ich');
  raise exception 'FEHLGESCHLAGEN: selbst';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: sich selbst danken geht nicht';
end $$;

-- T3: Danke für schon Abgehaktes, ohne doppelten Eintrag
select pg_temp.als('c4000000-0000-0000-0000-00000000000a');
insert into ctx select 'c3', public.log_done(pg_temp.c('hh'), 'Velo geflickt')::text;
select pg_temp.als('c4000000-0000-0000-0000-00000000000b');
insert into ctx select 't3', public.send_thanks(pg_temp.c('hh'), pg_temp.c('mami'), null, 'other', 's', 'Merci!', pg_temp.c('c3'))::text;
select pg_temp.erwarte((select kind = 'bonus' and recipient_xp = 5 and title = 'Velo geflickt' and giver_xp = 5 from thanks where id = pg_temp.c('t3')), 'Bonus +5 für Abgehaktes');
select pg_temp.erwarte((select count(*) = 1 from completions where task_id = (select task_id from completions where id = pg_temp.c('c3'))), 'kein doppelter Eintrag');

-- T4: höchstens 3 belohnte Danke pro Tag
insert into ctx select 't4', public.send_thanks(pg_temp.c('hh'), pg_temp.c('mami'), 'Znüni gemacht')::text;
select pg_temp.erwarte((select giver_xp = 0 from thanks where id = pg_temp.c('t4')), 'viertes Danke ohne XP');

-- T5: Das war nicht ich
select pg_temp.als('c4000000-0000-0000-0000-00000000000a');
select public.reject_thanks(pg_temp.c('t2'));
select pg_temp.erwarte((select rejected_at is not null and completion_id is null and giver_xp = 0 from thanks where id = pg_temp.c('t2')), 'Das war nicht ich nimmt Eintrag und XP zurück');
select pg_temp.erwarte((select count(*) = 0 from tasks where title = 'Bett gemacht' and household_id = pg_temp.c('hh')), 'Erledigt-Eintrag ist weg');
do $$ begin
  perform public.reject_thanks(pg_temp.c('t1'));
  perform public.reject_thanks(pg_temp.c('t1'));
  raise notice 'ok: doppelt zurückgeben schadet nicht';
end $$;
select pg_temp.als('c4000000-0000-0000-0000-00000000000b');
do $$ begin
  perform public.reject_thanks(pg_temp.c('t3'));
  raise exception 'FEHLGESCHLAGEN: fremd';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: nur Empfänger kann zurückgeben';
end $$;
-- neu zuordnen klappt nach Zurückgeben
insert into ctx select 't5', public.send_thanks(pg_temp.c('hh'), pg_temp.c('mami'), 'Bett gemacht')::text;
select pg_temp.erwarte(pg_temp.c('t5') is not null, 'nach Zurückgeben neu zuordnen');
-- Rückgängig durch die dankende Person
select public.undo_thanks(pg_temp.c('t5'));
select pg_temp.erwarte((select count(*) = 0 from thanks where id = pg_temp.c('t5')), 'Rückgängig löscht das Danke');

-- direkt schreiben ist gesperrt
do $$ begin
  insert into thanks (household_id, member_id, to_member_id, kind, recipient_xp) values (pg_temp.c('hh'), pg_temp.c('papi'), pg_temp.c('mami'), 'bonus', 5);
  raise exception 'FEHLGESCHLAGEN: direkt';
exception when insufficient_privilege then
  raise notice 'ok: direkt einfügen gesperrt';
end $$;

-- T6: Sterne schenken, max. 3 pro Kind und Tag
select public.gift_star(pg_temp.c('lia'), 'Zimmer aufgeräumt');
select public.gift_star(pg_temp.c('lia'), 'Tisch gedeckt');
select public.gift_star(pg_temp.c('lia'), 'Zähne geputzt');
do $$ begin
  perform public.gift_star(pg_temp.c('lia'), 'Noch einer');
  raise exception 'FEHLGESCHLAGEN: vierter Stern';
exception when raise_exception then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: höchstens 3 Sterne pro Tag';
end $$;
select pg_temp.erwarte((select earned = 3 from public.kid_stars(pg_temp.c('hh')) where member_id = pg_temp.c('lia')), 'geschenkte Sterne im Sternekonto');
do $$ begin
  perform public.gift_star(pg_temp.c('papi'), 'Erwachsener');
  raise exception 'FEHLGESCHLAGEN: Stern an Erwachsene';
exception when others then
  if sqlerrm like 'FEHLGESCHLAGEN%' then raise; end if;
  raise notice 'ok: Sterne nur an Kinder';
end $$;

-- T6: Herz vom Kind, Eltern +5 XP (max. 3 belohnte)
insert into ctx select 'h1', public.kid_heart(pg_temp.c('lia'), pg_temp.c('mami'))::text;
select pg_temp.erwarte((select kind = 'heart' and recipient_xp = 5 and member_id = pg_temp.c('lia') from thanks where id = pg_temp.c('h1')), 'Herz vom Kind gibt Mami 5 XP');
select public.kid_heart(pg_temp.c('lia'), pg_temp.c('papi'));
select public.kid_heart(pg_temp.c('lia'), pg_temp.c('papi'));
insert into ctx select 'h4', public.kid_heart(pg_temp.c('lia'), pg_temp.c('papi'))::text;
select pg_temp.erwarte((select recipient_xp = 0 from thanks where id = pg_temp.c('h4')), 'viertes Herz ohne XP');
reset role;
