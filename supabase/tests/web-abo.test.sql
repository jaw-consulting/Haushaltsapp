-- Tests für den Web-Verkauf (Ultra/Plus über Stripe)
\set ON_ERROR_STOP 1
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
create or replace function pg_temp.verboten(p_sql text, p_text text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'ok: % (%)', p_text, sqlerrm;
    return;
  end;
  raise exception 'FEHLGESCHLAGEN: %', p_text;
end $$;
create temp table ctx (k text primary key, v text);
grant all on ctx to anon, authenticated, service_role;
create or replace function pg_temp.c(p_k text) returns uuid language sql as $$ select v::uuid from ctx where k = p_k $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

insert into auth.users (id, email) values
  ('d8000000-0000-0000-0000-00000000000a', 'mami-abo@test'), ('d8000000-0000-0000-0000-00000000000b', 'papi-abo@test'),
  ('d8000000-0000-0000-0000-00000000000c', 'fremd-abo@test');
select pg_temp.als('d8000000-0000-0000-0000-00000000000a');
insert into ctx select 'hh', public.create_household('Familie Abo', 'Mami')::text;
select pg_temp.als('d8000000-0000-0000-0000-00000000000c');
insert into ctx select 'hh2', public.create_household('Fremde', 'Fremd')::text;
reset role;
insert into ctx select 'mami', id::text from members where household_id = pg_temp.c('hh');
with m as (insert into members (household_id, user_id, display_name) values (pg_temp.c('hh'), 'd8000000-0000-0000-0000-00000000000b', 'Papi') returning id)
insert into ctx select 'papi', id::text from m;

-- Ultra schliesst Plus ein, auch wenn das Plus-Datum vorbei ist
update households set plus_until = now() - interval '1 day' where id = pg_temp.c('hh');
select pg_temp.erwarte(not public.has_plus(pg_temp.c('hh')), 'ohne Plus und Ultra kein Plus');
update households set ultra_until = now() + interval '1 day' where id = pg_temp.c('hh');
select pg_temp.erwarte(public.has_plus(pg_temp.c('hh')), 'Ultra schliesst Plus ein');
update households set ultra_until = null, plus_until = '2027-06-30' where id = pg_temp.c('hh');

-- Nur der Server setzt Abos
select pg_temp.als('d8000000-0000-0000-0000-00000000000a');
select pg_temp.verboten(format('select public.apply_subscription(%L, %L, ''ultra'', ''month'', ''cus_1'', ''sub_1'', ''active'', now() + interval ''30 days'', false)', pg_temp.c('hh'), pg_temp.c('mami')), 'App kann kein Abo setzen');
select pg_temp.verboten('select * from household_subscriptions', 'App liest keine Stripe-Nummern');
select pg_temp.erwarte(public.subscription_state(pg_temp.c('hh')) is null, 'ohne Abo: nichts');

-- Kauf durch Mami
set role service_role;
select pg_temp.erwarte(public.apply_subscription(pg_temp.c('hh'), pg_temp.c('mami'), 'ultra', 'month', 'cus_1', 'sub_1', 'active', now() + interval '30 days', false) = 'ok', 'Webhook schaltet frei');
reset role;
select pg_temp.erwarte((select ultra_until > now() + interval '29 days' from households where id = pg_temp.c('hh')), 'Ultra bis Laufzeitende');
select pg_temp.erwarte((select plus_until = '2027-06-30' from households where id = pg_temp.c('hh')), 'Plus-Gratisphase bleibt');
select pg_temp.als('d8000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select public.subscription_state(pg_temp.c('hh')) ->> 'payer') = 'Mami'
  and not (public.subscription_state(pg_temp.c('hh')) ->> 'mine')::boolean, 'Papi sieht: Mami zahlt');
select pg_temp.als('d8000000-0000-0000-0000-00000000000a');
select pg_temp.erwarte((public.subscription_state(pg_temp.c('hh')) ->> 'mine')::boolean, 'Mami sieht: ich zahle');
select pg_temp.als('d8000000-0000-0000-0000-00000000000c');
select pg_temp.verboten(format('select public.subscription_state(%L)', pg_temp.c('hh')), 'Fremde sehen kein Abo');

-- Zweites Abo im selben Haushalt wird abgelehnt (Webhook kündigt und erstattet)
set role service_role;
select pg_temp.erwarte(public.apply_subscription(pg_temp.c('hh'), pg_temp.c('papi'), 'ultra', 'year', 'cus_2', 'sub_2', 'active', now() + interval '1 year', false) = 'duplicate', 'zweites Abo: duplicate');
-- Doppelte Meldung desselben Abos schadet nicht
select pg_temp.erwarte(public.apply_subscription(pg_temp.c('hh'), pg_temp.c('mami'), 'ultra', 'month', 'cus_1', 'sub_1', 'active', now() + interval '30 days', true) = 'ok', 'gleiche Meldung nochmals');
reset role;
select pg_temp.erwarte((select count(*) = 1 from household_subscriptions where household_id = pg_temp.c('hh')), 'nur ein Abo gespeichert');

-- Beendet: Ultra endet, Plus bleibt
set role service_role;
select public.apply_subscription(pg_temp.c('hh'), pg_temp.c('mami'), 'ultra', 'month', 'cus_1', 'sub_1', 'canceled', now(), false);
reset role;
select pg_temp.erwarte((select ultra_until <= now() and plus_until = '2027-06-30' from households where id = pg_temp.c('hh')), 'beendet: Ultra aus, Plus bleibt');

-- Neues Abo, dann verlässt die zahlende Person den Haushalt -> Kündigung auf Laufzeitende
set role service_role;
select public.apply_subscription(pg_temp.c('hh'), pg_temp.c('papi'), 'ultra', 'year', 'cus_2', 'sub_3', 'active', now() + interval '1 year', false);
reset role;
delete from members where id = pg_temp.c('papi');
select pg_temp.erwarte((select cancel_request = 'period_end' from household_subscriptions where stripe_subscription_id = 'sub_3'), 'zahlende Person weg: Kündigung aufs Laufzeitende');
-- Haushalt gelöscht -> sofort
delete from households where id = pg_temp.c('hh');
select pg_temp.erwarte((select cancel_request = 'now' and household_id is null from household_subscriptions where stripe_subscription_id = 'sub_3'), 'Haushalt weg: sofort kündigen, Stripe-Nummer bleibt');
select pg_temp.erwarte((select cancel_request is null from household_subscriptions where stripe_subscription_id = 'sub_1'), 'beendetes Abo braucht keinen Auftrag');
