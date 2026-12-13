-- Auftrag 12, H1/H2: Vorlagen-Bibliothek (claude/vorlagen.md) und erweiterte Einrichtungsfragen.
-- Neue Kategorien, Saison je Ämtli, Haushaltsprofil.

-- 1) Kategorien
alter table public.tasks drop constraint if exists tasks_category_check;
alter table public.tasks add constraint tasks_category_check
  check (category in ('cleaning', 'tidying', 'laundry', 'kitchen', 'waste', 'shopping', 'heating', 'garden',
                      'plants', 'pets', 'planning', 'other', 'children', 'vehicle', 'house', 'family'));

-- 2) Saison: Monate (1-12), in denen ein Ämtli fällig sein kann. null = ganzjährig.
alter table public.tasks add column season_months smallint[]
  check (season_months is null or (cardinality(season_months) between 1 and 12 and season_months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]));

-- Liegt das Datum ausserhalb der Saison: 1. des nächsten Saisonmonats (gleiche Regel wie seasonDue in lib/library.ts)
create function public.season_due(p_date date, p_months smallint[]) returns date
language plpgsql immutable set search_path = '' as $$
declare
  v_first date := date_trunc('month', p_date)::date;
  i int;
begin
  if p_months is null or cardinality(p_months) = 0 or extract(month from p_date)::smallint = any(p_months) then
    return p_date;
  end if;
  for i in 1..12 loop
    if extract(month from (v_first + make_interval(months => i)))::smallint = any(p_months) then
      return (v_first + make_interval(months => i))::date;
    end if;
  end loop;
  return p_date;
end $$;

-- 3) Haushaltsprofil aus den Einrichtungsfragen (Haus/Wohnung, Kinder, Auto, Garten, Tiere ...)
alter table public.households add column profile jsonb not null default '{}'::jsonb
  check (jsonb_typeof(profile) = 'object' and pg_column_size(profile) < 4000);
grant update (profile) on public.households to authenticated;

-- 4) Abhaken berücksichtigt die Saison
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
  select * into v_res from public.resolve_assignee(v_task.household_id, v_natural, v_next);

  update public.tasks
  set due_on = v_next, assignee_id = v_res.assignee_id, stand_in_for = v_res.stand_in_for,
      swap_offered_by = null, overdue_reminded_on = null
  where id = v_task.id;
  return v_id;
end $$;
