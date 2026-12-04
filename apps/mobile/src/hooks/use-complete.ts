import { useCallback, useState } from 'react';

import { friendlyError } from '@/lib/errors';
import { supabase, type Task } from '@/lib/supabase';

/** Abhaken mit einem Tipp plus "Rückgängig" in der Meldung. */
export function useComplete(onChanged?: () => void) {
  const [toast, setToast] = useState<{ message: string; completionId?: string } | null>(null);

  const complete = useCallback(
    async (task: Task, memberId?: string) => {
      const { data, error } = await supabase.rpc('complete_task', { p_task_id: task.id, p_member_id: memberId ?? null });
      if (error) {
        setToast({ message: friendlyError(error) });
        return;
      }
      setToast({ message: `«${task.title}» erledigt`, completionId: data as string });
      onChanged?.();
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
