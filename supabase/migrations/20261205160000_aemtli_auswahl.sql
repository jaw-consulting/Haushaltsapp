-- Auftrag 10: neue Kategorien (Aufräumen, Heizen, Garten), Anteil-Statistik für beliebige Zeiträume,
-- Zielanteil ändern nur per Vorschlag, den alle anderen Erwachsenen bestätigen.

-- 1) Kategorien
alter table public.tasks drop constraint if exists tasks_category_check;
alter table public.tasks add constraint tasks_category_check
  check (category in ('cleaning', 'tidying', 'laundry', 'kitchen', 'waste', 'shopping', 'heating', 'garden',
                      'plants', 'pets', 'planning', 'other'));

-- 2) Anteil-Statistik für einen Zeitraum [p_from, p_to] (Woche, Monat). Gleiche Logik wie weekly_review_for:
--    Zielanteil = Gewicht × anwesende Tage, Ist-Anteil = Punkte nach Aufwand.
create function public.share_review_for(p_household_id uuid, p_from date, p_to date)
returns table (member_id uuid, display_name text, points bigint, done bigint,
               expected_share numeric, actual_share numeric)
language sql stable security definer set search_path = '' as $$
  with w as (
    select p_from as d0, p_to + 1 as d1,
           (p_from::timestamp at time zone 'Europe/Zurich') as t0,
           ((p_to + 1)::timestamp at time zone 'Europe/Zurich') as t1
  ),
  base as (
    select m.id, m.display_name, m.share_weight,
      (select count(*) from w, generate_series(w.d0, w.d1 - 1, interval '1 day') g(day)
        where not public.is_absent(m.id, g.day::date)) as present_days,
      (select coalesce(sum(c.points), 0) from public.completions c, w
        where c.member_id = m.id and c.completed_at >= w.t0 and c.completed_at < w.t1) as points,
      (select count(*) from public.completions c, w
        where c.member_id = m.id and c.completed_at >= w.t0 and c.completed_at < w.t1) as done
    from public.members m
    where m.household_id = p_household_id
  ),
  tot as (
    select nullif(sum(share_weight * present_days), 0) as wsum,
           nullif(sum(points) filter (where share_weight > 0), 0) as psum
    from base
  )
  select b.id, b.display_name, b.points, b.done,
         case when b.share_weight > 0 then round(b.share_weight * b.present_days / tot.wsum, 3) end,
         case when b.share_weight > 0 then round(b.points / tot.psum, 3) end
  from base b, tot
  order by b.display_name
$$;
revoke execute on function public.share_review_for(uuid, date, date) from public, anon, authenticated;

create function public.share_review(p_household_id uuid, p_from date, p_to date)
returns table (member_id uuid, display_name text, points bigint, done bigint,
               expected_share numeric, actual_share numeric)
language sql stable security definer set search_path = '' as $$
  select * from public.share_review_for(p_household_id, p_from, p_to)
  where public.is_member(p_household_id) and p_to >= p_from and p_to - p_from <= 366
$$;

-- 3) Zielanteil: nur noch per Vorschlag. Direktes Ändern von share_weight ist nicht mehr erlaubt.
revoke update (share_weight) on public.members from authenticated;

create table public.share_proposals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  proposed_by uuid references public.members (id) on delete set null,
  weights jsonb not null,               -- {"<member_id>": 1..10} für alle Erwachsenen mit Login
  approved_by uuid[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'applied', 'rejected', 'replaced')),
  rejected_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index share_proposals_household on public.share_proposals (household_id, created_at desc);
create unique index share_proposals_one_open on public.share_proposals (household_id) where status = 'open';
alter table public.share_proposals enable row level security;
create policy share_proposals_select on public.share_proposals for select to authenticated
  using (public.is_member(household_id));
grant select on public.share_proposals to authenticated;

