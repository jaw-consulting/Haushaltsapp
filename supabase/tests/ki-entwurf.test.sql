-- Tests für den Zähler der KI-Entwürfe im Bauplaner (spec 32)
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

insert into auth.users (id, email) values ('32000000-0000-0000-0000-00000000000a', 'bea@b32.test'), ('32000000-0000-0000-0000-00000000000b', 'fremd@b32.test');
select pg_temp.als('32000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie B', 'Bea', array['savings'])::text;

select pg_temp.erwarte(public.use_build(pg_temp.c('hh')) = 'ultra_required', 'Ohne Ultra kein Entwurf');
select pg_temp.erwarte(public.build_state(pg_temp.c('hh')) = '{"active": false, "left": 20}'::jsonb, 'Stand ohne Ultra');
do $$ begin
  perform * from build_usage;
  raise exception 'FEHLGESCHLAGEN: Zähler direkt lesbar';
exception when insufficient_privilege then raise notice 'ok: Zähler nicht direkt erreichbar';
end $$;

reset role;
select pg_temp.erwarte(not exists (select 1 from build_usage), 'Abgelehntes zählt nicht');
update households set ultra_until = now() + interval '1 month' where id = pg_temp.c('hh');
select pg_temp.als('32000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.use_build(pg_temp.c('hh')) = 'ok', 'Mit Ultra geht es');
select pg_temp.erwarte(public.build_state(pg_temp.c('hh')) = '{"active": true, "left": 19}'::jsonb, 'Stand: 19 übrig');
reset role;
update build_usage set used = 19;
select pg_temp.als('32000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.use_build(pg_temp.c('hh')) = 'ok', 'Entwurf 20 geht noch');
select pg_temp.erwarte(public.use_build(pg_temp.c('hh')) = 'limit', 'Entwurf 21: Schluss');
reset role;
select pg_temp.erwarte((select used from build_usage) = 20, 'Zähler bleibt an der Grenze stehen');
update build_usage set month = month - interval '1 month';
select pg_temp.als('32000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte(public.use_build(pg_temp.c('hh')) = 'ok', 'Neuer Monat beginnt bei null');

select pg_temp.als('32000000-0000-0000-0000-00000000000b');
do $$ begin
  perform public.use_build(pg_temp.c('hh'));
  raise exception 'FEHLGESCHLAGEN: Fremde verbrauchen Entwürfe';
exception when insufficient_privilege then raise notice 'ok: Fremde kommen nicht dran';
end $$;
do $$ begin
  perform public.build_state(pg_temp.c('hh'));
  raise exception 'FEHLGESCHLAGEN: Fremde sehen den Stand';
exception when insufficient_privilege then raise notice 'ok: Fremde sehen den Stand nicht';
end $$;
select pg_temp.als(null);
do $$ begin
  perform public.use_build(pg_temp.c('hh'));
  raise exception 'FEHLGESCHLAGEN: ohne Login';
exception when insufficient_privilege then raise notice 'ok: ohne Login nichts';
end $$;
reset role;
