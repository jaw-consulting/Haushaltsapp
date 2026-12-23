-- Tests für Abo «Ultra» und den Zähler der KI-Sprachbefehle (spec 27)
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

insert into auth.users (id, email) values ('27000000-0000-0000-0000-00000000000a', 'uma@u27.test'), ('27000000-0000-0000-0000-00000000000b', 'fremd@u27.test');
select pg_temp.als('27000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie U', 'Uma', array['savings'])::text;

select pg_temp.erwarte(public.has_plus(pg_temp.c('hh')) and not (public.ultra_state(pg_temp.c('hh')) ->> 'active')::boolean, 'Plus-Testphase schaltet Ultra nicht frei');
select pg_temp.erwarte(public.use_voice(pg_temp.c('hh')) = 'ultra_required', 'Ohne Ultra kein KI-Befehl');
do $$ begin
  update households set ultra_until = now() + interval '1 year' where id = pg_temp.c('hh');
  raise exception 'FEHLGESCHLAGEN: App kann Ultra selbst setzen';
exception when insufficient_privilege then raise notice 'ok: Ultra kann nur der Server setzen';
end $$;
do $$ begin
  perform * from voice_usage;
  raise exception 'FEHLGESCHLAGEN: Zähler direkt lesbar';
exception when insufficient_privilege then raise notice 'ok: Zähler nicht direkt erreichbar';
end $$;

reset role;
select pg_temp.erwarte(not exists (select 1 from voice_usage), 'Abgelehnte Befehle zählen nicht');
update households set ultra_until = now() + interval '1 month' where id = pg_temp.c('hh');
select pg_temp.als('27000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.use_voice(pg_temp.c('hh')) = 'best', 'Mit Ultra: stärkste KI');
select pg_temp.erwarte(public.ultra_state(pg_temp.c('hh')) = '{"active": true, "left": 499}'::jsonb, 'Stand: aktiv, 499 übrig');

reset role;
update voice_usage set used = 99;
select pg_temp.als('27000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.use_voice(pg_temp.c('hh')) = 'best', 'Befehl 100: noch stärkste KI');
select pg_temp.erwarte(public.use_voice(pg_temp.c('hh')) = 'light', 'Befehl 101: günstige KI');
reset role;
update voice_usage set used = 499;
select pg_temp.als('27000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.use_voice(pg_temp.c('hh')) = 'light', 'Befehl 500 geht noch');
select pg_temp.erwarte(public.use_voice(pg_temp.c('hh')) = 'limit', 'Befehl 501: Schluss');
reset role;
select pg_temp.erwarte((select used from voice_usage) = 500, 'Zähler bleibt an der Grenze stehen');
update voice_usage set month = month - interval '1 month';
select pg_temp.als('27000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.use_voice(pg_temp.c('hh')) = 'best', 'Neuer Monat beginnt bei null');

reset role;
update households set ultra_until = now() - interval '1 minute' where id = pg_temp.c('hh');
select pg_temp.als('27000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.use_voice(pg_temp.c('hh')) = 'ultra_required', 'Abgelaufenes Ultra gilt nicht mehr');

select pg_temp.als('27000000-0000-0000-0000-00000000000b');
do $$ begin
  perform public.use_voice(pg_temp.c('hh'));
  raise exception 'FEHLGESCHLAGEN: Fremde können Befehle verbrauchen';
exception when insufficient_privilege then raise notice 'ok: Fremde können keine Befehle verbrauchen';
end $$;
do $$ begin
  perform public.ultra_state(pg_temp.c('hh'));
  raise exception 'FEHLGESCHLAGEN: Fremde sehen den Stand';
exception when insufficient_privilege then raise notice 'ok: Fremde sehen den Stand nicht';
end $$;
select pg_temp.als(null);
do $$ begin
  perform public.use_voice(pg_temp.c('hh'));
  raise exception 'FEHLGESCHLAGEN: ohne Login möglich';
exception when insufficient_privilege then raise notice 'ok: ohne Login gesperrt';
end $$;
reset role;
