-- Auftrag 20: Fixkosten in der Haushaltskasse (spec 18, K10 bis K14)
-- Auftrag 21: Auto (spec 19, M1 bis M9)

-- ---------- Auftrag 20 ----------

-- K10: wiederkehrende Ausgaben (Fixkosten) sind gratis
drop trigger if exists recurring_expenses_plus on public.recurring_expenses;

create or replace function public.run_recurring(p_household_id uuid)
returns table (recurring_id uuid, title text, due_on date, booked boolean)
language plpgsql security definer set search_path = '' as $$
declare
  r public.recurring_expenses%rowtype;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Haushalt nicht gefunden.' using errcode = 'P0002';
  end if;
  for r in select * from public.recurring_expenses x
           where x.household_id = p_household_id and x.active and x.next_on <= v_today order by x.next_on for update loop
    if r.ask_amount then
      recurring_id := r.id; title := r.title; due_on := r.next_on; booked := false;
      return next;
      continue;
    end if;
    while r.next_on <= v_today loop
      perform public.save_household_expense(p_household_id, r.title, r.amount, r.category, r.next_on, r.paid_by,
                                            r.split_mode, r.split, null, null, null, null, r.id);
      recurring_id := r.id; title := r.title; due_on := r.next_on; booked := true;
      return next;
      r.next_on := (r.next_on + make_interval(months => r.every_months))::date;
    end loop;
    update public.recurring_expenses set next_on = r.next_on where id = r.id;
  end loop;
end $$;

-- K14: neue Kategorien Telefon & Internet, Abgaben & Gebühren
alter table public.household_expenses drop constraint household_expenses_category_check;
alter table public.household_expenses add constraint household_expenses_category_check check (category in
  ('groceries', 'household', 'rent', 'energy', 'telecom', 'fees', 'insurance', 'mobility', 'kids', 'leisure', 'health', 'renovation', 'other'));
alter table public.recurring_expenses drop constraint recurring_category;
alter table public.recurring_expenses add constraint recurring_category check (category in
  ('groceries', 'household', 'rent', 'energy', 'telecom', 'fees', 'insurance', 'mobility', 'kids', 'leisure', 'health', 'renovation', 'other'));

-- K13: Aufteilung der Fixkosten prüfen, bevor sie gespeichert wird (nur Erwachsene dieses Haushalts, Prozent = 100)
create function public.recurring_split_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if jsonb_array_length(new.split) > 0 then
    if exists (select 1 from jsonb_array_elements(new.split) e
               where not exists (select 1 from public.members m where m.id = (e ->> 'member_id')::uuid
                                   and m.household_id = new.household_id and m.user_id is not null)) then
      raise exception 'Aufteilen nur auf Erwachsene dieses Haushalts.' using errcode = 'P0001';
    end if;
    perform 1 from public.compute_shares(new.household_id, new.amount, new.split_mode, new.split);
  end if;
  return new;
end $$;
create trigger recurring_expenses_split before insert or update on public.recurring_expenses
  for each row execute function public.recurring_split_check();
revoke execute on function public.recurring_split_check() from public, anon, authenticated;

-- ---------- Auftrag 21: Auto ----------

alter table public.households drop constraint households_known_modules;
alter table public.households add constraint households_known_modules
  check (enabled_modules <@ array['chores', 'renovation', 'savings', 'car']);

-- M1: Fahrzeuge
create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  drive text not null default 'petrol' check (drive in ('electric', 'petrol', 'diesel', 'hybrid', 'plugin')),
  plate text check (char_length(plate) <= 20),
  monthly_budget numeric(10, 2) check (monthly_budget is null or (monthly_budget >= 0 and monthly_budget <= 100000)),
  home_kwh_price numeric(6, 4) check (home_kwh_price is null or (home_kwh_price >= 0 and home_kwh_price <= 5)), -- CHF pro kWh
  share_to_kasse boolean not null default false, -- M7: Kosten auch in der Haushaltskasse buchen
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index vehicles_household_idx on public.vehicles (household_id);

