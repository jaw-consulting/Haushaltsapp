-- 29.12. (spec 35, bekannt aus PR 117): Ein Kind meldet ein Ämtli «fertig», ein Elternteil hakt es vor der
-- Bestätigung selbst ab (z. B. gemeinsames Ämtli). Beim Bestätigen lief complete_task ein zweites Mal:
-- doppelt gezählt und das nächste Datum übersprungen. Neu: Wurde das Ämtli seit der Meldung schon erledigt,
-- bekommt das Kind seine Sterne und wird als «zusammen gemacht» eingetragen, das Ämtli rückt nicht nochmals vor.
create or replace function public.confirm_kid_claim(p_claim_id uuid, p_ok boolean default true)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.kid_claims%rowtype;
  v_me uuid;
  v_done public.completions%rowtype;
  v_completion uuid;
begin
  select * into v_c from public.kid_claims where id = p_claim_id for update;
  if not found or not public.is_member(v_c.household_id) then
    raise exception 'Meldung nicht gefunden.' using errcode = 'P0002';
  end if;
  if v_c.confirmed_at is not null or v_c.rejected_at is not null then
    return; -- schon erledigt (zwei Eltern gleichzeitig)
  end if;
  v_me := public.my_member_id(v_c.household_id);
  if not exists (select 1 from public.members m where m.id = v_me and m.user_id is not null) then
    raise exception 'Nur Erwachsene bestätigen.' using errcode = 'P0001';
  end if;
  if not p_ok then
    update public.kid_claims set rejected_at = now(), confirmed_by = v_me where id = v_c.id;
    return;
  end if;
  select * into v_done from public.completions c
  where c.task_id = v_c.task_id and c.together_of is null and c.completed_at >= v_c.claimed_at
  order by c.completed_at desc limit 1;
  if found then
    if v_done.member_id = v_c.member_id then
      v_completion := v_done.id;
    else
      v_completion := public.share_completion(v_done.id, v_c.member_id);
      if v_completion is null then
        select id into v_completion from public.completions where together_of = v_done.id and member_id = v_c.member_id;
      end if;
    end if;
  else
    v_completion := public.complete_task(v_c.task_id, v_c.member_id);
  end if;
  update public.kid_claims
  set confirmed_at = now(), confirmed_by = v_me, completion_id = v_completion
  where id = v_c.id;
end $$;
