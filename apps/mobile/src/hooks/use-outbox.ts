import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { dropExpired, enqueue, isAlreadyDone, isNetworkError, parseQueue, type QueuedCompletion } from '@/lib/outbox';
import { authStorage } from '@/lib/storage';
import { supabase } from '@/lib/supabase';

const KEY = 'haushaltsapp.outbox.v1';
let queue: QueuedCompletion[] = dropExpired(parseQueue(authStorage?.getItem(KEY)));
const listeners = new Set<() => void>();
let flushing = false;

function save(next: QueuedCompletion[]) {
  queue = next;
  authStorage?.setItem(KEY, JSON.stringify(next));
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function queueCompletion(item: Omit<QueuedCompletion, 'queuedAt'>) {
  save(enqueue(queue, { ...item, queuedAt: new Date().toISOString() }));
}

/** Schickt wartende Erledigungen. Gibt zurück, wie viele angekommen sind. */
export async function flushOutbox(): Promise<number> {
  if (flushing || queue.length === 0) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const item of dropExpired(queue)) {
      const { error } = await supabase.rpc('complete_task_once', {
        p_task_id: item.taskId,
        p_seen_due: item.seenDue,
        p_member_id: item.memberId,
      });
      if (error && isNetworkError(error)) break; // weiterhin offline
      // Erfolg, "schon erledigt" (zählt für die erste Person) oder anderer Fehler: aus der Warteschlange
      if (!error || isAlreadyDone(error)) sent += error ? 0 : 1;
      save(queue.filter((q) => q.taskId !== item.taskId));
    }
    save(dropExpired(queue));
  } finally {
    flushing = false;
  }
  return sent;
}

/** Aufgaben-IDs, die offline abgehakt wurden und noch gesendet werden. */
export function usePendingTaskIds(): Set<string> {
  const q = useSyncExternalStore(subscribe, () => queue, () => queue);
  return new Set(q.map((x) => x.taskId));
}

/** Versucht beim Start, beim Zurückkehren in die App und alle 30 Sekunden nachzuschicken. */
export function useOutboxSync(onSent?: () => void) {
  useEffect(() => {
    const run = () => flushOutbox().then((n) => n > 0 && onSent?.());
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    const timer = setInterval(run, 30_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [onSent]);
}
