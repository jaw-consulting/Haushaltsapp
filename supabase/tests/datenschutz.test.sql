-- Tests für Auftrag 6 (Datenschutz)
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
grant execute on all functions in schema pg_temp to anon, authenticated;

insert into auth.users (id, email) values
  ('60000000-0000-0000-0000-00000000000a', 'mo@d6.test'),
  ('60000000-0000-0000-0000-00000000000b', 'nia@d6.test');

-- D8: Einwilligung
select pg_temp.als('60000000-0000-0000-0000-00000000000a');
insert into profiles (user_id) values (auth.uid());
select pg_temp.erwarte((select analytics_consent is null and analytics_consent_at is null from profiles), 'Ohne Antwort keine Einwilligung');
update profiles set analytics_consent = true where user_id = auth.uid();
select pg_temp.erwarte((select analytics_consent and analytics_consent_at is not null from profiles), 'Einwilligung mit Zeitpunkt');
update profiles set analytics_consent = false where user_id = auth.uid();
select pg_temp.erwarte((select not analytics_consent from profiles), 'Einwilligung jederzeit abschaltbar');

select pg_temp.als('60000000-0000-0000-0000-00000000000b');
select pg_temp.erwarte((select count(*) = 0 from profiles), 'Niemand sieht die Einstellungen anderer');
update profiles set analytics_consent = true where user_id = '60000000-0000-0000-0000-00000000000a';
reset role;
select pg_temp.erwarte((select not analytics_consent from profiles where user_id = '60000000-0000-0000-0000-00000000000a'),
  'Fremde können die Einwilligung nicht ändern');

\echo 'ALLE TESTS BESTANDEN'
