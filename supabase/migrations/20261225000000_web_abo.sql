-- Web-Verkauf von Ultra (später auch Plus) über Stripe. Vorbereitet 2026-12-24, wartet auf Jamals Ja.
-- Plan: Verkaufsplan, Tab «Web-Verkauf». Freischalten tut nur der Server (Edge Function stripe-webhook mit Service-Rolle).
--
-- Drei Lücken aus dem Plan:
--   1. has_plus kennt Ultra nicht -> Ultra schliesst Plus ein.
--   2. plus_source ohne Web-Wert -> 'web'.
--   3. Löschen kennt keine Abos -> Abo-Zeilen bleiben beim Löschen von Haushalt oder zahlender Person stehen
--      (Fremdschlüssel auf null) und bekommen einen Kündigungsauftrag. Die Edge Function notify führt ihn
--      bei Stripe aus (alle 15 Minuten): Haushalt gelöscht = sofort, zahlende Person weg = auf das bezahlte Datum.

-- 1. Ultra schliesst Plus ein
create or replace function public.has_plus(p_household_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select plus_until > now() or coalesce(ultra_until > now(), false)
                   from public.households where id = p_household_id), false)
$$;

-- 2. Herkunft Web
alter table public.households drop constraint if exists households_plus_source_check;
alter table public.households add constraint households_plus_source_check
  check (plus_source in ('trial', 'store', 'gift', 'web'));

-- Abos aus dem Web. Höchstens ein laufendes pro Haushalt.
create table public.household_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households (id) on delete set null,
  member_id uuid references public.members (id) on delete set null,
  product text not null check (product in ('ultra', 'plus')),
  billing text not null check (billing in ('month', 'year')),
  stripe_customer_id text not null,
  stripe_subscription_id text not null unique,
  status text not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  -- Auftrag an notify: 'now' (Haushalt gelöscht) oder 'period_end' (zahlende Person weg); erledigt = cancel_done_at
  cancel_request text check (cancel_request in ('now', 'period_end')),
  cancel_done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index household_subscriptions_one_alive on public.household_subscriptions (household_id)
  where status in ('active', 'trialing', 'past_due', 'incomplete') and household_id is not null;
create index household_subscriptions_cancel_idx on public.household_subscriptions (cancel_request)
  where cancel_request is not null and cancel_done_at is null;
create trigger household_subscriptions_touch before update on public.household_subscriptions
  for each row execute function public.touch_updated_at();

-- Nur die Service-Rolle liest und schreibt; die App bekommt subscription_state()
alter table public.household_subscriptions enable row level security;
revoke all on public.household_subscriptions from anon, authenticated;

-- 3. Löschen: Kündigungsauftrag setzen, sobald Haushalt oder zahlende Person verschwinden
create function public.household_subscriptions_orphan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.cancel_done_at is null and new.status not in ('canceled', 'incomplete_expired') then
    if new.household_id is null and old.household_id is not null then
      new.cancel_request := 'now';
    elsif new.member_id is null and old.member_id is not null and new.cancel_request is null then
      new.cancel_request := 'period_end';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.household_subscriptions_orphan() from public, anon, authenticated;
create trigger household_subscriptions_orphan before update of household_id, member_id on public.household_subscriptions
  for each row execute function public.household_subscriptions_orphan();

-- Was die App anzeigen darf: Abo, Laufzeit, nächstes Datum, wer bezahlt, ob ich es bin
create function public.subscription_state(p_household_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_s public.household_subscriptions%rowtype;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Kein Zugriff.' using errcode = '42501';
  end if;
  select * into v_s from public.household_subscriptions
   where household_id = p_household_id and status in ('active', 'trialing', 'past_due', 'incomplete')
   order by created_at desc limit 1;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'product', v_s.product,
    'billing', v_s.billing,
    'status', v_s.status,
    'period_end', v_s.current_period_end,
    'cancel_at_period_end', v_s.cancel_at_period_end,
    'payer', (select display_name from public.members where id = v_s.member_id),
    'mine', v_s.member_id is not null and v_s.member_id = public.my_member_id(p_household_id)
  );
end $$;
revoke execute on function public.subscription_state(uuid) from public, anon;
grant execute on function public.subscription_state(uuid) to authenticated;

-- Vom Webhook aufgerufen (Service-Rolle): Stand von Stripe übernehmen und Ultra/Plus setzen.
-- Freigeschaltet bis Laufzeitende, solange das Abo aktiv ist; bei «past_due» bleibt das bezahlte Datum stehen.
-- Plus-Datum wird nie verkürzt (Gratis-Phase bis 30.6.2027 bleibt).
create function public.apply_subscription(
  p_household_id uuid, p_member_id uuid, p_product text, p_billing text, p_customer text, p_subscription text,
  p_status text, p_period_end timestamptz, p_cancel_at_period_end boolean
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_other text;
  v_alive boolean := p_status in ('active', 'trialing', 'past_due', 'incomplete');
begin
  if p_household_id is null or not exists (select 1 from public.households where id = p_household_id) then
    return 'household_gone';
  end if;
  -- Zweites laufendes Abo im selben Haushalt: Webhook kündigt und erstattet es
  select stripe_subscription_id into v_other from public.household_subscriptions
   where household_id = p_household_id and stripe_subscription_id <> p_subscription
     and status in ('active', 'trialing', 'past_due', 'incomplete') limit 1;
  if v_other is not null and v_alive then
    return 'duplicate';
  end if;

  insert into public.household_subscriptions as s
    (household_id, member_id, product, billing, stripe_customer_id, stripe_subscription_id, status, current_period_end, cancel_at_period_end)
  values (p_household_id, p_member_id, p_product, p_billing, p_customer, p_subscription, p_status, p_period_end, p_cancel_at_period_end)
  on conflict (stripe_subscription_id) do update
    set product = excluded.product, billing = excluded.billing, status = excluded.status,
        current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end;

  if p_status in ('active', 'trialing') and p_period_end is not null then
    if p_product = 'ultra' then
      update public.households set ultra_until = greatest(coalesce(ultra_until, p_period_end), p_period_end) where id = p_household_id;
    else
      update public.households set plus_until = greatest(plus_until, p_period_end), plus_source = 'web' where id = p_household_id;
    end if;
  elsif not v_alive and p_product = 'ultra' then
    -- beendet (Kündigung wirksam, 14 Tage nicht bezahlt, Erstattung): Ultra endet jetzt, Plus bleibt wie es ist
    update public.households set ultra_until = least(coalesce(ultra_until, now()), now()) where id = p_household_id;
  end if;
  return 'ok';
end $$;
revoke execute on function public.apply_subscription(uuid, uuid, text, text, text, text, text, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.apply_subscription(uuid, uuid, text, text, text, text, text, timestamptz, boolean) to service_role;

-- Erfolgsmessung: auch ein Web-Kauf zählt als Umwandlung
create or replace function public.analytics_plus_converted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.plus_source in ('store', 'web') and old.plus_source is distinct from new.plus_source
     and exists (select 1 from public.members m where m.household_id = new.id and m.role = 'admin' and public.analytics_ok(m.user_id)) then
    perform public.analytics_event('plus_converted', new.id);
  end if;
  return new;
end $$;
