-- Private To-do-Liste mit Gefallen (spec 26, Jamal 2026-12-23).
-- Ein To-do sieht nur die Person, die es geschrieben hat. Bittet sie jemanden um einen Gefallen, sieht genau diese
-- Person genau dieses To-do, bis sie ablehnt oder die Bitte zurückgezogen wird. Auch Admins sehen keine fremden To-dos.
--
-- favor_status: asked (gefragt) -> accepted (zugesagt) oder declined (geht nicht). Ändern nur über die Funktionen unten.
-- favor_notify: welche Mitteilung die Edge Function notify noch verschicken muss (danach wieder leer).

create table public.todos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  done_at timestamptz,
  done_by uuid references public.members (id) on delete set null,
  favor_to uuid references public.members (id) on delete set null,
  favor_status text check (favor_status in ('asked', 'accepted', 'declined')),
  favor_notify text check (favor_notify in ('asked', 'accepted', 'declined', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint todos_favor_not_self check (favor_to is distinct from member_id)
);
create index todos_member_idx on public.todos (member_id, done_at);
create index todos_favor_idx on public.todos (favor_to) where favor_to is not null;
create index todos_notify_idx on public.todos (updated_at) where favor_notify is not null;
create trigger todos_touch before update on public.todos
  for each row execute function public.touch_updated_at();

alter table public.todos enable row level security;
create policy todos_select on public.todos for select to authenticated
  using (member_id = public.my_member_id(household_id)
         or (favor_to = public.my_member_id(household_id) and favor_status in ('asked', 'accepted')));
create policy todos_insert on public.todos for insert to authenticated
  with check (member_id = public.my_member_id(household_id));
-- Text ändern nur, solange niemand anderes dafür angefragt ist: sonst sagt jemand zu etwas anderem Ja
create policy todos_update on public.todos for update to authenticated
  using (member_id = public.my_member_id(household_id) and (favor_to is null or favor_status = 'declined'))
  with check (member_id = public.my_member_id(household_id));
create policy todos_delete on public.todos for delete to authenticated
  using (member_id = public.my_member_id(household_id));

revoke all on public.todos from anon, authenticated;
grant select, delete on public.todos to authenticated;
grant insert (household_id, member_id, title) on public.todos to authenticated;
grant update (title) on public.todos to authenticated;

-- Um einen Gefallen bitten: nur eigene offene To-dos, nur Personen mit eigenem Login (sonst sieht es niemand)
create function public.ask_favor(p_todo_id uuid, p_to_member_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.todos%rowtype;
begin
  select * into v_t from public.todos where id = p_todo_id for update;
  if not found or v_t.member_id is distinct from public.my_member_id(v_t.household_id) then
    raise exception 'To-do nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_t.done_at is not null then
    raise exception 'Das ist schon erledigt.' using errcode = 'P0001';
  end if;
  if v_t.favor_to is not null and v_t.favor_status in ('asked', 'accepted') then
    raise exception 'Dafür ist schon jemand angefragt.' using errcode = 'P0001';
  end if;
  if p_to_member_id = v_t.member_id or not exists (
    select 1 from public.members where id = p_to_member_id and household_id = v_t.household_id and user_id is not null) then
    raise exception 'Diese Person kann keine Anfrage bekommen.' using errcode = 'P0001';
  end if;
  update public.todos set favor_to = p_to_member_id, favor_status = 'asked', favor_notify = 'asked' where id = v_t.id;
end $$;

-- Bitte zurückziehen: das To-do ist wieder ganz privat
create function public.withdraw_favor(p_todo_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.todos%rowtype;
begin
  select * into v_t from public.todos where id = p_todo_id for update;
  if not found or v_t.member_id is distinct from public.my_member_id(v_t.household_id) then
    raise exception 'To-do nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_t.done_at is not null then
    raise exception 'Das ist schon erledigt.' using errcode = 'P0001';
  end if;
  update public.todos set favor_to = null, favor_status = null, favor_notify = null where id = v_t.id;
end $$;

-- Antwort der angefragten Person. Ablehnen geht auch nach der Zusage («Geht doch nicht»).
create function public.answer_favor(p_todo_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.todos%rowtype;
begin
  select * into v_t from public.todos where id = p_todo_id for update;
  if not found or v_t.favor_to is distinct from public.my_member_id(v_t.household_id) or v_t.favor_to is null
     or v_t.favor_status = 'declined' then
    raise exception 'Diese Anfrage gibt es nicht mehr.' using errcode = 'P0002';
  end if;
  if v_t.done_at is not null then
    raise exception 'Das ist schon erledigt.' using errcode = 'P0001';
  end if;
  if p_accept is null or (p_accept and v_t.favor_status = 'accepted') then return; end if;
  update public.todos
  set favor_status = case when p_accept then 'accepted' else 'declined' end,
      favor_notify = case when p_accept then 'accepted' else 'declined' end
  where id = v_t.id;
end $$;

-- Abhaken und zurücknehmen: die Person selbst oder wer den Gefallen zugesagt hat
create function public.set_todo_done(p_todo_id uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.todos%rowtype;
  v_me uuid;
begin
  select * into v_t from public.todos where id = p_todo_id for update;
  if found then v_me := public.my_member_id(v_t.household_id); end if;
  if v_me is null or not (v_t.member_id = v_me or (v_t.favor_to is not distinct from v_me and v_t.favor_status = 'accepted')) then
    raise exception 'To-do nicht gefunden.' using errcode = 'P0002';
  end if;
  if p_done is null or p_done = (v_t.done_at is not null) then return; end if;
  if p_done then
    update public.todos
    set done_at = now(), done_by = v_me, favor_notify = case when v_me <> v_t.member_id then 'done' end
    where id = v_t.id;
  else
    update public.todos set done_at = null, done_by = null, favor_notify = null where id = v_t.id;
  end if;
end $$;

revoke execute on function public.ask_favor(uuid, uuid), public.withdraw_favor(uuid),
  public.answer_favor(uuid, boolean), public.set_todo_done(uuid, boolean) from public, anon;
grant execute on function public.ask_favor(uuid, uuid), public.withdraw_favor(uuid),
  public.answer_favor(uuid, boolean), public.set_todo_done(uuid, boolean) to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.todos;
  end if;
end $$;
