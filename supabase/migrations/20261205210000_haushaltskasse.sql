-- Auftrag 14: Haushaltskasse (spec 14, K1 bis K9). Modul "savings" heisst in der App neu "Finanzen".
-- Gratis: Kasse, Ausgaben mit Beleg-Foto, Bilanz, Monatsabschluss. Plus: wiederkehrende Ausgaben (K3),
-- Belegscan und PDF-Export (beides in der App).
-- Wortwahl: nie "Schuld"; Saldo > 0 = "bekommt", Saldo < 0 = "gleicht aus".

-- K1: Monatliche Einzahlung pro erwachsener Person (fester Betrag; "nach Anteil" rechnet die App in Beträge um)
create table public.cash_plans (
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  amount numeric(10, 2) not null check (amount >= 0 and amount <= 100000),
  updated_at timestamptz not null default now(),
  primary key (household_id, member_id)
);

create table public.cash_deposits (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  amount numeric(10, 2) not null check (amount > 0 and amount <= 100000),
  month date not null check (extract(day from month) = 1),
  deposited_on date not null default (now() at time zone 'Europe/Zurich')::date,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index cash_deposits_household_idx on public.cash_deposits (household_id, month);

-- K3 (Plus): wiederkehrende Ausgaben
create table public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  category text not null default 'other',
  amount numeric(10, 2) not null check (amount > 0 and amount <= 100000),
  paid_by uuid references public.members (id) on delete set null, -- null = aus der Kasse
  split_mode text not null default 'equal' check (split_mode in ('equal', 'percent', 'amount')),
  split jsonb not null default '[]'::jsonb check (jsonb_typeof(split) = 'array'),
  every_months int not null default 1 check (every_months in (1, 2, 3, 6, 12)),
  next_on date not null,
  ask_amount boolean not null default false, -- true: fragt jedes Mal nach dem Betrag (z. B. Strom)
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index recurring_expenses_household_idx on public.recurring_expenses (household_id, next_on) where active;

-- K2: Ausgaben
create table public.household_expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  category text not null default 'other' check (category in
    ('groceries', 'household', 'rent', 'energy', 'insurance', 'mobility', 'kids', 'leisure', 'health', 'renovation', 'other')),
  amount numeric(10, 2) not null check (amount > 0 and amount <= 100000),
  spent_on date not null default (now() at time zone 'Europe/Zurich')::date,
  paid_by uuid references public.members (id) on delete set null, -- null = aus der Kasse
  split_mode text not null default 'equal' check (split_mode in ('equal', 'percent', 'amount')),
  shop text check (char_length(shop) <= 80),
  receipt_path text check (receipt_path is null or receipt_path like household_id::text || '/kasse/%'),
  recurring_id uuid references public.recurring_expenses (id) on delete set null,
  project_expense_id uuid unique references public.expenses (id) on delete set null, -- K6: aus dem Bauplaner
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now()
);
create index household_expenses_household_idx on public.household_expenses (household_id, spent_on desc);
alter table public.recurring_expenses add constraint recurring_category check (category in
  ('groceries', 'household', 'rent', 'energy', 'insurance', 'mobility', 'kids', 'leisure', 'health', 'renovation', 'other'));

create table public.expense_shares (
  expense_id uuid not null references public.household_expenses (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  amount numeric(10, 2) not null check (amount >= 0),
  primary key (expense_id, member_id)
);
create index expense_shares_member_idx on public.expense_shares (household_id, member_id);

-- K5: Ausgleich ausserhalb der App bezahlt (TWINT, Überweisung), hier als erledigt markiert
create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  from_member uuid not null references public.members (id) on delete cascade,
  to_member uuid not null references public.members (id) on delete cascade,
  amount numeric(10, 2) not null check (amount > 0),
  month date check (month is null or extract(day from month) = 1),
  settled_on date not null default (now() at time zone 'Europe/Zurich')::date,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint settlements_two_people check (from_member <> to_member)
);
create index settlements_household_idx on public.settlements (household_id, settled_on);

