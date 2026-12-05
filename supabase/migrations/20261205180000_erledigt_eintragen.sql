-- Auftrag 12, H3: "Erledigt eintragen" für Ungeplantes (z. B. "Windeln gekauft", "Auto geputzt").
-- Ein Eintrag ist ein einmaliges, sofort erledigtes Ämtli (logged = true) mit Erledigt-Eintrag.
-- So zählt es mit Aufwand im Beitrag, erscheint im Verlauf und lässt sich wie alles andere rückgängig machen.

alter table public.tasks add column logged boolean not null default false;

create function public.log_done(p_household_id uuid, p_title text, p_category text default 'other',
  p_effort text default 'm', p_member_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid;
  v_doer uuid;
  v_task uuid;
  v_id uuid;
  v_today date := (now() at time zone 'Europe/Zurich')::date;
begin
  if not public.is_member(p_household_id) then
    raise exception 'Haushalt nicht gefunden.' using errcode = 'P0002';
  end if;
  v_me := public.my_member_id(p_household_id);
  v_doer := coalesce(p_member_id, v_me);
  if not exists (select 1 from public.members m where m.id = v_doer and m.household_id = p_household_id) then
    raise exception 'Person gehört nicht zu diesem Haushalt.' using errcode = 'P0001';
  end if;
  -- höchstens 50 Einträge pro Person und Tag (Schutz vor versehentlichem Mehrfachtippen und Spam)
  if (select count(*) from public.tasks t where t.household_id = p_household_id and t.logged and t.created_by = v_me
        and t.created_at > now() - interval '1 day') >= 50 then
    raise exception 'Heute schon sehr viel eingetragen. Bitte morgen weiter.' using errcode = 'P0001';
  end if;

  insert into public.tasks (household_id, title, category, effort, assignment, assignee_id, repeat_unit, repeat_every,
                            due_on, done_at, logged, created_by)
  values (p_household_id, btrim(p_title), p_category, p_effort, 'person', v_doer, 'none', 1, v_today, now(), true, v_me)
  returning id into v_task;

  insert into public.completions (household_id, task_id, member_id, recorded_by, points, prev_due_on, prev_assignee_id)
  values (p_household_id, v_task, v_doer, v_me, public.effort_points(p_effort), v_today, v_doer)
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.log_done(uuid, text, text, text, uuid) from public, anon;
grant execute on function public.log_done(uuid, text, text, text, uuid) to authenticated;

-- Rückgängig: ein eingetragenes Ungeplantes verschwindet ganz (statt als offenes Ämtli stehen zu bleiben)
create or replace function public.undo_completion(p_completion_id uuid) returns void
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
  if exists (select 1 from public.tasks t where t.id = v_c.task_id and t.logged) then
    delete from public.tasks where id = v_c.task_id; -- löscht den Erledigt-Eintrag mit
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

-- H4: Beitrag nach Bereichen (Kategorie × Person) für einen Zeitraum. Läuft mit den Rechten der aufrufenden
-- Person (RLS auf completions/tasks): man sieht nur den eigenen Haushalt.
create function public.contribution_by_category(p_household_id uuid, p_from date, p_to date)
returns table (category text, member_id uuid, points bigint, done bigint)
language sql stable security invoker set search_path = '' as $$
  select t.category, c.member_id, sum(c.points)::bigint, count(*)::bigint
  from public.completions c
  join public.tasks t on t.id = c.task_id
  where c.household_id = p_household_id
    and (c.completed_at at time zone 'Europe/Zurich')::date between p_from and p_to
  group by t.category, c.member_id
$$;
revoke execute on function public.contribution_by_category(uuid, date, date) from public, anon;
grant execute on function public.contribution_by_category(uuid, date, date) to authenticated;
