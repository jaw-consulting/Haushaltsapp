-- Aufräumen nach Supabase-Sicherheitsprüfung: Trigger-Funktionen sind nicht als RPC gedacht.
-- (Aufrufen ging ohnehin nicht, Trigger feuern auch ohne EXECUTE-Recht.)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