-- Nur Erwachsene (mit Login) haben mit Geld zu tun (K8: Kinder sehen die Kasse nicht)
create function public.cash_ref_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  j jsonb := to_jsonb(new);
  k text;
  v uuid;
begin
  foreach k in array array['member_id', 'paid_by', 'from_member', 'to_member'] loop
    if j ->> k is not null then
      v := (j ->> k)::uuid;
      if not exists (select 1 from public.members m where m.id = v and m.household_id = new.household_id and m.user_id is not null) then
        raise exception 'Nur Erwachsene dieses Haushalts.' using errcode = 'P0001';
      end if;
    end if;
  end loop;
  if j ->> 'project_expense_id' is not null and not exists (
    select 1 from public.expenses e where e.id = (j ->> 'project_expense_id')::uuid and e.household_id = new.household_id) then
    raise exception 'Verweis auf einen anderen Haushalt.' using errcode = 'P0001';
  end if;
  if j ->> 'recurring_id' is not null and not exists (
    select 1 from public.recurring_expenses r where r.id = (j ->> 'recurring_id')::uuid and r.household_id = new.household_id) then
    raise exception 'Verweis auf einen anderen Haushalt.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger cash_plans_ref before insert or update on public.cash_plans for each row execute function public.cash_ref_check();
create trigger cash_deposits_ref before insert or update on public.cash_deposits for each row execute function public.cash_ref_check();
create trigger recurring_expenses_ref before insert or update on public.recurring_expenses for each row execute function public.cash_ref_check();
create trigger household_expenses_ref before insert or update on public.household_expenses for each row execute function public.cash_ref_check();
create trigger settlements_ref before insert or update on public.settlements for each row execute function public.cash_ref_check();

create trigger cash_deposits_created_by before insert on public.cash_deposits for each row execute function public.set_created_by();
create trigger household_expenses_created_by before insert on public.household_expenses for each row execute function public.set_created_by();
create trigger settlements_created_by before insert on public.settlements for each row execute function public.set_created_by();
create trigger recurring_expenses_plus before insert on public.recurring_expenses for each row execute function public.plus_required();

-- Anteile einer Ausgabe berechnen. p_split: [{"member_id": "...", "value": 60}] (percent) oder Beträge (amount);
-- bei "equal" nur die Liste der Personen (value egal). Rundungsrappen gehen an die erste Person.
create function public.compute_shares(p_household_id uuid, p_amount numeric, p_mode text, p_split jsonb)
returns table (member_id uuid, amount numeric)
language plpgsql stable security definer set search_path = '' as $$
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
    from public.members m where m.household_id = p_household_id and m.user_id is not null;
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
  else
    raise exception 'Unbekannte Aufteilung.' using errcode = 'P0001';
  end if;
  v_out[1] := v_out[1] + (p_amount - (select sum(x) from unnest(v_out) x));
  return query select v_ids[g], v_out[g] from generate_subscripts(v_ids, 1) g;
end $$;

