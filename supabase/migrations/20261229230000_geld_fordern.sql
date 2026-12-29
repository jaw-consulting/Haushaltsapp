-- Geld fordern, Eingang bestätigen und Monatsbilanz (spec 37, Jamal 2026-12-29).
--
-- 1. Aufteilung «treat»: eine Person übernimmt alles für alle. Der Anteil liegt ganz bei ihr, die Monatsbilanz
--    zeigt es als «spendiert» (im Unterschied zu «nur für mich», das wie bisher ein einzelner Anteil bleibt).
-- 2. money_requests: Wer Geld zugut hat, fordert es an. Der offene Betrag folgt dem Ausgleich in der Kasse
--    (expense_id leer) oder kommt neu dazu und wird dann gleich als Ausgabe verbucht (expense_id gesetzt).
--    Erst wenn die Person, die das Geld bekommt, den Eingang bestätigt, wird der Ausgleich gebucht. Teilbeträge gehen.
-- 3. profiles.last_monthly_on: Monatsbilanz als Mitteilung, einmal pro Monat.

-- ---------- 1. Eine Person übernimmt alles ----------
alter table public.household_expenses drop constraint household_expenses_split_mode_check;
alter table public.household_expenses add constraint household_expenses_split_mode_check
  check (split_mode in ('equal', 'percent', 'amount', 'treat'));

create or replace function public.compute_shares(p_household_id uuid, p_amount numeric, p_mode text, p_split jsonb)
returns table(member_id uuid, amount numeric)
language plpgsql stable security definer set search_path to '' as $function$
declare
  v_ids uuid[];
  v_vals numeric[];
  v_n int;
  v_sum numeric;
  v_out numeric[];
  i int;
begin
  select coalesce(array_agg((e ->> 'member_id')::uuid order by o), '{}'), coalesce(array_agg(coalesce((e ->> 'value')::numeric, 0) order by o), '{}')
  into v_ids, v_vals
  from jsonb_array_elements(coalesce(p_split, '[]'::jsonb)) with ordinality as x(e, o);
  if cardinality(v_ids) = 0 then -- leer = alle Erwachsenen gleich
    select array_agg(m.id order by m.created_at), array_agg(1::numeric) into v_ids, v_vals
    from public.members m where m.household_id = p_household_id and (m.user_id is not null or m.is_adult);
    p_mode := 'equal';
  end if;
  v_n := cardinality(v_ids);
  if v_n = 0 or (select count(distinct x) from unnest(v_ids) x) <> v_n then
    raise exception 'Bitte Personen für die Aufteilung wählen.' using errcode = 'P0001';
  end if;
  v_out := array_fill(0::numeric, array[v_n]);
  if p_mode = 'equal' then
    for i in 1..v_n loop v_out[i] := floor(p_amount * 100 / v_n) / 100; end loop;
  elsif p_mode = 'percent' then
    select sum(x) into v_sum from unnest(v_vals) x;
    if v_sum <> 100 or exists (select 1 from unnest(v_vals) x where x < 0) then
      raise exception 'Die Prozente müssen zusammen 100 ergeben.' using errcode = 'P0001';
    end if;
    for i in 1..v_n loop v_out[i] := floor(p_amount * v_vals[i]) / 100; end loop;
  elsif p_mode = 'amount' then
    select sum(x) into v_sum from unnest(v_vals) x;
    if v_sum <> p_amount or exists (select 1 from unnest(v_vals) x where x < 0) then
      raise exception 'Die Beträge müssen zusammen den Gesamtbetrag ergeben.' using errcode = 'P0001';
    end if;
    for i in 1..v_n loop v_out[i] := round(v_vals[i], 2); end loop;
  elsif p_mode = 'treat' then
    if v_n <> 1 then
      raise exception 'Bitte eine Person wählen, die alles übernimmt.' using errcode = 'P0001';
    end if;
    v_out[1] := p_amount;
  else
    raise exception 'Unbekannte Aufteilung.' using errcode = 'P0001';
  end if;
  v_out[1] := v_out[1] + (p_amount - (select sum(x) from unnest(v_out) x));
  return query select v_ids[g], v_out[g] from generate_subscripts(v_ids, 1) g;
end $function$;


-- ---------- 2. Geld fordern ----------
-- status: open (offen) -> sent («Ich habe bezahlt») -> paid (Eingang bestätigt); declined = «Stimmt nicht».
-- notify: welche Mitteilung die Edge Function notify noch verschicken muss (danach wieder leer).
create table public.money_requests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  creditor_id uuid not null references public.members (id) on delete cascade, -- bekommt das Geld
  debtor_id uuid not null references public.members (id) on delete cascade, -- zahlt
  amount numeric(10, 2) not null check (amount > 0 and amount <= 100000),
  received numeric(10, 2) not null default 0 check (received >= 0),
  note text check (char_length(note) <= 80),
  status text not null default 'open' check (status in ('open', 'sent', 'paid', 'declined')),
  notify text check (notify in ('asked', 'sent', 'partial', 'paid', 'declined')),
  month date not null check (extract(day from month) = 1),
  expense_id uuid references public.household_expenses (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint money_requests_two_people check (creditor_id <> debtor_id)
);
create index money_requests_household_idx on public.money_requests (household_id, status);
create index money_requests_notify_idx on public.money_requests (updated_at) where notify is not null;
-- pro Paar höchstens eine offene Forderung für den Ausgleich
create unique index money_requests_one_balance on public.money_requests (creditor_id, debtor_id)
  where expense_id is null and status in ('open', 'sent');
