-- 29.12.: Ein Konto liess sich in Supabase > Authentication > Users nicht löschen:
-- «user_id kann nicht geändert werden» (P0001). Das Löschen setzt members.user_id per
-- ON DELETE SET NULL auf leer, und members_immutable_links verbot genau das.
-- Neu: Ist das Login wirklich weg, darf user_id leer werden. Die Person bleibt mit ihrem
-- Verlauf im Haushalt, als Erwachsene ohne Handy (is_adult), nicht als Kind.
-- Sonst gilt alles wie bisher: kein Umhängen auf ein anderes Login, kein Entfernen von Hand.
create or replace function public.members_immutable_links() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.household_id <> old.household_id then
    raise exception 'household_id kann nicht geändert werden.' using errcode = 'P0001';
  end if;
  if old.user_id is not null and new.user_id is distinct from old.user_id then
    if new.user_id is null and not exists (select 1 from auth.users u where u.id = old.user_id) then
      new.is_adult := true;
    else
      raise exception 'user_id kann nicht geändert werden.' using errcode = 'P0001';
    end if;
  end if;
  if old.user_id is null and new.user_id is not null and current_user in ('authenticated', 'anon') then
    raise exception 'Login-Verknüpfung nur über Einladung.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.members_immutable_links() from public, anon, authenticated;

-- Und wie «Konto löschen» in der App (prepare_account_deletion): Wird ein Login gelöscht, egal wo,
-- räumt die Datenbank vorher seine Haushalte auf. War es die letzte Person mit Login, geht der
-- Haushalt mit (sonst bliebe er für immer unerreichbar). Sonst geht Admin an die nächste Person
-- mit Login, und die Person verschwindet aus dem Haushalt.
create or replace function public.auth_user_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_m record;
  v_next uuid;
begin
  for v_m in select * from public.members where user_id = old.id loop
    if not exists (select 1 from public.members where household_id = v_m.household_id and user_id is not null and id <> v_m.id) then
      delete from public.households where id = v_m.household_id;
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
  return old;
end $$;
revoke execute on function public.auth_user_cleanup() from public, anon, authenticated;

drop trigger if exists auth_user_cleanup on auth.users;
create trigger auth_user_cleanup before delete on auth.users
  for each row execute function public.auth_user_cleanup();
