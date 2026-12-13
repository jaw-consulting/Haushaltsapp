-- Auftrag 2: Kern Ämtli & Hauswirtschaft (spec F2 bis F10)
-- tasks ist die gemeinsame Basis für alles, was erledigt wird (siehe technik.md). Module: chores jetzt,
-- renovation (Teilaufgaben) folgt in Auftrag 3. Im Alltag haben alle Mitglieder die gleichen Rechte (F10).

-- ---------------------------------------------------------------------------
-- Haushaltstyp (für Vorlagen F2) und Zielverhältnis (F5, Details in Klärung)
-- ---------------------------------------------------------------------------
alter table public.households
  add column household_type text check (household_type in ('single', 'couple', 'family', 'shared'));
grant update (household_type) on public.households to authenticated;

-- Zielverhältnis (A4): Gewicht pro Person, Standard 1 für Erwachsene mit Login, 0 für Personen ohne Login.
-- 50/50 unter zwei Erwachsenen = beide 1. Ändern dürfen Admins (members_update_admin).
alter table public.members add column share_weight int not null default 1 check (share_weight between 0 and 10);
update public.members set share_weight = 0 where user_id is null;
grant update (share_weight) on public.members to authenticated;

create function public.members_default_weight() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id is null then new.share_weight := 0; end if;
  return new;
end $$;
create trigger members_default_weight before insert on public.members
  for each row execute function public.members_default_weight();

-- Persönliche Einstellungen (A3): Zeit der Morgen-Push
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reminder_time time not null default '07:30',
  timezone text not null default 'Europe/Zurich',
  daily_push boolean not null default true,
  weekly_push boolean not null default true,
  last_daily_on date,  -- vom Versand gesetzt, damit pro Tag nur eine Morgen-Push kommt
  last_weekly_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Abwesenheit (A5): Ferien, krank. Ämtli gehen in dieser Zeit an andere und zählen nicht gegen die Person.
create table public.absences (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  reason text check (reason in ('vacation', 'sick', 'other')),
  created_at timestamptz not null default now(),
  constraint absences_order check (ends_on >= starts_on)
);
create index absences_member_idx on public.absences (member_id, starts_on, ends_on);

-- ---------------------------------------------------------------------------
-- Ressorts (F4): Zuständigkeitsbereich mit fester Person
-- ---------------------------------------------------------------------------
create table public.areas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  member_id uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index areas_household_idx on public.areas (household_id);

-- ---------------------------------------------------------------------------
-- Aufgaben / Ämtli (F3)
-- ---------------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  module text not null default 'chores' check (module in ('chores', 'renovation')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  category text not null default 'other'
    check (category in ('cleaning', 'laundry', 'kitchen', 'waste', 'shopping', 'plants', 'pets', 'planning', 'other')),
  -- Aufwand: s = klein, m = mittel, l = gross. Punkte für "Beitrag pro Person": siehe effort_points()
  effort text not null default 'm' check (effort in ('s', 'm', 'l')),
  -- person = feste Person, rotate = abwechselnd, area = über Ressort, open = noch niemand
  assignment text not null default 'open' check (assignment in ('person', 'rotate', 'area', 'open')),
  assignee_id uuid references public.members (id) on delete set null,
  area_id uuid references public.areas (id) on delete set null,
  rotation_ids uuid[] not null default '{}',
  -- Wiederholung: none oder alle N Tage/Wochen/Monate, gerechnet ab Fälligkeit
  repeat_unit text not null default 'none' check (repeat_unit in ('none', 'day', 'week', 'month')),
  repeat_every int not null default 1 check (repeat_every between 1 and 365),
  due_on date,
  -- Vertretung (A5): wessen Turn es eigentlich ist, wenn jemand anderes übernimmt (Tausch oder Abwesenheit)
  stand_in_for uuid references public.members (id) on delete set null,
  -- Tausch angeboten von (A5)
  swap_offered_by uuid references public.members (id) on delete set null,
  overdue_reminded_on date, -- A3: Wiedererinnerung nach 24 h nur einmal
  done_at timestamptz, -- nur bei einmaligen Aufgaben: erledigt
  archived_at timestamptz,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tasks_person_needs_assignee check (assignment <> 'person' or assignee_id is not null),
  constraint tasks_area_needs_area check (assignment <> 'area' or area_id is not null),
  constraint tasks_rotate_needs_people check (assignment <> 'rotate' or cardinality(rotation_ids) >= 1),
  constraint tasks_repeat_needs_due check (repeat_unit = 'none' or due_on is not null)
);
create index tasks_household_due_idx on public.tasks (household_id, due_on) where archived_at is null;
create index tasks_assignee_idx on public.tasks (assignee_id);

