-- Einmalige Einrichtung des Push-Versands (nicht Teil der Migrationen, weil es Geheimnisse braucht
-- und lokal ohne Supabase nicht läuft). Ablauf siehe README, Abschnitt "Push einrichten".
--
-- Voraussetzungen:
--   1. Edge Function "notify" ist deployt (supabase/functions/notify).
--   2. Secret CRON_SECRET ist für Edge Functions gesetzt (gleicher Wert wie unten).

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Werte im Vault ablegen (Platzhalter ersetzen):
-- select vault.create_secret('https://<projekt-ref>.supabase.co', 'project_url');
-- select vault.create_secret('<CRON_SECRET>', 'notify_cron_secret');

select cron.schedule(
  'notify-every-15-min',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'notify_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
