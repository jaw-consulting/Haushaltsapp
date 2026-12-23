-- E30b: Erwachsene ohne Handy (members.is_adult) zählen in der Haushaltskasse (zahlen, mittragen,
-- einzahlen, ausgleichen, Fixkosten, Auto-Kosten). Abstimmen über den Zielanteil bleibt bei Personen mit Konto.
-- Dazu: Kinder-Funktionen behandeln Erwachsene ohne Handy nicht mehr als Kind.
-- Plus drei Sicherheits-Aufräumpunkte (kein Leck, nur doppelte Sicherung).

-- ---------- Kasse: Erwachsene = mit Konto oder is_adult ----------

create or replace function public.cash_ref_check()
returns trigger language plpgsql security definer set search_path to '' as $function$
declare
  j jsonb := to_jsonb(new);
  k text;
  v uuid;
begin
  foreach k in array array['member_id', 'paid_by', 'from_member', 'to_member'] loop
    if j ->> k is not null then
      v := (j ->> k)::uuid;
      if not exists (select 1 from public.members m where m.id = v and m.household_id = new.household_id
                     and (m.user_id is not null or m.is_adult)) then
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
end $function$;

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
  else
    raise exception 'Unbekannte Aufteilung.' using errcode = 'P0001';
  end if;
  v_out[1] := v_out[1] + (p_amount - (select sum(x) from unnest(v_out) x));
  return query select v_ids[g], v_out[g] from generate_subscripts(v_ids, 1) g;
end $function$;

create or replace function public.save_household_expense(p_household_id uuid, p_title text, p_amount numeric, p_category text default 'other'::text, p_spent_on date default null::date, p_paid_by uuid default null::uuid, p_split_mode text default 'equal'::text, p_split jsonb default '[]'::jsonb, p_shop text default null::text, p_receipt_path text default null::text, p_id uuid default null::uuid, p_project_expense_id uuid default null::uuid, p_recurring_id uuid default null::uuid)
returns uuid language plpgsql security definer set search_path to '' as $function$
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
             where s.expense_id = v_id and (m.household_id <> p_household_id or (m.user_id is null and not m.is_adult))) then
    raise exception 'Aufteilen nur auf Erwachsene dieses Haushalts.' using errcode = 'P0001';
  end if;
  return v_id;
end $function$;

create or replace function public.recurring_split_check()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if jsonb_array_length(new.split) > 0 then
    if exists (select 1 from jsonb_array_elements(new.split) e
               where not exists (select 1 from public.members m where m.id = (e ->> 'member_id')::uuid
                                 and m.household_id = new.household_id and (m.user_id is not null or m.is_adult))) then
      raise exception 'Aufteilen nur auf Erwachsene dieses Haushalts.' using errcode = 'P0001';
    end if;
    perform 1 from public.compute_shares(new.household_id, new.amount, new.split_mode, new.split);
  end if;
  return new;
end $function$;

create or replace function public.cash_balances(p_household_id uuid, p_from date default null::date, p_to date default null::date)
returns table(member_id uuid, deposited numeric, paid numeric, share numeric, settled_out numeric, settled_in numeric, net numeric)
language sql stable set search_path to '' as $function$
  with m as (
    select id from public.members where household_id = p_household_id and (user_id is not null or is_adult)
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
$function$;

create or replace function public.car_check()
returns trigger language plpgsql security definer set search_path to '' as $function$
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
    select 1 from public.members m where m.id = (j ->> 'paid_by')::uuid and m.household_id = new.household_id
    and (m.user_id is not null or m.is_adult)) then
    raise exception 'Nur Erwachsene dieses Haushalts.' using errcode = 'P0001';
  end if;
  return new;
end $function$;

-- ---------- Kinder = ohne Konto und nicht als erwachsen markiert ----------

create or replace function public.kid_claim(p_task_id uuid, p_member_id uuid)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
  v_task public.tasks%rowtype;
  v_id uuid;
