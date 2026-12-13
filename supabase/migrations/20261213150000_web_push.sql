-- Web-Push und Push-Zeitplan ohne Dashboard-Secrets.
-- Geheimnisse liegen im Vault und werden nie ausgegeben:
--   notify_cron_secret (hier zufällig erzeugt), vapid_public_key/vapid_private_key (erzeugt die Edge Function
--   beim ersten Lauf und legt sie über set_vapid_keys ab), project_url (kein Geheimnis, einmalig per SQL).
-- Die Edge Function "notify" liest sie über notify_config() mit der Service-Rolle.

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'notify_cron_secret')
where not exists (select 1 from vault.secrets where name = 'notify_cron_secret');
select vault.create_secret('https://ajelcfpvdfxxnmgujgwh.supabase.co', 'project_url')
where not exists (select 1 from vault.secrets where name = 'project_url');

create or replace function public.notify_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'vapid_public', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_public_key'),
    'vapid_private', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private_key'),
    'cron_secret', (select decrypted_secret from vault.decrypted_secrets where name = 'notify_cron_secret')
  )
$$;
revoke execute on function public.notify_config() from public, anon, authenticated;
grant execute on function public.notify_config() to service_role;

-- Einmalig: VAPID-Schlüssel ablegen (nur Service-Rolle, überschreibt nie)
create or replace function public.set_vapid_keys(p_public text, p_private text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from vault.secrets where name = 'vapid_public_key') then
    perform vault.create_secret(p_public, 'vapid_public_key');
    perform vault.create_secret(p_private, 'vapid_private_key');
  end if;
end $$;
revoke execute on function public.set_vapid_keys(text, text) from public, anon, authenticated;
grant execute on function public.set_vapid_keys(text, text) to service_role;

-- Öffentlicher Schlüssel für die App (kein Geheimnis)
create or replace function public.vapid_public_key() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'vapid_public_key'
$$;
revoke execute on function public.vapid_public_key() from public, anon;
grant execute on function public.vapid_public_key() to authenticated;

-- Zeitplan nur, wo pg_cron/pg_net verfügbar sind (Supabase; nicht in der lokalen Test-Datenbank)
do $do$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net with schema extensions;
    perform cron.schedule(
  'notify-every-15-min',
  '*/15 * * * *',
  $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'notify_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $cron$
);
  end if;
end $do$;