create trigger money_requests_touch before update on public.money_requests
  for each row execute function public.touch_updated_at();

-- Eine Forderung geht nur die zwei Beteiligten etwas an. Schreiben nur über die Funktionen unten.
alter table public.money_requests enable row level security;
create policy money_requests_select on public.money_requests for select to authenticated
  using (public.my_member_id(household_id) in (creditor_id, debtor_id));
revoke all on public.money_requests from anon, authenticated;
grant select on public.money_requests to authenticated;

-- Wird der verbuchte Betrag nachträglich korrigiert, gilt das auch für die offene Forderung
create function public.money_request_follow_expense() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.money_requests set amount = new.amount
  where expense_id = new.id and status in ('open', 'sent') and new.amount > received;
  return null;
end $$;
create trigger household_expenses_money_request after update of amount on public.household_expenses
  for each row when (old.amount is distinct from new.amount) execute function public.money_request_follow_expense();

-- Fordern. p_new = false: offener Ausgleich, höchstens was gerade offen ist. p_new = true: neuer Betrag mit Grund.
create function public.request_money(
  p_household_id uuid, p_debtor uuid, p_amount numeric, p_note text default null, p_new boolean default false, p_month date default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_member_id(p_household_id);
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_open numeric;
  v_expense uuid;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Haushalt nicht gefunden.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.households h where h.id = p_household_id and 'savings' = any (h.enabled_modules)) then
    raise exception 'Das Modul Finanzen ist in diesem Haushalt nicht aktiv.' using errcode = 'P0001';
  end if;
  if p_debtor is null or p_debtor = v_me or not exists (
    select 1 from public.members m where m.id = p_debtor and m.household_id = p_household_id and (m.user_id is not null or m.is_adult)) then
    raise exception 'Bitte eine andere erwachsene Person wählen.' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <> round(p_amount, 2) or p_amount <= 0 or p_amount > 100000 then
    raise exception 'Bitte einen gültigen Betrag eingeben.' using errcode = 'P0001';
  end if;
  if p_new then
    if v_note is null then
      raise exception 'Wofür ist das Geld?' using errcode = 'P0001';
    end if;
    v_expense := public.save_household_expense(p_household_id, v_note, p_amount, 'other', v_today, v_me, 'equal',
      jsonb_build_array(jsonb_build_object('member_id', p_debtor, 'value', 1)));
  else
    delete from public.money_requests
    where creditor_id = v_me and debtor_id = p_debtor and expense_id is null and status in ('open', 'sent');
    select least(max(b.net) filter (where b.member_id = v_me), -max(b.net) filter (where b.member_id = p_debtor)) into v_open
    from public.cash_balances(p_household_id) b;
    v_open := v_open - coalesce((select sum(r.amount - r.received) from public.money_requests r
      where r.creditor_id = v_me and r.debtor_id = p_debtor and r.status in ('open', 'sent')), 0);
    if coalesce(v_open, 0) < p_amount then
      raise exception 'So viel ist gerade nicht offen.' using errcode = 'P0001';
    end if;
  end if;
  insert into public.money_requests (household_id, creditor_id, debtor_id, amount, note, notify, month, expense_id)
  values (p_household_id, v_me, p_debtor, p_amount, left(v_note, 80), 'asked',
          coalesce(date_trunc('month', p_month)::date, date_trunc('month', v_today)::date), v_expense)
  returning id into v_id;
  return v_id;
end $$;