begin
  select * into v_task from public.tasks where id = p_task_id;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.household_id = v_task.household_id
                 and m.user_id is null and not m.is_adult) then
    raise exception 'Nur für Kinder ohne eigenes Konto.' using errcode = 'P0001';
  end if;
  if v_task.done_at is not null then
    raise exception 'Aufgabe ist schon erledigt.' using errcode = 'P0001';
  end if;
  select id into v_id from public.kid_claims where task_id = p_task_id and confirmed_at is null and rejected_at is null;
  if v_id is not null then
    return v_id; -- schon gemeldet
  end if;
  insert into public.kid_claims (household_id, task_id, member_id, stars)
  values (v_task.household_id, v_task.id, p_member_id, public.effort_points(v_task.effort))
  returning id into v_id;
  return v_id;
end $function$;

create or replace function public.kid_reward_check()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if new.member_id is not null and not exists (
    select 1 from public.members m where m.id = new.member_id and m.household_id = new.household_id
    and m.user_id is null and not m.is_adult) then
    raise exception 'Belohnungen nur für Kinder des eigenen Haushalts.' using errcode = 'P0001';
  end if;
  return new;
end $function$;

create or replace function public.kid_stars(p_household_id uuid)
returns table(member_id uuid, earned bigint, spent bigint, pending bigint)
language sql stable set search_path to '' as $function$
  select m.id,
    (coalesce((select sum(c.stars) from public.kid_claims c where c.member_id = m.id and c.confirmed_at is not null), 0)
      + (select count(*) from public.thanks th where th.to_member_id = m.id and th.kind = 'star'))::bigint,
    coalesce((select sum(r.stars) from public.reward_redemptions r where r.member_id = m.id), 0)::bigint,
    coalesce((select sum(c.stars) from public.kid_claims c where c.member_id = m.id and c.confirmed_at is null and c.rejected_at is null), 0)::bigint
  from public.members m
  where m.household_id = p_household_id and m.user_id is null and not m.is_adult
$function$;

create or replace function public.redeem_reward(p_reward_id uuid, p_member_id uuid)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
  v_r public.kid_rewards%rowtype;
  v_balance bigint;
  v_id uuid;
begin
  select * into v_r from public.kid_rewards where id = p_reward_id and archived_at is null;
  if not found or not public.is_member(v_r.household_id) then
    raise exception 'Belohnung nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_r.member_id is not null and v_r.member_id <> p_member_id then
    raise exception 'Diese Belohnung ist für ein anderes Kind.' using errcode = 'P0001';
  end if;
  perform 1 from public.members m where m.id = p_member_id and m.household_id = v_r.household_id
    and m.user_id is null and not m.is_adult for update;
  if not found then
    raise exception 'Nur für Kinder ohne eigenes Konto.' using errcode = 'P0001';
  end if;
  select earned - spent into v_balance from public.kid_stars(v_r.household_id) where member_id = p_member_id;
  if coalesce(v_balance, 0) < v_r.stars then
    raise exception 'Noch nicht genug Sterne.' using errcode = 'P0001';
  end if;
  insert into public.reward_redemptions (household_id, reward_id, member_id, title, stars, redeemed_by)
  values (v_r.household_id, v_r.id, p_member_id, v_r.title, v_r.stars, public.my_member_id(v_r.household_id))
  returning id into v_id;
  return v_id;
end $function$;

create or replace function public.solve_reward_riddle(p_reward_id uuid, p_member_id uuid)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_r public.kid_rewards%rowtype;
  v_balance bigint;
begin
  select * into v_r from public.kid_rewards where id = p_reward_id and archived_at is null;
  if not found or not public.is_member(v_r.household_id) then
    raise exception 'Belohnung nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_r.member_id is not null and v_r.member_id <> p_member_id then
    raise exception 'Diese Belohnung ist für ein anderes Kind.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.household_id = v_r.household_id
                 and m.user_id is null and not m.is_adult) then
    raise exception 'Nur für Kinder ohne eigenes Konto.' using errcode = 'P0001';
  end if;
  select earned - spent into v_balance from public.kid_stars(v_r.household_id) where member_id = p_member_id;
  if coalesce(v_balance, 0) < v_r.stars then
    raise exception 'Noch nicht genug Sterne.' using errcode = 'P0001';
  end if;
  insert into public.reward_riddles (reward_id, member_id, household_id)
  values (v_r.id, p_member_id, v_r.household_id)
  on conflict do nothing;