-- Erwachsene = Mitglieder mit Login (Personen ohne Login haben Gewicht 0)
create function public.adult_member_ids(p_household_id uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(id order by id), '{}') from public.members
  where household_id = p_household_id and user_id is not null
$$;
revoke execute on function public.adult_member_ids(uuid) from public, anon, authenticated;

create function public.apply_share_proposal(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.share_proposals;
begin
  select * into v from public.share_proposals where id = p_id for update;
  update public.members m set share_weight = (v.weights ->> m.id::text)::int
    where m.household_id = v.household_id and m.user_id is not null and v.weights ? m.id::text;
  update public.share_proposals set status = 'applied', decided_at = now() where id = p_id;
end $$;
revoke execute on function public.apply_share_proposal(uuid) from public, anon, authenticated;

-- Vorschlag machen. Gilt sofort, wenn es keine anderen Erwachsenen gibt.
create function public.propose_shares(p_household_id uuid, p_weights jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_adults uuid[] := public.adult_member_ids(p_household_id);
  v_id uuid;
  v_key text;
begin
  select id into v_me from public.members where household_id = p_household_id and user_id = auth.uid();
  if v_me is null or not (v_me = any (v_adults)) then
    raise exception 'Nur Erwachsene im Haushalt können den Zielanteil ändern' using errcode = '42501';
  end if;
  if jsonb_typeof(p_weights) <> 'object' then raise exception 'Ungültige Anteile' using errcode = '22023'; end if;
  for v_key in select jsonb_object_keys(p_weights) loop
    if not (v_key::uuid = any (v_adults)) then raise exception 'Ungültige Person im Vorschlag' using errcode = '22023'; end if;
    if jsonb_typeof(p_weights -> v_key) <> 'number' or (p_weights ->> v_key)::numeric not between 1 and 10
       or (p_weights ->> v_key)::numeric <> floor((p_weights ->> v_key)::numeric) then
      raise exception 'Anteile müssen ganze Zahlen von 1 bis 10 sein' using errcode = '22023';
    end if;
  end loop;
  if (select count(*) from jsonb_object_keys(p_weights)) <> coalesce(array_length(v_adults, 1), 0) then
    raise exception 'Der Vorschlag muss alle Erwachsenen enthalten' using errcode = '22023';
  end if;

  update public.share_proposals set status = 'replaced', decided_at = now()
    where household_id = p_household_id and status = 'open';
  insert into public.share_proposals (household_id, proposed_by, weights, approved_by)
    values (p_household_id, v_me, p_weights, array[v_me]) returning id into v_id;
  if coalesce(array_length(v_adults, 1), 0) <= 1 then perform public.apply_share_proposal(v_id); end if;
  return v_id;
end $$;

-- Zustimmen oder ablehnen. Sobald alle Erwachsenen zugestimmt haben, gilt der neue Zielanteil.
create function public.respond_share_proposal(p_id uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v public.share_proposals;
  v_me uuid;
  v_adults uuid[];
begin
  select * into v from public.share_proposals where id = p_id for update;
  if v.id is null or not public.is_member(v.household_id) then
    raise exception 'Vorschlag nicht gefunden' using errcode = 'P0002';
  end if;
  if v.status <> 'open' then return v.status; end if;
  v_adults := public.adult_member_ids(v.household_id);
  select id into v_me from public.members where household_id = v.household_id and user_id = auth.uid();
  if not (v_me = any (v_adults)) then
    raise exception 'Nur Erwachsene im Haushalt können zustimmen' using errcode = '42501';
  end if;
  if not p_accept then
    update public.share_proposals set status = 'rejected', rejected_by = v_me, decided_at = now() where id = p_id;
    return 'rejected';
  end if;
  update public.share_proposals set approved_by = array(select distinct unnest(approved_by || v_me))
    where id = p_id returning * into v;
  if v_adults <@ v.approved_by then
    perform public.apply_share_proposal(p_id);
    return 'applied';
  end if;
  return 'open';
end $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.share_proposals;
  end if;
end $$;
