-- Auftrag 13 (spec 12, E-A bis E-D): Raum-Ansicht, Team-Ziel, Woche verteilen, Schnell-Runde.

-- E-A: Raum pro Ämtli (leer = App leitet den Raum aus Bereich und Titel ab)
alter table public.tasks add column room text check (room is null or room in
  ('kitchen', 'bath', 'living', 'bedroom', 'kids', 'hall', 'laundry', 'outside', 'heating', 'office', 'whole'));

-- E-B: gemeinsames Wochenziel des Haushalts mit selbst gewählter Belohnung (kein Wettkampf)
create table public.team_goals (
  household_id uuid primary key references public.households (id) on delete cascade,
  weekly_points int not null check (weekly_points between 1 and 1000),
  reward text check (char_length(reward) <= 80),
  updated_at timestamptz not null default now()
);
alter table public.team_goals enable row level security;
create policy team_goals_all on public.team_goals for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
revoke all on public.team_goals from anon, authenticated;
grant select, insert, update, delete on public.team_goals to authenticated;

-- E-C: offene Ämtli lassen sich für dieses Mal übernehmen
create or replace function public.tasks_apply_assignment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_bad int;
begin
  -- Zuweisung neu bestimmen, wenn sie neu ist oder geändert wurde. Vertretungen (stand_in_for) bleiben sonst unberührt.
  if tg_op = 'INSERT' or new.assignment <> old.assignment or new.area_id is distinct from old.area_id
     or new.rotation_ids <> old.rotation_ids
     or (new.assignee_id is distinct from old.assignee_id and new.stand_in_for is not distinct from old.stand_in_for) then
    if new.assignment = 'area' then
      select a.member_id into new.assignee_id
      from public.areas a where a.id = new.area_id and a.household_id = new.household_id;
      if not found then
        raise exception 'Ressort gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
      end if;
      new.stand_in_for := null;
    elsif new.assignment = 'rotate' then
      if new.assignee_id is null or not (new.assignee_id = any (new.rotation_ids)) then
        new.assignee_id := new.rotation_ids[1];
      end if;
      new.stand_in_for := null;
    elsif new.assignment = 'open' then
      -- E-C: ein offenes Ämtli kann für dieses Mal übernommen werden (assignee gesetzt, Zuteilung bleibt "open")
      if tg_op = 'INSERT' or new.assignment <> old.assignment then
        new.assignee_id := null;
      end if;
      new.stand_in_for := null;
    elsif new.assignment = 'person' then
      new.stand_in_for := null;
    end if;
  end if;

  select count(*) into v_bad
  from unnest(array_append(new.rotation_ids, new.assignee_id)) as x(id)
  where x.id is not null
    and not exists (select 1 from public.members m where m.id = x.id and m.household_id = new.household_id);
  if v_bad > 0 then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;
  if new.created_by is null and tg_op = 'INSERT' then
    select m.id into new.created_by from public.members m
    where m.household_id = new.household_id and m.user_id = auth.uid();
  end if;
  return new;
end $$;


create or replace function public.complete_task(p_task_id uuid, p_member_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_me uuid;
  v_doer uuid;
  v_next date;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_turn uuid;
  v_natural uuid;
  v_pos int;
  v_res record;
  v_id uuid;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_task.done_at is not null then
    raise exception 'Aufgabe ist schon erledigt.' using errcode = 'P0001';
  end if;
  v_me := public.my_member_id(v_task.household_id);
  v_doer := coalesce(p_member_id, v_me);
  if not exists (select 1 from public.members m where m.id = v_doer and m.household_id = v_task.household_id) then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;

  insert into public.completions (household_id, task_id, member_id, recorded_by, points, prev_due_on, prev_assignee_id, prev_stand_in_for)
  values (v_task.household_id, v_task.id, v_doer, v_me, public.effort_points(v_task.effort),
          v_task.due_on, v_task.assignee_id, v_task.stand_in_for)
  returning id into v_id;

  if v_task.repeat_unit = 'none' then
    update public.tasks set done_at = now(), swap_offered_by = null where id = v_task.id;
    return v_id;
  end if;

  -- nächste Fälligkeit ab der bisherigen; liegt sie in der Vergangenheit, bis heute oder später vorrücken
  v_next := public.next_due(v_task.due_on, v_task.repeat_unit, v_task.repeat_every);
  while v_next < v_today loop
    v_next := public.next_due(v_next, v_task.repeat_unit, v_task.repeat_every);
  end loop;
  -- H1: saisonale Ämtli (z. B. Rasen mähen April bis Oktober) springen in den nächsten Saisonmonat
  v_next := public.season_due(v_next, v_task.season_months);

  -- wessen Turn war es eigentlich? (bei Tausch oder Vertretung die vertretene Person)
  v_turn := coalesce(v_task.stand_in_for, v_task.assignee_id);
  v_natural := v_turn;
  if v_task.assignment = 'rotate' then
    v_pos := coalesce(array_position(v_task.rotation_ids, v_turn), 0);
    v_natural := v_task.rotation_ids[(v_pos % cardinality(v_task.rotation_ids)) + 1];
  elsif v_task.assignment = 'area' then
    select a.member_id into v_natural from public.areas a where a.id = v_task.area_id;
  end if;
  -- E-C: offene Ämtli sind nach dem Erledigen wieder für alle offen
  if v_task.assignment = 'open' then
    v_natural := null;
  end if;
  select * into v_res from public.resolve_assignee(v_task.household_id, v_natural, v_next);

  update public.tasks
  set due_on = v_next, assignee_id = v_res.assignee_id, stand_in_for = v_res.stand_in_for,
      swap_offered_by = null, overdue_reminded_on = null
  where id = v_task.id;
  return v_id;
end $$;

-- E-C: Karte beim Wochenplanen: "Ich mach's" / "Du" (p_member_id) oder "Später" (p_later, eine Woche schieben).
-- Bei festen Zuständigkeiten gilt die Übergabe nur für dieses Mal (wie beim Tausch).
create function public.plan_task(p_task_id uuid, p_member_id uuid default null, p_later boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
  v_natural uuid;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.is_member(v_task.household_id) or public.my_member_id(v_task.household_id) is null then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_task.done_at is not null or v_task.archived_at is not null then
    raise exception 'Aufgabe ist schon erledigt.' using errcode = 'P0001';
  end if;
  if p_later then
    update public.tasks set due_on = greatest(coalesce(due_on, v_today), v_today) + 7, overdue_reminded_on = null where id = p_task_id;
    return;
  end if;
  if p_member_id is null or not exists (select 1 from public.members m where m.id = p_member_id and m.household_id = v_task.household_id) then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;
  if v_task.assignment = 'open' then
    update public.tasks set assignee_id = p_member_id, swap_offered_by = null where id = p_task_id;
  else
    v_natural := coalesce(v_task.stand_in_for, v_task.assignee_id);
    if v_task.stand_in_for is not null then
      -- zuerst lösen, damit der Trigger die neue Übergabe nicht als feste Änderung liest
      update public.tasks set stand_in_for = null where id = p_task_id;
    end if;
    update public.tasks
    set stand_in_for = case when v_natural = p_member_id then null else v_natural end,
        assignee_id = p_member_id,
        swap_offered_by = null
    where id = p_task_id;
  end if;
end $$;

revoke execute on function public.tasks_apply_assignment() from public, anon, authenticated;
revoke execute on function public.plan_task(uuid, uuid, boolean) from public, anon;
grant execute on function public.plan_task(uuid, uuid, boolean) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.team_goals;
  end if;
end $$;
