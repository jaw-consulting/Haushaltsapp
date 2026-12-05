import { useCallback, useState } from 'react';
import { tr } from '@/i18n';

import { queueCompletion } from '@/hooks/use-outbox';
import { friendlyError } from '@/lib/errors';
import { isAlreadyDone, isNetworkError } from '@/lib/outbox';
import { supabase, type Task } from '@/lib/supabase';

/**
 * Abhaken mit einem Tipp plus "Rückgängig" in der Meldung.
 * S5: Die App schickt die gesehene Fälligkeit mit; hat jemand anderes schon abgehakt, kommt "Schon erledigt von …".
 * S6: Ohne Verbindung wird das Abhaken vorgemerkt und nachgeschickt.
 */
export function useComplete(onChanged?: () => void | Promise<void>) {
  const [toast, setToast] = useState<{ message: string; completionId?: string } | null>(null);

  const complete = useCallback(
    async (task: Task, memberId?: string) => {
      const args = { p_task_id: task.id, p_seen_due: task.due_on, p_member_id: memberId ?? null };
      const { data, error } = await supabase.rpc('complete_task_once', args);
      if (error && isNetworkError(error)) {
        queueCompletion({ taskId: task.id, title: task.title, seenDue: task.due_on, memberId: memberId ?? null });
        setToast({ message: tr('«{0}» erledigt. Wird gesendet, sobald du online bist.', task.title) });
        return;
      }
      if (error) {
        setToast({ message: friendlyError(error) });
        if (isAlreadyDone(error)) onChanged?.();
        return;
      }
      setToast({ message: tr('«{0}» erledigt', task.title), completionId: data as string });
      await onChanged?.();
    },
    [onChanged],
  );

  const undo = useCallback(async () => {
    if (!toast?.completionId) return;
    const { error } = await supabase.rpc('undo_completion', { p_completion_id: toast.completionId });
    setToast(error ? { message: friendlyError(error) } : null);
    onChanged?.();
  }, [toast, onChanged]);

  const hide = useCallback(() => setToast(null), []);
  return { complete, undo, toast, hide };
}
