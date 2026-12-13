-- Auftrag 5: Sonderfälle S1 bis S9 (spec Abschnitt 6)

-- ---------------------------------------------------------------------------
-- S1: Person ohne Login per Einladung übernehmen (mit Verlauf)
-- ---------------------------------------------------------------------------
alter table public.invitations add column member_id uuid references public.members (id) on delete cascade;

-- Persönliche Einladung für eine Person ohne Login (nur Admin). Gilt einmal.
create function public.create_member_invitation(p_member_id uuid, p_valid_days int default 14)
returns table (token text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.members%rowtype;
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expires timestamptz := now() + make_interval(days => p_valid_days);
begin
  select * into v_m from public.members where id = p_member_id;
  if not found or not public.is_admin(v_m.household_id) then
    raise exception 'Nur Admins können einladen.' using errcode = '42501';
  end if;
  if v_m.user_id is not null then
    raise exception 'Diese Person hat schon ein Konto.' using errcode = 'P0001';
  end if;
  if p_valid_days not between 1 and 30 then
    raise exception 'Gültigkeit muss zwischen 1 und 30 Tagen liegen.' using errcode = '22023';
  end if;
  insert into public.invitations (household_id, token, created_by, expires_at, member_id)
  values (v_m.household_id, v_token, auth.uid(), v_expires, v_m.id);
  return query select v_token, v_expires;
end $$;

drop function public.get_invitation(text);
create function public.get_invitation(p_token text)
returns table (household_name text, expires_at timestamptz, is_valid boolean, already_member boolean, for_member_name text)
language sql stable security definer set search_path = '' as $$
  select h.name,
         i.expires_at,
         (i.revoked_at is null and i.expires_at > now()
           and (i.member_id is null or exists (select 1 from public.members m where m.id = i.member_id and m.user_id is null))),
         public.is_member(h.id),
         (select m.display_name from public.members m where m.id = i.member_id)
  from public.invitations i
  join public.households h on h.id = i.household_id
  where i.token = p_token
$$;

create or replace function public.accept_invitation(p_token text, p_display_name text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.invitations%rowtype;
begin
  if v_uid is null then
    raise exception 'Nicht angemeldet.' using errcode = '42501';
  end if;
  select * into v_inv from public.invitations where token = p_token for update;
  if not found then
    raise exception 'Einladung nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_inv.revoked_at is not null or v_inv.expires_at <= now() then
    raise exception 'Einladung ist abgelaufen.' using errcode = 'P0001';
  end if;
  if public.is_member(v_inv.household_id) then
    return v_inv.household_id;
  end if;

  if v_inv.member_id is not null then
    -- S1: bestehende Person übernehmen, Verlauf bleibt erhalten; zählt ab jetzt als erwachsene Person
    update public.members
    set user_id = v_uid, share_weight = 1,
        display_name = coalesce(nullif(btrim(p_display_name), ''), display_name)
    where id = v_inv.member_id and user_id is null;
    if not found then
      raise exception 'Einladung ist abgelaufen.' using errcode = 'P0001';
    end if;
    update public.invitations set revoked_at = now() where id = v_inv.id; -- persönliche Einladung gilt einmal
  else
    insert into public.members (household_id, user_id, display_name, role)
    values (v_inv.household_id, v_uid, btrim(p_display_name), 'member');
  end if;
  return v_inv.household_id;
end $$;

revoke execute on function public.create_member_invitation(uuid, int), public.get_invitation(text) from public, anon;
grant execute on function public.create_member_invitation(uuid, int), public.get_invitation(text) to authenticated;

-- ---------------------------------------------------------------------------
-- S2: Austritt. Feste Ämtli und Ressorts gehen an eine Admin-Person, Rotationen laufen ohne die Person weiter.
-- Verlauf und Einzahlungen bleiben (member_id wird leer = "ehemaliges Mitglied").
-- ---------------------------------------------------------------------------
create or replace function public.members_cleanup_tasks() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid;
begin
  select m.id into v_admin from public.members m
  where m.household_id = old.household_id and m.role = 'admin' and m.id <> old.id
  order by m.created_at limit 1;

  update public.tasks
  set rotation_ids = array_remove(rotation_ids, old.id),
      assignment = case when cardinality(array_remove(rotation_ids, old.id)) = 0 then 'open' else assignment end
  where household_id = old.household_id and old.id = any (rotation_ids);

  -- feste Ämtli: an Admin, sonst offen
  update public.tasks
  set assignee_id = v_admin, stand_in_for = null, assignment = case when v_admin is null then 'open' else 'person' end
  where household_id = old.household_id and assignment = 'person'
    and (assignee_id = old.id and stand_in_for is null or stand_in_for = old.id);
  -- Vertretungen, die die Person übernommen hatte, gehen zurück
  update public.tasks set assignee_id = stand_in_for, stand_in_for = null
  where household_id = old.household_id and assignee_id = old.id and stand_in_for is not null;
  -- Ressorts der Person an Admin
  update public.areas set member_id = v_admin where household_id = old.household_id and member_id = old.id;
  update public.projects set owner_id = v_admin where household_id = old.household_id and owner_id = old.id;
  return old;
end $$;

-- Austreten: der letzte Admin muss zuerst übergeben (p_new_admin), die letzte Person mit Login löscht den Haushalt.
create function public.leave_household(p_household_id uuid, p_new_admin uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me public.members%rowtype;
  v_others_admin boolean;
  v_others_login int;
begin
  select * into v_me from public.members where household_id = p_household_id and user_id = auth.uid();
  if not found then
    raise exception 'Kein Mitglied dieses Haushalts.' using errcode = '42501';
  end if;
  select count(*) into v_others_login from public.members
  where household_id = p_household_id and user_id is not null and id <> v_me.id;
  if v_others_login = 0 then
    raise exception 'Du bist die letzte Person mit Konto. Lösche stattdessen den Haushalt.' using errcode = 'P0001';
  end if;
  select exists (select 1 from public.members where household_id = p_household_id and role = 'admin' and id <> v_me.id)
    into v_others_admin;
  if v_me.role = 'admin' and not v_others_admin then
    if p_new_admin is null then
      raise exception 'Übergib zuerst die Admin-Rolle.' using errcode = 'P0001';
    end if;
    update public.members set role = 'admin'
    where id = p_new_admin and household_id = p_household_id and user_id is not null;
    if not found then
      raise exception 'Diese Person kann nicht Admin werden.' using errcode = 'P0001';
    end if;
  end if;
  delete from public.members where id = v_me.id;
end $$;

revoke execute on function public.leave_household(uuid, uuid) from public, anon;
grant execute on function public.leave_household(uuid, uuid) to authenticated;

-- Direktes Austreten über DELETE nur noch für Admins (Entfernen anderer); selbst austreten über leave_household
drop policy members_delete on public.members;
create policy members_delete on public.members for delete to authenticated
  using (public.is_admin(household_id) and user_id is distinct from auth.uid());

-- Haushalt löschen (S2): nur Admin, mit Bestätigung durch Eingabe des Namens
create function public.delete_household(p_household_id uuid, p_confirm_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  if not public.is_admin(p_household_id) then
    raise exception 'Nur Admins können den Haushalt löschen.' using errcode = '42501';
  end if;
  select name into v_name from public.households where id = p_household_id;
  if btrim(lower(p_confirm_name)) <> btrim(lower(v_name)) then
    raise exception 'Der Name stimmt nicht überein.' using errcode = 'P0001';
  end if;
  delete from public.households where id = p_household_id;
end $$;
revoke execute on function public.delete_household(uuid, text) from public, anon;
grant execute on function public.delete_household(uuid, text) to authenticated;
drop policy households_delete on public.households;
revoke delete on public.households from authenticated;

-- ---------------------------------------------------------------------------
-- S5: Gleichzeitig abgehakt: zählt nur für die erste Person.
-- Die App schickt die Fälligkeit mit, die sie gesehen hat. Hat sich die Aufgabe inzwischen bewegt, ist sie schon erledigt.
-- ---------------------------------------------------------------------------
create function public.complete_task_once(p_task_id uuid, p_seen_due date, p_member_id uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_task public.tasks%rowtype;
  v_who text;
begin
  select * into v_task from public.tasks where id = p_task_id for update;
  if not found or not public.is_member(v_task.household_id) then
    raise exception 'Aufgabe nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_task.done_at is not null or v_task.due_on is distinct from p_seen_due then
    select coalesce(m.display_name, 'Jemand') into v_who
    from public.completions c left join public.members m on m.id = c.member_id
    where c.task_id = p_task_id order by c.completed_at desc limit 1;
    raise exception 'Schon erledigt von %.', coalesce(v_who, 'jemand anderem') using errcode = 'P0001', hint = 'already_done';
  end if;
  return public.complete_task(p_task_id, p_member_id);
end $$;
revoke execute on function public.complete_task_once(uuid, date, uuid) from public, anon;
grant execute on function public.complete_task_once(uuid, date, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- S9: Konto löschen. Bereitet die Löschung vor (Admin-Übergabe automatisch, Haushalte ohne weitere Konten
-- werden gelöscht). Das Konto selbst löscht danach die Edge Function delete-account mit der Service-Rolle.
-- Gibt die Haushalte zurück, die ganz gelöscht wurden (für das Aufräumen der Belege im Storage).
-- ---------------------------------------------------------------------------
create function public.prepare_account_deletion() returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_m record;
  v_deleted uuid[] := '{}';
  v_next uuid;
begin
  if v_uid is null then
    raise exception 'Nicht angemeldet.' using errcode = '42501';
  end if;
  for v_m in select * from public.members where user_id = v_uid loop
    if not exists (select 1 from public.members where household_id = v_m.household_id and user_id is not null and id <> v_m.id) then
      delete from public.households where id = v_m.household_id;
      v_deleted := v_deleted || v_m.household_id;
    else
      if v_m.role = 'admin' and not exists (
        select 1 from public.members where household_id = v_m.household_id and role = 'admin' and id <> v_m.id) then
        select id into v_next from public.members
        where household_id = v_m.household_id and user_id is not null and id <> v_m.id order by created_at limit 1;
        update public.members set role = 'admin' where id = v_next;
      end if;
      delete from public.members where id = v_m.id;
    end if;
  end loop;
  delete from public.push_tokens where user_id = v_uid;
  delete from public.profiles where user_id = v_uid;
  return v_deleted;
end $$;
revoke execute on function public.prepare_account_deletion() from public, anon;
grant execute on function public.prepare_account_deletion() to authenticated;