-- M2/M3: Kosten
create table public.vehicle_costs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  kind text not null check (kind in ('energy', 'service', 'tyres', 'insurance', 'tax', 'vignette', 'parking', 'leasing', 'wash', 'other')),
  amount numeric(10, 2) not null check (amount >= 0 and amount <= 100000),
  spent_on date not null default (now() at time zone 'Europe/Zurich')::date,
  odometer int check (odometer is null or (odometer >= 0 and odometer <= 3000000)),
  kwh numeric(8, 2) check (kwh is null or (kwh > 0 and kwh <= 1000)),
  liters numeric(8, 2) check (liters is null or (liters > 0 and liters <= 1000)),
  charge_place text check (charge_place is null or charge_place in ('home', 'away')),
  business boolean not null default false,
  note text check (char_length(note) <= 200),
  receipt_path text check (receipt_path is null or receipt_path like household_id::text || '/auto/%'),
  paid_by uuid references public.members (id) on delete set null, -- null = aus der Kasse (nur bei M7 relevant)
  household_expense_id uuid unique references public.household_expenses (id) on delete set null,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint vehicle_costs_charge check (charge_place is null or (kind = 'energy' and kwh is not null))
);
create index vehicle_costs_vehicle_idx on public.vehicle_costs (vehicle_id, spent_on desc);
create index vehicle_costs_household_idx on public.vehicle_costs (household_id, spent_on desc);