end $function$;

create or replace function public.set_kid_age(p_member_id uuid, p_band text)
returns void language plpgsql security definer set search_path to '' as $function$
declare
  v_m public.members%rowtype;
begin
  select * into v_m from public.members where id = p_member_id;
  if not found or not public.is_member(v_m.household_id) then
    raise exception 'Person nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_m.user_id is not null or v_m.is_adult then
    raise exception 'Nur für Kinder ohne eigenes Konto.' using errcode = 'P0001';
  end if;
  update public.members set age_band = p_band where id = p_member_id;
end $function$;

create or replace function public.gift_star(p_kid_id uuid, p_reason text)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
  v_kid public.members%rowtype;
  v_me uuid;
  v_id uuid;
begin
  select * into v_kid from public.members where id = p_kid_id;
  if not found or not public.is_member(v_kid.household_id) or v_kid.user_id is not null or v_kid.is_adult then
    raise exception 'Kind nicht gefunden.' using errcode = 'P0002';
  end if;
  v_me := public.my_member_id(v_kid.household_id);
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Wofür gibt es den Stern?' using errcode = 'P0001';
  end if;
  if (select count(*) from public.thanks where to_member_id = v_kid.id and kind = 'star'
        and (created_at at time zone 'Europe/Zurich')::date = (now() at time zone 'Europe/Zurich')::date) >= 3 then
    raise exception 'Heute schon 3 Sterne geschenkt. Morgen gibt es wieder welche.' using errcode = 'P0001';
  end if;
  insert into public.thanks (household_id, member_id, to_member_id, kind, title, sent_at)
  values (v_kid.household_id, v_me, v_kid.id, 'star', left(btrim(p_reason), 80), now())
  returning id into v_id;
  return v_id;
end $function$;

create or replace function public.kid_heart(p_kid_id uuid, p_to_member_id uuid)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
  v_kid public.members%rowtype;
  v_n int;
  v_id uuid;
begin
  select * into v_kid from public.members where id = p_kid_id;
  if not found or not public.is_member(v_kid.household_id) or v_kid.user_id is not null or v_kid.is_adult then
    raise exception 'Kind nicht gefunden.' using errcode = 'P0002';
  end if;
  if p_to_member_id = v_kid.id
     or not exists (select 1 from public.members where id = p_to_member_id and household_id = v_kid.household_id) then
    raise exception 'Person nicht gefunden.' using errcode = 'P0002';
  end if;
  select count(*) into v_n from public.thanks where member_id = v_kid.id and kind = 'heart'
    and (created_at at time zone 'Europe/Zurich')::date = (now() at time zone 'Europe/Zurich')::date;
  if v_n >= 10 then
    raise exception 'Heute schon ganz viele Herzen verschickt.' using errcode = 'P0001';
  end if;
  insert into public.thanks (household_id, member_id, to_member_id, kind, title, recipient_xp)
  values (v_kid.household_id, v_kid.id, p_to_member_id, 'heart', 'Herz',
          case when v_n < 3 and exists (select 1 from public.members where id = p_to_member_id and user_id is not null) then 5 else 0 end)
  returning id into v_id;
  return v_id;
end $function$;

-- ---------- Sicherheit aufräumen (Prüfung 23.12., kein Leck) ----------

revoke execute on function public.propose_shares(uuid, jsonb) from anon, public;
revoke execute on function public.respond_share_proposal(uuid, boolean) from anon, public;
revoke execute on function public.share_review(uuid, date, date) from anon, public;
grant execute on function public.propose_shares(uuid, jsonb) to authenticated;
grant execute on function public.respond_share_proposal(uuid, boolean) to authenticated;
grant execute on function public.share_review(uuid, date, date) to authenticated;

revoke all on table public.share_proposals from anon;

create or replace function public.areas_member_check()
returns trigger language plpgsql set search_path to '' as $function$
begin
  if new.member_id is not null and not exists (
    select 1 from public.members m where m.id = new.member_id and m.household_id = new.household_id) then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;
  return new;
end $function$;
drop trigger if exists areas_member_check on public.areas;
create trigger areas_member_check before insert or update of member_id, household_id on public.areas
  for each row execute function public.areas_member_check();
