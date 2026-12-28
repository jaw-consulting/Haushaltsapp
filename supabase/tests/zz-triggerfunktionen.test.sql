-- Wochenlauf 28.12.: Keine Trigger-Funktion in public ist für anon oder authenticated aufrufbar.
-- Läuft als letzte Datei, damit sie alle Migrationen sieht.
\set ON_ERROR_STOP 1
do $$
declare n int;
begin
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
  where s.nspname = 'public' and p.prorettype = 'trigger'::regtype
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  if n > 0 then raise exception 'FEHLGESCHLAGEN: % Trigger-Funktionen sind als RPC aufrufbar', n; end if;
  raise notice 'ok: keine Trigger-Funktion als RPC aufrufbar';
end $$;
