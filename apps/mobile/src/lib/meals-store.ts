import { splitNew } from './shopping';
import { supabase } from './supabase';

/** Zutaten auf die Haupt-Einkaufsliste («Im Laden»). Was schon offen draufsteht, kommt nicht doppelt. */
export async function addToShopping(householdId: string, memberId: string, titles: string[]): Promise<{ added: string[]; dup: string[] }> {
  const open = await supabase.from('shopping_items').select('title').eq('household_id', householdId).is('checked_at', null).is('list_id', null).eq('online', false);
  if (open.error) throw open.error;
  const { add, dup } = splitNew(titles, open.data as { title: string }[]);
  if (add.length) {
    const { error } = await supabase.from('shopping_items').insert(add.map((title) => ({ household_id: householdId, list_id: null, title: title.slice(0, 80), created_by: memberId })));
    if (error) throw error;
  }
  return { added: add, dup };
}