create function public.effort_points(p_effort text) returns int
language sql immutable set search_path = '' as $$
  select case p_effort when 's' then 1 when 'm' then 2 when 'l' then 3 else 0 end
$$;

create function public.next_due(p_due date, p_unit text, p_every int) returns date
language sql immutable set search_path = '' as $$
  select case p_unit
    when 'day' then p_due + p_every
    when 'week' then p_due + 7 * p_every
    when 'month' then (p_due + make_interval(months => p_every))::date
  end
$$;

-- Zuweisung konsistent halten: Ressort bestimmt Person, Rotation startet bei der ersten Person,
-- Personen müssen zum gleichen Haushalt gehören.
create function public.tasks_apply_assignment() returns trigger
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
      new.assignee_id := null;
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

create trigger tasks_apply_assignment before insert or update on public.tasks
  for each row execute function public.tasks_apply_assignment();
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();
create trigger areas_touch before update on public.areas
  for each row execute function public.touch_updated_at();

-- Wechselt die Person eines Ressorts, wechseln die Ämtli im Ressort mit (F4)
create function public.areas_propagate_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.member_id is distinct from old.member_id then
    update public.tasks set assignee_id = new.member_id
    where area_id = new.id and assignment = 'area';
  end if;
  return new;
end $$;
create trigger areas_propagate_member after update on public.areas
  for each row execute function public.areas_propagate_member();

-- Wird eine Person entfernt, fällt sie aus allen Rotationen und ihre festen Ämtli werden offen.
-- Läuft vor dem Löschen, weil die Fremdschlüssel sonst feste Zuweisungen ungültig machen würden.
create function public.members_cleanup_tasks() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tasks
  set rotation_ids = array_remove(rotation_ids, old.id),
      assignment = case when cardinality(array_remove(rotation_ids, old.id)) = 0 then 'open' else assignment end
  where household_id = old.household_id and old.id = any (rotation_ids);
  update public.tasks set assignment = 'open'
  where household_id = old.household_id and assignment = 'person'
    and (assignee_id = old.id and stand_in_for is null or stand_in_for = old.id);
  update public.tasks set assignee_id = stand_in_for, stand_in_for = null
  where household_id = old.household_id and assignee_id = old.id and stand_in_for is not null;
  return old;
end $$;
create trigger members_cleanup_tasks before delete on public.members
  for each row execute function public.members_cleanup_tasks();

-- ---------------------------------------------------------------------------
-- Erledigt-Einträge (F3 Abhaken, F5 Beitrag, F8 Verlauf, F9 Danke)
-- ---------------------------------------------------------------------------
create table public.completions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  member_id uuid references public.members (id) on delete set null, -- wer es erledigt hat
  recorded_by uuid references public.members (id) on delete set null, -- wer abgehakt hat (z. B. Elternteil für Kind)
  points int not null,
  completed_at timestamptz not null default now(),
  -- Zustand vor dem Abhaken, damit "Rückgängig" exakt zurücksetzen kann
  prev_due_on date,
  prev_assignee_id uuid,
  prev_stand_in_for uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index completions_household_time_idx on public.completions (household_id, completed_at desc);
create index completions_task_idx on public.completions (task_id);

create table public.thanks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  completion_id uuid not null references public.completions (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint thanks_once unique (completion_id, member_id)
);