-- M5: Fahrtenbuch
create table public.vehicle_trips (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  vehicle_id uuid not null references public.vehicles (id) on delete cascade,
  trip_on date not null default (now() at time zone 'Europe/Zurich')::date,
  km numeric(8, 1) not null check (km > 0 and km <= 5000),
  purpose text not null check (char_length(btrim(purpose)) between 1 and 120),
  business boolean not null default true,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index vehicle_trips_vehicle_idx on public.vehicle_trips (vehicle_id, trip_on desc);

alter table public.household_expenses add column vehicle_cost_id uuid;

-- Funktion "Auto" muss aktiv sein, Fahrzeug muss zum Haushalt gehören, bezahlt von nur Erwachsene
create function public.car_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := to_jsonb(new);
begin
  if tg_op = 'INSERT' and not exists (select 1 from public.households h where h.id = new.household_id and 'car' = any (h.enabled_modules)) then
    raise exception 'Die Funktion Auto ist in diesem Haushalt nicht aktiv.' using errcode = 'P0001';
  end if;
  if j ->> 'vehicle_id' is not null and not exists (
    select 1 from public.vehicles v where v.id = (j ->> 'vehicle_id')::uuid and v.household_id = new.household_id) then
    raise exception 'Verweis auf einen anderen Haushalt.' using errcode = 'P0001';
  end if;
  if j ->> 'paid_by' is not null and not exists (
    select 1 from public.members m where m.id = (j ->> 'paid_by')::uuid and m.household_id = new.household_id and m.user_id is not null) then
    raise exception 'Nur Erwachsene dieses Haushalts.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger vehicles_check before insert or update on public.vehicles for each row execute function public.car_check();
create trigger vehicle_costs_check before insert or update on public.vehicle_costs for each row execute function public.car_check();
create trigger vehicle_trips_check before insert or update on public.vehicle_trips for each row execute function public.car_check();
create trigger vehicle_costs_created_by before insert on public.vehicle_costs for each row execute function public.set_created_by();
create trigger vehicle_trips_created_by before insert on public.vehicle_trips for each row execute function public.set_created_by();

-- M2/M3/M7: Kosten speichern (neu oder ändern) und bei gemeinsamem Auto in der Kasse spiegeln.
-- p_kasse_title kommt aus der App (in der Sprache des Nutzers), z. B. "Auto Zoe: Laden".
create function public.save_vehicle_cost(
  p_vehicle_id uuid, p_kind text, p_amount numeric, p_spent_on date default null,
  p_odometer int default null, p_kwh numeric default null, p_liters numeric default null, p_charge_place text default null,
  p_business boolean default false, p_note text default null, p_receipt_path text default null, p_paid_by uuid default null,
  p_kasse_title text default null, p_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.vehicles%rowtype;
  v_id uuid := p_id;
  v_exp uuid;
  v_date date := coalesce(p_spent_on, (now() at time zone 'Europe/Zurich')::date);
begin
  select * into v from public.vehicles where id = p_vehicle_id;
  if not found or not public.is_member(v.household_id)
     or not exists (select 1 from public.members m where m.household_id = v.household_id and m.user_id = auth.uid()) then
    raise exception 'Fahrzeug nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_id is null then
    insert into public.vehicle_costs (household_id, vehicle_id, kind, amount, spent_on, odometer, kwh, liters, charge_place,
                                      business, note, receipt_path, paid_by)
    values (v.household_id, v.id, p_kind, round(p_amount, 2), v_date, p_odometer, p_kwh, p_liters, p_charge_place,
            coalesce(p_business, false), nullif(btrim(p_note), ''), p_receipt_path, p_paid_by)
    returning id into v_id;
  else
    update public.vehicle_costs
    set vehicle_id = v.id, kind = p_kind, amount = round(p_amount, 2), spent_on = v_date, odometer = p_odometer, kwh = p_kwh,
        liters = p_liters, charge_place = p_charge_place, business = coalesce(p_business, false), note = nullif(btrim(p_note), ''),
        receipt_path = coalesce(p_receipt_path, receipt_path), paid_by = p_paid_by
    where id = v_id and household_id = v.household_id;
    if not found then
      raise exception 'Eintrag nicht gefunden.' using errcode = 'P0002';
    end if;
  end if;

  select household_expense_id into v_exp from public.vehicle_costs where id = v_id;
  if v.share_to_kasse and p_amount > 0
     and exists (select 1 from public.households h where h.id = v.household_id and 'savings' = any (h.enabled_modules)) then
    v_exp := public.save_household_expense(v.household_id, left(coalesce(nullif(btrim(p_kasse_title), ''), v.name), 80), round(p_amount, 2),
                                           'mobility', v_date, p_paid_by, 'equal', '[]'::jsonb, null, null, v_exp);
    update public.household_expenses set vehicle_cost_id = v_id where id = v_exp;
    update public.vehicle_costs set household_expense_id = v_exp where id = v_id;
  elsif v_exp is not null then
    update public.vehicle_costs set household_expense_id = null where id = v_id;
    delete from public.household_expenses where id = v_exp;
  end if;
  return v_id;
end $$;

-- Gelöschte Auto-Kosten verschwinden auch aus der Kasse
create function public.vehicle_cost_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.household_expense_id is not null then
    delete from public.household_expenses where id = old.household_expense_id;
  end if;
  return old;
end $$;
create trigger vehicle_costs_deleted after delete on public.vehicle_costs for each row execute function public.vehicle_cost_deleted();

-- RLS: nur Erwachsene des Haushalts (Kinder haben kein Login)
alter table public.vehicles enable row level security;
alter table public.vehicle_costs enable row level security;
alter table public.vehicle_trips enable row level security;
create policy vehicles_all on public.vehicles for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy vehicle_costs_all on public.vehicle_costs for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy vehicle_trips_all on public.vehicle_trips for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

revoke all on public.vehicles, public.vehicle_costs, public.vehicle_trips from anon, authenticated;
grant select, insert, update, delete on public.vehicles, public.vehicle_trips to authenticated;
grant select, delete on public.vehicle_costs to authenticated; -- anlegen/ändern über save_vehicle_cost

revoke execute on function public.car_check(), public.vehicle_cost_deleted() from public, anon, authenticated;
revoke execute on function public.save_vehicle_cost(uuid, text, numeric, date, int, numeric, numeric, text, boolean, text, text, uuid, text, uuid)
  from public, anon;
grant execute on function public.save_vehicle_cost(uuid, text, numeric, date, int, numeric, numeric, text, boolean, text, text, uuid, text, uuid)
  to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.vehicles, public.vehicle_costs, public.vehicle_trips;
  end if;
end $$;

-- M2: Belege fürs Auto sind gratis, wie die Belege der Kasse (<haushalt>/auto/)
do $$ begin
  if to_regclass('storage.buckets') is not null then
    execute 'drop policy if exists attachments_write on storage.objects';
    execute $p$
      create policy attachments_write on storage.objects for insert to authenticated
      with check (bucket_id = 'attachments'
        and public.is_member(((storage.foldername(name))[1])::uuid)
        and (public.has_plus(((storage.foldername(name))[1])::uuid) or (storage.foldername(name))[2] in ('kasse', 'auto')))
    $p$;
  end if;
end $$;
