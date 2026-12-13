-- Auftrag 17 (spec 15): Zuweisung "Beide/Alle", "Zusammen gemacht", Löschen mit Rückgängig.
-- XP und Levels werden in der App aus completions und work_logs berechnet (rückwirkend, nichts zu speichern).

alter table public.tasks drop constraint if exists tasks_assignment_check;
alter table public.tasks add constraint tasks_assignment_check check (assignment in ('person', 'rotate', 'area', 'open', 'all'));

-- L2: "Zusammen gemacht" – zweite Gutschrift für die Person, die mitgeholfen hat
alter table public.completions add column together_of uuid references public.completions (id) on delete cascade;
create index completions_together_idx on public.completions (together_of) where together_of is not null;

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
    elsif new.assignment = 'all' then
      -- L2: "Beide/Alle" – bei allen sichtbar, wer abhakt, bekommt die Gutschrift
      new.assignee_id := null;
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
  if v_task.assignment in ('open', 'all') then
    v_natural := null;
  end if;
  select * into v_res from public.resolve_assignee(v_task.household_id, v_natural, v_next);

  update public.tasks
  set due_on = v_next, assignee_id = v_res.assignee_id, stand_in_for = v_res.stand_in_for,
      swap_offered_by = null, overdue_reminded_on = null
  where id = v_task.id;
  return v_id;
end $$;

-- L2: Nach dem Abhaken "Zusammen gemacht": die andere Person bekommt dieselbe Gutschrift (gleicher Zeitpunkt).
create function public.share_completion(p_completion_id uuid, p_partner_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.completions%rowtype;
  v_id uuid;
begin
  select * into v_c from public.completions where id = p_completion_id and together_of is null;
  if not found or not public.is_member(v_c.household_id) then
    raise exception 'Eintrag nicht gefunden.' using errcode = 'P0002';
  end if;
  if p_partner_id = v_c.member_id
     or not exists (select 1 from public.members m where m.id = p_partner_id and m.household_id = v_c.household_id) then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.completions c where c.together_of = v_c.id and c.member_id = p_partner_id) then
    return null;
  end if;
  insert into public.completions (household_id, task_id, member_id, recorded_by, points, completed_at, together_of)
  values (v_c.household_id, v_c.task_id, p_partner_id, public.my_member_id(v_c.household_id), v_c.points, v_c.completed_at, v_c.id)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.share_completion(uuid, uuid) from public, anon;
grant execute on function public.share_completion(uuid, uuid) to authenticated;

-- Rückgängig nimmt die "Zusammen"-Gutschrift mit (on delete cascade); Partner-Zeilen zählen nicht als "spätere" Einträge.
create or replace function public.undo_completion(p_completion_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.completions%rowtype;
begin
  select * into v_c from public.completions where id = p_completion_id;
  if not found or not public.is_member(v_c.household_id) then
    raise exception 'Eintrag nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_c.together_of is not null then
    delete from public.completions where id = v_c.id; -- nur die Mithilfe zurücknehmen
    return;
  end if;
  if v_c.completed_at < now() - interval '24 hours'
     or exists (select 1 from public.completions c where c.task_id = v_c.task_id and c.together_of is null and c.completed_at > v_c.completed_at) then
    raise exception 'Nur der letzte Eintrag der letzten 24 Stunden kann rückgängig gemacht werden.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.tasks t where t.id = v_c.task_id and t.logged) then
    delete from public.tasks where id = v_c.task_id;
    return;
  end if;
  update public.tasks
  set due_on = v_c.prev_due_on,
      assignee_id = v_c.prev_assignee_id,
      stand_in_for = v_c.prev_stand_in_for,
      done_at = null
  where id = v_c.task_id;
  delete from public.completions where id = v_c.id;
end $$;

-- L1: "Nur dieses Mal" löschen = diese Fälligkeit überspringen. Gibt das alte Datum zurück (für Rückgängig).
create function public.skip_task(p_task_id uuid) returns date
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_next date;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_task.repeat_unit = 'none' or v_task.due_on is null then
    raise exception 'Nur wiederkehrende Ämtli können übersprungen werden.' using errcode = 'P0001';
  end if;
  v_next := public.next_due(v_task.due_on, v_task.repeat_unit, v_task.repeat_every);
  while v_next <= v_today loop
    v_next := public.next_due(v_next, v_task.repeat_unit, v_task.repeat_every);
  end loop;
  v_next := public.season_due(v_next, v_task.season_months);
  update public.tasks set due_on = v_next, swap_offered_by = null, overdue_reminded_on = null where id = v_task.id;
  return v_task.due_on;
end $$;
revoke execute on function public.skip_task(uuid) from public, anon;
grant execute on function public.skip_task(uuid) to authenticated;