-- ---------------------------------------------------------------------------
-- Kommentare (F8) und Anstupsen (F6)
-- ---------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  member_id uuid references public.members (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index comments_task_idx on public.comments (task_id, created_at);
create trigger comments_touch before update on public.comments
  for each row execute function public.touch_updated_at();

create table public.nudges (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  from_member_id uuid references public.members (id) on delete set null,
  to_member_id uuid references public.members (id) on delete set null,
  nudge_day date not null default (now() at time zone 'Europe/Zurich')::date,
  sent_at timestamptz, -- gesetzt, sobald die Push verschickt ist (Edge Function)
  created_at timestamptz not null default now(),
  constraint nudges_once_per_day unique (task_id, nudge_day)
);

-- ---------------------------------------------------------------------------
-- Einkaufsliste (F7)
-- ---------------------------------------------------------------------------
create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  note text check (char_length(note) <= 200),
  checked_at timestamptz,
  checked_by uuid references public.members (id) on delete set null,
  created_by uuid references public.members (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shopping_household_idx on public.shopping_items (household_id, checked_at);
create trigger shopping_touch before update on public.shopping_items
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Push-Geräte (F6). Versand über Edge Function, Zeitplan folgt mit dem Nachtrag zu A3.
-- ---------------------------------------------------------------------------
create table public.push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger push_tokens_touch before update on public.push_tokens
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Hilfsfunktion: Mitglieds-ID der angemeldeten Person in einem Haushalt
-- ---------------------------------------------------------------------------
create function public.my_member_id(p_household_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.members m where m.household_id = p_household_id and m.user_id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- RLS: Mitglieder dürfen im Alltag alles im eigenen Haushalt (F10)
-- ---------------------------------------------------------------------------
alter table public.areas enable row level security;
alter table public.tasks enable row level security;
alter table public.completions enable row level security;
alter table public.thanks enable row level security;
alter table public.comments enable row level security;
alter table public.nudges enable row level security;
alter table public.shopping_items enable row level security;
alter table public.push_tokens enable row level security;
alter table public.profiles enable row level security;
alter table public.absences enable row level security;

create policy profiles_own on public.profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy absences_select on public.absences for select to authenticated
  using (public.is_member(household_id));

create policy areas_all on public.areas for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy tasks_all on public.tasks for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
create policy shopping_all on public.shopping_items for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

-- Erledigt-Einträge nur über complete_task/undo_completion, damit Punkte und Fälligkeit stimmen
create policy completions_select on public.completions for select to authenticated
  using (public.is_member(household_id));

create policy thanks_select on public.thanks for select to authenticated
  using (public.is_member(household_id));
create policy thanks_insert on public.thanks for insert to authenticated
  with check (public.is_member(household_id) and member_id = public.my_member_id(household_id)
              and exists (select 1 from public.completions c where c.id = completion_id and c.household_id = thanks.household_id));
create policy thanks_delete on public.thanks for delete to authenticated
  using (member_id = public.my_member_id(household_id));

create policy comments_select on public.comments for select to authenticated
  using (public.is_member(household_id));
create policy comments_insert on public.comments for insert to authenticated
  with check (public.is_member(household_id) and member_id = public.my_member_id(household_id)
              and exists (select 1 from public.tasks t where t.id = task_id and t.household_id = comments.household_id));
create policy comments_update on public.comments for update to authenticated
  using (member_id = public.my_member_id(household_id)) with check (member_id = public.my_member_id(household_id));
create policy comments_delete on public.comments for delete to authenticated
  using (member_id = public.my_member_id(household_id));

create policy nudges_select on public.nudges for select to authenticated
  using (public.is_member(household_id));

create policy push_tokens_own on public.push_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.areas, public.tasks, public.completions, public.thanks, public.comments,
  public.nudges, public.shopping_items, public.push_tokens, public.profiles, public.absences from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.absences to authenticated;
grant select, insert, update, delete on public.areas, public.tasks, public.shopping_items to authenticated;
grant select on public.completions, public.nudges to authenticated;
grant select, insert, delete on public.thanks to authenticated;
grant select, insert, delete on public.comments to authenticated;
grant update (body) on public.comments to authenticated;
grant select, insert, update, delete on public.push_tokens to authenticated;

-- ---------------------------------------------------------------------------
-- Abwesenheit und Vertretung (A5)
-- ---------------------------------------------------------------------------
create function public.is_absent(p_member_id uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.absences a
    where a.member_id = p_member_id and p_day between a.starts_on and a.ends_on
  )
$$;

-- Vertretung: erwachsene Person (Gewicht > 0), an dem Tag da, mit dem kleinsten Beitrag der letzten 14 Tage
create function public.pick_substitute(p_household_id uuid, p_day date, p_exclude uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id
  from public.members m
  left join public.completions c on c.member_id = m.id and c.completed_at > now() - interval '14 days'
  where m.household_id = p_household_id
    and m.share_weight > 0
    and m.id is distinct from p_exclude
    and not public.is_absent(m.id, p_day)
  group by m.id, m.display_name, m.share_weight
  order by coalesce(sum(c.points), 0)::numeric / m.share_weight, m.display_name
  limit 1
$$;

-- Liefert (zuständig, vertritt) für eine Person an einem Tag
create function public.resolve_assignee(p_household_id uuid, p_natural uuid, p_day date,
  out assignee_id uuid, out stand_in_for uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_sub uuid;
begin
  assignee_id := p_natural;
  stand_in_for := null;
  if p_natural is not null and p_day is not null and public.is_absent(p_natural, p_day) then
    v_sub := public.pick_substitute(p_household_id, p_day, p_natural);
    if v_sub is not null then
      assignee_id := v_sub;
      stand_in_for := p_natural;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- RPC: Abhaken mit einem Tipp (F3), Rotation (F5), Vertretung (A5)
-- ---------------------------------------------------------------------------
-- p_member_id: wer es erledigt hat (Standard: ich). Erlaubt Abhaken für Kinder ohne Login.
create function public.complete_task(p_task_id uuid, p_member_id uuid default null)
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

  -- wessen Turn war es eigentlich? (bei Tausch oder Vertretung die vertretene Person)
  v_turn := coalesce(v_task.stand_in_for, v_task.assignee_id);
  v_natural := v_turn;
  if v_task.assignment = 'rotate' then
    v_pos := coalesce(array_position(v_task.rotation_ids, v_turn), 0);
    v_natural := v_task.rotation_ids[(v_pos % cardinality(v_task.rotation_ids)) + 1];
  elsif v_task.assignment = 'area' then
    select a.member_id into v_natural from public.areas a where a.id = v_task.area_id;
  end if;
  select * into v_res from public.resolve_assignee(v_task.household_id, v_natural, v_next);

  update public.tasks
  set due_on = v_next, assignee_id = v_res.assignee_id, stand_in_for = v_res.stand_in_for,
      swap_offered_by = null, overdue_reminded_on = null
  where id = v_task.id;
  return v_id;
end $$;

-- Abwesenheit eintragen (für mich oder eine Person ohne Login) und betroffene Ämtli neu verteilen
create function public.set_absence(p_household_id uuid, p_starts date, p_ends date,
  p_reason text default 'vacation', p_member_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_member uuid := coalesce(p_member_id, public.my_member_id(p_household_id));
  v_id uuid;
  v_t record;
  v_res record;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Kein Mitglied dieses Haushalts.' using errcode = '42501';
  end if;
  if v_member is distinct from public.my_member_id(p_household_id)
     and not exists (select 1 from public.members m where m.id = v_member and m.household_id = p_household_id and m.user_id is null) then
    raise exception 'Abwesenheit nur für dich oder Personen ohne Login.' using errcode = '42501';
  end if;
  insert into public.absences (household_id, member_id, starts_on, ends_on, reason)
  values (p_household_id, v_member, p_starts, p_ends, p_reason)
  returning id into v_id;

  for v_t in
    select id, due_on from public.tasks
    where household_id = p_household_id and assignee_id = v_member and stand_in_for is null
      and done_at is null and archived_at is null and due_on between p_starts and p_ends
  loop
    select * into v_res from public.resolve_assignee(p_household_id, v_member, v_t.due_on);
    update public.tasks set assignee_id = v_res.assignee_id, stand_in_for = v_res.stand_in_for where id = v_t.id;
  end loop;
  return v_id;
end $$;

-- Abwesenheit beenden (früher zurück): Ämtli ab heute zurückgeben
create function public.end_absence(p_absence_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_a public.absences%rowtype;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
begin
  select * into v_a from public.absences where id = p_absence_id;
  if not found or not public.is_member(v_a.household_id) then
    raise exception 'Abwesenheit nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_a.starts_on >= v_today then
    delete from public.absences where id = v_a.id;
  else
    update public.absences set ends_on = v_today - 1 where id = v_a.id;
  end if;
  update public.tasks set assignee_id = v_a.member_id, stand_in_for = null
  where stand_in_for = v_a.member_id and due_on >= v_today and done_at is null
    and not public.is_absent(v_a.member_id, due_on);
end $$;

-- Tauschen (A5): zuständige Person bietet an, jemand anderes übernimmt mit einem Tipp
create function public.offer_swap(p_task_id uuid, p_offer boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
begin
  select * into v_task from public.tasks where id = p_task_id;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_task.assignee_id is distinct from public.my_member_id(v_task.household_id) then
    raise exception 'Nur die zuständige Person kann tauschen.' using errcode = 'P0001';
  end if;
  update public.tasks set swap_offered_by = case when p_offer then v_task.assignee_id end where id = p_task_id;
end $$;

create function public.take_swap(p_task_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_me uuid;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  v_me := public.my_member_id(v_task.household_id);
  if v_task.swap_offered_by is null or v_task.swap_offered_by = v_me then
    raise exception 'Diese Aufgabe ist nicht zum Tausch angeboten.' using errcode = 'P0001';
  end if;
  update public.tasks
  set stand_in_for = case when coalesce(v_task.stand_in_for, v_task.assignee_id) = v_me then null
                          else coalesce(v_task.stand_in_for, v_task.assignee_id) end,
      assignee_id = v_me,
      swap_offered_by = null
  where id = p_task_id;
end $$;

-- Rückgängig: nur der letzte Eintrag einer Aufgabe, innerhalb von 24 Stunden
create function public.undo_completion(p_completion_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.completions%rowtype;
begin
  select * into v_c from public.completions where id = p_completion_id;
  if not found or not public.is_member(v_c.household_id) then
    raise exception 'Eintrag nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_c.completed_at < now() - interval '24 hours'
     or exists (select 1 from public.completions c where c.task_id = v_c.task_id and c.completed_at > v_c.completed_at) then
    raise exception 'Nur der letzte Eintrag der letzten 24 Stunden kann rückgängig gemacht werden.' using errcode = 'P0001';
  end if;
  update public.tasks
  set due_on = v_c.prev_due_on,
      assignee_id = v_c.prev_assignee_id,
      stand_in_for = v_c.prev_stand_in_for,
      done_at = null
  where id = v_c.task_id;
  delete from public.completions where id = v_c.id;
end $$;

-- Anstupsen (F6): höchstens einmal pro Tag und Aufgabe, nur wenn jemand zuständig ist
create function public.nudge_task(p_task_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_id uuid;
begin
  select * into v_task from public.tasks where id = p_task_id;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_task.assignee_id is null then
    raise exception 'Niemand ist zuständig.' using errcode = 'P0001';
  end if;
  insert into public.nudges (household_id, task_id, from_member_id, to_member_id)
  values (v_task.household_id, v_task.id, public.my_member_id(v_task.household_id), v_task.assignee_id)
  on conflict (task_id, nudge_day) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'Heute wurde schon angestupst.' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

-- Beitrag pro Person (F5): Punkte nach Aufwand in einem Zeitraum, neutral (alphabetisch, keine Rangliste)
create function public.contribution(p_household_id uuid, p_from timestamptz, p_to timestamptz)
returns table (member_id uuid, display_name text, points bigint, done bigint)
language sql stable security definer set search_path = '' as $$
  select m.id, m.display_name, coalesce(sum(c.points), 0), count(c.id)
  from public.members m
  left join public.completions c
    on c.member_id = m.id and c.completed_at >= p_from and c.completed_at < p_to
  where m.household_id = p_household_id and public.is_member(p_household_id)
  group by m.id, m.display_name
  order by m.display_name
$$;

-- Wochenrückblick (A4): Beitrag pro Person gegenüber dem Zielverhältnis.
-- Erwarteter Anteil = Gewicht x anwesende Tage, damit Abwesenheit nicht gegen die Person zählt.
-- Woche = Montag bis Sonntag (Europe/Zurich).
create function public.weekly_review_for(p_household_id uuid, p_week_start date)
returns table (member_id uuid, display_name text, points bigint, done bigint,
               expected_share numeric, actual_share numeric)
language sql stable security definer set search_path = '' as $$
  with w as (
    select p_week_start as d0, p_week_start + 7 as d1,
           (p_week_start::timestamp at time zone 'Europe/Zurich') as t0,
           ((p_week_start + 7)::timestamp at time zone 'Europe/Zurich') as t1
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

-- Öffentliche Variante für die App: nur für Mitglieder des Haushalts
create function public.weekly_review(p_household_id uuid, p_week_start date)
returns table (member_id uuid, display_name text, points bigint, done bigint,
               expected_share numeric, actual_share numeric)
language sql stable security definer set search_path = '' as $$
  select * from public.weekly_review_for(p_household_id, p_week_start) where public.is_member(p_household_id)
$$;

-- Ausgleichsvorschlag (A4): drei Wochen in Folge weicht jemand mehr als 10 Prozentpunkte
-- vom Zielanteil ab (bei 50/50 entspricht das mehr als 60/40). Wochen ohne Erledigtes zählen nicht.
create function public.balance_alert_for(p_household_id uuid, p_last_week_start date)
returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) = 3 from (
    select wk, bool_or(abs(r.actual_share - r.expected_share) > 0.10) as off
    from generate_series(0, 2) as g(n)
    cross join lateral (select p_last_week_start - 7 * g.n as wk) w
    cross join lateral public.weekly_review_for(p_household_id, w.wk) r
    where r.expected_share is not null and r.actual_share is not null
    group by wk
  ) x where x.off
$$;

create function public.balance_alert(p_household_id uuid, p_last_week_start date)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_member(p_household_id) and public.balance_alert_for(p_household_id, p_last_week_start)
$$;

revoke execute on function
  public.complete_task(uuid, uuid), public.undo_completion(uuid), public.nudge_task(uuid),
  public.contribution(uuid, timestamptz, timestamptz), public.my_member_id(uuid),
  public.set_absence(uuid, date, date, text, uuid), public.end_absence(uuid),
  public.offer_swap(uuid, boolean), public.take_swap(uuid),
  public.weekly_review(uuid, date), public.balance_alert(uuid, date),
  public.is_absent(uuid, date), public.pick_substitute(uuid, date, uuid), public.resolve_assignee(uuid, uuid, date)
from public, anon;
grant execute on function
  public.complete_task(uuid, uuid), public.undo_completion(uuid), public.nudge_task(uuid),
  public.contribution(uuid, timestamptz, timestamptz), public.my_member_id(uuid),
  public.set_absence(uuid, date, date, text, uuid), public.end_absence(uuid),
  public.offer_swap(uuid, boolean), public.take_swap(uuid),
  public.weekly_review(uuid, date), public.balance_alert(uuid, date)
to authenticated;
-- interne Hilfsfunktionen: nicht direkt über die API aufrufbar (nur Versand mit Service-Rolle)
revoke execute on function
  public.is_absent(uuid, date), public.pick_substitute(uuid, date, uuid), public.resolve_assignee(uuid, uuid, date),
  public.weekly_review_for(uuid, date), public.balance_alert_for(uuid, date)
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Echtzeit
-- ---------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.tasks, public.areas, public.completions, public.thanks, public.comments, public.shopping_items;
  end if;
end $$;
