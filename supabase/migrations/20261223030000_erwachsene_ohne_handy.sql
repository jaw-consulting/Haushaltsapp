-- Nutzertest R9 E30: Erwachsene ohne eigenes Handy (z. B. Grosspapi) sind keine Kinder.
alter table public.members add column if not exists is_adult boolean not null default false;
grant insert (is_adult) on public.members to authenticated;
grant update (is_adult) on public.members to authenticated;

-- Erwachsene ohne Login tragen wie alle anderen mit (Gewicht 1), Kinder wie bisher 0
create or replace function public.members_default_weight() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id is null and not coalesce(new.is_adult, false) then new.share_weight := 0; end if;
  return new;
end $$;

-- Nutzertest R2 E28: Konto löschen scheitert, wenn die letzte Person mit Konto geht.
-- Ursache: Beim Löschen des Haushalts löscht Postgres die Mitglieder mit; der Trigger members_cleanup_tasks
-- verteilt dabei noch Ämtli um und verletzt so tasks_household_id_fkey (Haushalt ist schon weg).
-- Lösung: Wenn der Haushalt nicht mehr da ist, nichts umverteilen.
create or replace function public.members_cleanup_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin uuid;
begin
  -- Haushalt wird gerade gelöscht: alles verschwindet ohnehin
  if not exists (select 1 from public.households h where h.id = old.household_id) then
    return old;
  end if;
  select m.id into v_admin from public.members m
  where m.household_id = old.household_id and m.role = 'admin' and m.id <> old.id
  order by m.created_at limit 1;
  update public.tasks
  set rotation_ids = array_remove(rotation_ids, old.id),
      assignment = case when cardinality(array_remove(rotation_ids, old.id)) = 0 then 'open' else assignment end
  where household_id = old.household_id and old.id = any (rotation_ids);
  update public.tasks
  set assignee_id = v_admin, stand_in_for = null, assignment = case when v_admin is null then 'open' else 'person' end
  where household_id = old.household_id and assignment = 'person'
    and (assignee_id = old.id and stand_in_for is null or stand_in_for = old.id);
  update public.tasks set assignee_id = stand_in_for, stand_in_for = null
  where household_id = old.household_id and assignee_id = old.id and stand_in_for is not null;
  update public.areas set member_id = v_admin where household_id = old.household_id and member_id = old.id;
  update public.projects set owner_id = v_admin where household_id = old.household_id and owner_id = old.id;
  return old;
end $function$;
