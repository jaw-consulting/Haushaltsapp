import { useEffect } from 'react';
import { AppState } from 'react-native';

import { hasHomeWidgets, setWidget, shoppingWidget, signedOutWidget, todoWidget } from '@/lib/home-widgets';
import { supabase, type ShoppingItem } from '@/lib/supabase';
import { TODO_COLUMNS, type Todo } from '@/lib/todos';
import { useHousehold } from '@/providers/household';

let refresh: () => Promise<void> = async () => {};
/** Nach einem Eintrag gleich nachführen, bevor die App wieder zugeht. */
export const refreshHomeWidgets = () => refresh();

/** spec 33: hält die Widgets aktuell, solange die App offen ist. `shared` = Familientablet. */
export function useHomeWidgets(ready: boolean, signedIn: boolean, shared: boolean) {
  const { household, me } = useHousehold();
  const householdId = household?.id;
  const meId = me?.id;

  useEffect(() => {
    if (!ready || signedIn || !hasHomeWidgets()) return;
    setWidget('shopping', signedOutWidget());
    setWidget('todo', signedOutWidget());
  }, [ready, signedIn]);

  useEffect(() => {
    if (!ready || !signedIn || !householdId || !meId || !hasHomeWidgets()) return;
    let alive = true;
    const run = async () => {
      const [shopping, todos] = await Promise.all([
        supabase.from('shopping_items').select('title, list_id, online, checked_at').eq('household_id', householdId).is('checked_at', null).order('created_at'),
        shared
          ? { data: [], error: null }
          : supabase.from('todos').select(TODO_COLUMNS).eq('household_id', householdId).is('done_at', null),
      ]);
      if (!alive) return;
      const now = new Date();
      // Ohne Netz bleibt stehen, was zuletzt galt
      if (!shopping.error) setWidget('shopping', shoppingWidget(shopping.data as ShoppingItem[], now));
      if (!todos.error) setWidget('todo', todoWidget(todos.data as Todo[], meId, shared, now));
    };
    const quiet = () => run().catch(() => {});
    refresh = quiet;
    quiet();
    const filter = `household_id=eq.${householdId}`;
    const channel = supabase
      .channel(`widgets:${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items', filter }, quiet)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'todos', filter }, quiet)
      .subscribe();
    // Beim Öffnen und beim Verlassen: danach steht das Widget auf dem Startbildschirm vor einem
    const sub = AppState.addEventListener('change', quiet);
    return () => {
      alive = false;
      refresh = async () => {};
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [ready, signedIn, householdId, meId, shared]);
}