-- K2: Ausgabe speichern (neu oder ändern) samt Anteilen, in einem Schritt
create function public.save_household_expense(
  p_household_id uuid, p_title text, p_amount numeric, p_category text default 'other',
  p_spent_on date default null, p_paid_by uuid default null, p_split_mode text default 'equal',
  p_split jsonb default '[]'::jsonb, p_shop text default null, p_receipt_path text default null,
  p_id uuid default null, p_project_expense_id uuid default null, p_recurring_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
begin
  if not public.is_member(p_household_id)
     or not exists (select 1 from public.members m where m.household_id = p_household_id and m.user_id = auth.uid()) then
    raise exception 'Haushalt nicht gefunden.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.households h where h.id = p_household_id and 'savings' = any (h.enabled_modules)) then
    raise exception 'Das Modul Finanzen ist in diesem Haushalt nicht aktiv.' using errcode = 'P0001';
  end if;
  if v_id is null then
    insert into public.household_expenses (household_id, title, amount, category, spent_on, paid_by, split_mode, shop,
                                           receipt_path, project_expense_id, recurring_id)
    values (p_household_id, btrim(p_title), p_amount, p_category,
            coalesce(p_spent_on, (now() at time zone 'Europe/Zurich')::date), p_paid_by, p_split_mode, nullif(btrim(p_shop), ''),
            p_receipt_path, p_project_expense_id, p_recurring_id)
    returning id into v_id;
  else
    update public.household_expenses
    set title = btrim(p_title), amount = p_amount, category = p_category,
        spent_on = coalesce(p_spent_on, spent_on), paid_by = p_paid_by, split_mode = p_split_mode,
        shop = nullif(btrim(p_shop), ''), receipt_path = coalesce(p_receipt_path, receipt_path)
    where id = v_id and household_id = p_household_id;
    if not found then
      raise exception 'Ausgabe nicht gefunden.' using errcode = 'P0002';
    end if;
    delete from public.expense_shares where expense_id = v_id;
  end if;
  insert into public.expense_shares (expense_id, household_id, member_id, amount)
  select v_id, p_household_id, s.member_id, s.amount from public.compute_shares(p_household_id, p_amount, p_split_mode, p_split) s;
  if exists (select 1 from public.expense_shares s join public.members m on m.id = s.member_id
             where s.expense_id = v_id and (m.household_id <> p_household_id or m.user_id is null)) then
    raise exception 'Aufteilen nur auf Erwachsene dieses Haushalts.' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

-- K3: fällige wiederkehrende Ausgaben buchen (die App ruft das beim Öffnen auf). Solche mit "Betrag fragen"
-- werden nicht gebucht, sondern zurückgegeben, damit die App nach dem Betrag fragt.
create function public.run_recurring(p_household_id uuid)
returns table (recurring_id uuid, title text, due_on date, booked boolean)
language plpgsql security definer set search_path = '' as $$
declare
  r public.recurring_expenses%rowtype;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Haushalt nicht gefunden.' using errcode = 'P0002';
  end if;
  if not public.has_plus(p_household_id) then
    return;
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

-- Wiederkehrende Ausgabe mit erfragtem Betrag buchen und weiterschieben
create function public.book_recurring(p_recurring_id uuid, p_amount numeric)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.recurring_expenses%rowtype;
  v_id uuid;
begin
  select * into r from public.recurring_expenses where id = p_recurring_id for update;
  if not found or not public.is_member(r.household_id) then
    raise exception 'Nicht gefunden.' using errcode = 'P0002';
  end if;
  v_id := public.save_household_expense(r.household_id, r.title, p_amount, r.category, r.next_on, r.paid_by,
                                        r.split_mode, r.split, null, null, null, null, r.id);
  update public.recurring_expenses set next_on = (next_on + make_interval(months => every_months))::date where id = r.id;
  return v_id;
end $$;

-- K4/K5: Zahlen pro Person für einen Zeitraum (null = seit Beginn). net = eingezahlt + privat bezahlt − Anteil
-- + Ausgleich bezahlt − Ausgleich erhalten. Summe aller net = Kassenstand im Zeitraum.
create function public.cash_balances(p_household_id uuid, p_from date default null, p_to date default null)
returns table (member_id uuid, deposited numeric, paid numeric, share numeric, settled_out numeric, settled_in numeric, net numeric)
language sql stable security invoker set search_path = '' as $$
  with m as (
    select id from public.members where household_id = p_household_id and user_id is not null
  ), d as (
    select member_id, sum(amount) s from public.cash_deposits
    where household_id = p_household_id and (p_from is null or month >= p_from) and (p_to is null or month <= p_to)
    group by member_id
  ), e as (
    select paid_by, sum(amount) s from public.household_expenses
    where household_id = p_household_id and paid_by is not null and (p_from is null or spent_on >= p_from) and (p_to is null or spent_on <= p_to)
    group by paid_by
  ), sh as (
    select s.member_id, sum(s.amount) s from public.expense_shares s join public.household_expenses x on x.id = s.expense_id
    where s.household_id = p_household_id and (p_from is null or x.spent_on >= p_from) and (p_to is null or x.spent_on <= p_to)
    group by s.member_id
  ), so as (
    select from_member, sum(amount) s from public.settlements
    where household_id = p_household_id and (p_from is null or coalesce(month, settled_on) >= p_from) and (p_to is null or coalesce(month, settled_on) <= p_to)
    group by from_member
  ), si as (
    select to_member, sum(amount) s from public.settlements
    where household_id = p_household_id and (p_from is null or coalesce(month, settled_on) >= p_from) and (p_to is null or coalesce(month, settled_on) <= p_to)
    group by to_member
  )
  select m.id, coalesce(d.s, 0), coalesce(e.s, 0), coalesce(sh.s, 0), coalesce(so.s, 0), coalesce(si.s, 0),
         coalesce(d.s, 0) + coalesce(e.s, 0) - coalesce(sh.s, 0) + coalesce(so.s, 0) - coalesce(si.s, 0)
  from m
  left join d on d.member_id = m.id left join e on e.paid_by = m.id left join sh on sh.member_id = m.id
  left join so on so.from_member = m.id left join si on si.to_member = m.id
$$;

-- RLS: nur Erwachsene des Haushalts (Personen ohne Login haben ohnehin keinen Zugang)
alter table public.cash_plans enable row level security;
alter table public.cash_deposits enable row level security;
alter table public.recurring_expenses enable row level security;
alter table public.household_expenses enable row level security;
alter table public.expense_shares enable row level security;
alter table public.settlements enable row level security;
create policy cash_plans_all on public.cash_plans for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy cash_deposits_all on public.cash_deposits for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy recurring_expenses_all on public.recurring_expenses for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy household_expenses_rw on public.household_expenses for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy expense_shares_read on public.expense_shares for select to authenticated using (public.is_member(household_id));
create policy settlements_all on public.settlements for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

revoke all on public.cash_plans, public.cash_deposits, public.recurring_expenses, public.household_expenses,
  public.expense_shares, public.settlements from anon, authenticated;
grant select, insert, update, delete on public.cash_plans, public.cash_deposits, public.recurring_expenses, public.settlements to authenticated;
grant select, delete on public.household_expenses to authenticated; -- anlegen/ändern über save_household_expense
grant select on public.expense_shares to authenticated;

revoke execute on function public.cash_ref_check() from public, anon, authenticated;
revoke execute on function public.compute_shares(uuid, numeric, text, jsonb) from public, anon, authenticated;
revoke execute on function public.save_household_expense(uuid, text, numeric, text, date, uuid, text, jsonb, text, text, uuid, uuid, uuid),
  public.run_recurring(uuid), public.book_recurring(uuid, numeric), public.cash_balances(uuid, date, date) from public, anon;
grant execute on function public.save_household_expense(uuid, text, numeric, text, date, uuid, text, jsonb, text, text, uuid, uuid, uuid),
  public.run_recurring(uuid), public.book_recurring(uuid, numeric), public.cash_balances(uuid, date, date) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.cash_plans, public.cash_deposits, public.recurring_expenses,
      public.household_expenses, public.expense_shares, public.settlements;
  end if;
end $$;

-- K9: Beleg-Fotos der Kasse sind gratis. Upload in <haushalt>/kasse/ ohne Plus, alles andere weiterhin mit Plus.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    execute 'drop policy if exists attachments_write on storage.objects';
    execute $p$
      create policy attachments_write on storage.objects for insert to authenticated
      with check (bucket_id = 'attachments'
        and public.is_member(((storage.foldername(name))[1])::uuid)
        and (public.has_plus(((storage.foldername(name))[1])::uuid) or (storage.foldername(name))[2] = 'kasse'))
    $p$;
  end if;
end $$;