-- «Ich habe bezahlt». Ohne Forderung (p_request_id leer) entsteht sie hier, damit die andere Person bestätigen kann.
create function public.mark_money_sent(
  p_household_id uuid, p_creditor uuid, p_amount numeric, p_request_id uuid default null, p_month date default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_member_id(p_household_id);
begin
  if v_me is null then
    raise exception 'Haushalt nicht gefunden.' using errcode = 'P0002';
  end if;
  if p_request_id is not null then
    update public.money_requests set status = 'sent', notify = 'sent'
    where id = p_request_id and household_id = p_household_id and debtor_id = v_me and status = 'open';
    if not found then
      raise exception 'Diese Forderung ist nicht mehr offen.' using errcode = 'P0002';
    end if;
    return;
  end if;
  -- bestätigen kann nur, wer ein eigenes Konto hat
  if p_creditor is null or p_creditor = v_me or not exists (
    select 1 from public.members m where m.id = p_creditor and m.household_id = p_household_id and m.user_id is not null) then
    raise exception 'Diese Person kann den Eingang nicht bestätigen.' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <> round(p_amount, 2) or p_amount <= 0 or p_amount > 100000 then
    raise exception 'Bitte einen gültigen Betrag eingeben.' using errcode = 'P0001';
  end if;
  insert into public.money_requests (household_id, creditor_id, debtor_id, amount, status, notify, month)
  values (p_household_id, p_creditor, v_me, p_amount, 'sent', 'sent',
          coalesce(date_trunc('month', p_month)::date, date_trunc('month', now() at time zone 'Europe/Zurich')::date))
  on conflict (creditor_id, debtor_id) where expense_id is null and status in ('open', 'sent')
  do update set status = 'sent', notify = 'sent';
end $$;

-- Eingang bestätigen (nur wer das Geld bekommt). Bucht den Ausgleich; bei einer Teilzahlung bleibt der Rest offen.
-- Der Betrag wird zuerst der genannten Forderung angerechnet, was übrig ist den anderen zwischen den beiden.
create function public.confirm_money_received(
  p_household_id uuid, p_debtor uuid, p_amount numeric, p_request_id uuid default null, p_month date default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := public.my_member_id(p_household_id);
  v_month date;
  v_left numeric := p_amount;
  v_take numeric;
  r public.money_requests%rowtype;
begin
  if v_me is null then
    raise exception 'Haushalt nicht gefunden.' using errcode = 'P0002';
  end if;
  if p_amount is null or p_amount <> round(p_amount, 2) or p_amount <= 0 or p_amount > 100000 then
    raise exception 'Bitte einen gültigen Betrag eingeben.' using errcode = 'P0001';
  end if;
  if p_request_id is not null then
    -- zweimal tippen (oder zwei Geräte) darf nicht doppelt buchen
    select month into v_month from public.money_requests
    where id = p_request_id and creditor_id = v_me and debtor_id = p_debtor and status in ('open', 'sent') for update;
    if not found then
      raise exception 'Diese Forderung ist nicht mehr offen.' using errcode = 'P0002';
    end if;
  end if;
  insert into public.settlements (household_id, from_member, to_member, amount, month)
  values (p_household_id, p_debtor, v_me, p_amount,
          coalesce(date_trunc('month', p_month)::date, v_month, date_trunc('month', now() at time zone 'Europe/Zurich')::date));
  for r in select * from public.money_requests q
           where q.creditor_id = v_me and q.debtor_id = p_debtor and q.status in ('open', 'sent')
           order by (q.id is not distinct from p_request_id) desc, (q.expense_id is null) desc, q.created_at for update loop
    exit when v_left <= 0;
    v_take := least(v_left, r.amount - r.received);
    v_left := v_left - v_take;
    update public.money_requests
    set received = received + v_take,
        status = case when received + v_take >= amount then 'paid' else 'open' end,
        notify = case when received + v_take >= amount then 'paid' else 'partial' end
    where id = r.id;
  end loop;
end $$;

-- «Stimmt nicht»: nur solange noch nichts bezahlt ist. Der dafür verbuchte Betrag fällt wieder weg.
create function public.decline_money_request(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.money_requests%rowtype;
begin
  select * into r from public.money_requests where id = p_id for update;
  if not found or r.debtor_id is distinct from public.my_member_id(r.household_id) or r.status <> 'open' or r.received > 0 then
    raise exception 'Diese Forderung ist nicht mehr offen.' using errcode = 'P0002';
  end if;
  update public.money_requests set status = 'declined', notify = 'declined', expense_id = null where id = p_id;
  if r.expense_id is not null then
    delete from public.household_expenses where id = r.expense_id;
  end if;
end $$;

-- Zurückziehen oder eine abgelehnte Forderung wegräumen (nur wer gefordert hat)
create function public.withdraw_money_request(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.money_requests%rowtype;
begin
  select * into r from public.money_requests where id = p_id for update;
  if not found or r.creditor_id is distinct from public.my_member_id(r.household_id) or r.status = 'paid' then
    raise exception 'Diese Forderung ist nicht mehr offen.' using errcode = 'P0002';
  end if;
  delete from public.money_requests where id = p_id;
  if r.expense_id is not null and r.received = 0 then
    delete from public.household_expenses where id = r.expense_id;
  end if;
end $$;

revoke execute on function public.money_request_follow_expense() from public, anon, authenticated;
revoke execute on function public.request_money(uuid, uuid, numeric, text, boolean, date),
  public.mark_money_sent(uuid, uuid, numeric, uuid, date), public.confirm_money_received(uuid, uuid, numeric, uuid, date),
  public.decline_money_request(uuid), public.withdraw_money_request(uuid) from public, anon;
grant execute on function public.request_money(uuid, uuid, numeric, text, boolean, date),
  public.mark_money_sent(uuid, uuid, numeric, uuid, date), public.confirm_money_received(uuid, uuid, numeric, uuid, date),
  public.decline_money_request(uuid), public.withdraw_money_request(uuid) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.money_requests;
  end if;
end $$;

-- ---------- 3. Monatsbilanz als Mitteilung ----------
alter table public.profiles add column last_monthly_on date;
