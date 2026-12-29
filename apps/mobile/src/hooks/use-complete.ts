import { useCallback, useState } from 'react';
import { tr } from '@/i18n';

import { queueCompletion } from '@/hooks/use-outbox';
import { friendlyError } from '@/lib/errors';
import { isAlreadyDone, isNetworkError } from '@/lib/outbox';
import { supabase, type Task } from '@/lib/supabase';

type ToastState = {
  message: string;
  /** Abgehakt: Rückgängig nimmt den Eintrag zurück, "Zusammen gemacht" gibt der anderen Person auch die Gutschrift */
  completionId?: string;
  sharable?: boolean;
  /** Runde 19 W7: Wer bei einem gemeinsamen Ämtli dabei ist (auch Kinder), und wer schon als Helfer eingetragen ist */
  team?: string[];
  /** Runde 20 E66: Titel, damit ein Kind als Mithelfer einen Stern «für …» bekommt */
  title?: string;
  helped?: string[];
  /** L1: Gelöscht (ganz) oder übersprungen (nur dieses Mal) */
  deleted?: { taskId: string; prevDue?: string | null; mode: 'all' | 'once' };
};

/**
 * Abhaken mit einem Tipp plus "Rückgängig" in der Meldung.
 * S5: Die App schickt die gesehene Fälligkeit mit; hat jemand anderes schon abgehakt, kommt "Schon erledigt von …".
 * S6: Ohne Verbindung wird das Abhaken vorgemerkt und nachgeschickt.
 * L1: Löschen ohne Rückfrage, dafür 5 Sekunden "Rückgängig". L2: "Zusammen gemacht".
 */
export function useComplete(onChanged?: () => void | Promise<void>) {
  const [toast, setToast] = useState<ToastState | null>(null);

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
      const cheers = [tr('Super! 🎉'), tr('Stark! 💪'), tr('Toll gemacht! ✨'), tr('Bravo! 🙌')];
      setToast({ message: `${tr('«{0}» erledigt', task.title)}. ${cheers[task.title.length % cheers.length]}`, completionId: data as string, sharable: !memberId, title: task.title, team: task.assignment === 'all' && task.rotation_ids?.length ? task.rotation_ids : undefined });
      await onChanged?.();
    },
    [onChanged],
  );

  const remove = useCallback(
    async (task: Task, mode: 'all' | 'once') => {
      if (mode === 'once') {
        const { data, error } = await supabase.rpc('skip_task', { p_task_id: task.id });
        if (error) return setToast({ message: friendlyError(error) });
        setToast({ message: tr('«{0}» diesmal ausgelassen', task.title), deleted: { taskId: task.id, prevDue: data as string, mode } });
      } else {
        const { error } = await supabase.from('tasks').update({ archived_at: new Date().toISOString() }).eq('id', task.id);
        if (error) return setToast({ message: friendlyError(error) });
        setToast({ message: tr('«{0}» gelöscht', task.title), deleted: { taskId: task.id, mode } });
      }
      await onChanged?.();
    },
    [onChanged],
  );

  /** L1: mehrere Ämtli auf einmal löschen (Mehrfachauswahl in "Zuhause"). */
  const removeMany = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      const { error } = await supabase.from('tasks').update({ archived_at: new Date().toISOString() }).in('id', ids);
      if (error) return setToast({ message: friendlyError(error) });
      setToast({ message: tr('{0} Ämtli gelöscht', ids.length), deleted: { taskId: ids.join(','), mode: 'all' } });
      await onChanged?.();
    },
    [onChanged],
  );

  const together = useCallback(
    async (partnerId: string, partnerName: string, kid = false) => {
      if (!toast?.completionId) return;
      const { error } = await supabase.rpc('share_completion', { p_completion_id: toast.completionId, p_partner_id: partnerId });
      // Runde 20 E66: Kinder zählen in Sternen, nicht in Gutschriften. Mithelfen gibt einen Stern (höchstens 3 pro Tag, wie geschenkte Sterne).
      let message = tr('Zusammen mit {0} gemacht. Beide bekommen die Gutschrift.', partnerName);
      if (!error && kid) {
        const star = await supabase.rpc('gift_star', { p_kid_id: partnerId, p_reason: toast.title ?? tr('Mitgeholfen') });
        message = star.error
          ? `${tr('Zusammen mit {0} gemacht.', partnerName)} ${friendlyError(star.error)}`
          : tr('Zusammen mit {0} gemacht. {0} bekommt einen Stern ⭐', partnerName);
      }
      setToast(
        error
          ? { message: friendlyError(error) }
          : {
              message,
              completionId: toast.completionId,
              // W7: bei mehreren Helfern bleiben die übrigen Knöpfe stehen
              sharable: true,
              title: toast.title,
              team: toast.team,
              helped: [...(toast.helped ?? []), partnerId],
            },
      );
      onChanged?.();
    },
    [toast, onChanged],
  );

  const undo = useCallback(async () => {
    if (toast?.deleted) {
      const d = toast.deleted;
      const ids = d.taskId.split(',');
      const { error } =
        d.mode === 'once'
          ? await supabase.from('tasks').update({ due_on: d.prevDue }).eq('id', d.taskId)
          : await supabase.from('tasks').update({ archived_at: null }).in('id', ids);
      setToast(error ? { message: friendlyError(error) } : null);
      onChanged?.();
      return;
    }
    if (!toast?.completionId) return;
    const { error } = await supabase.rpc('undo_completion', { p_completion_id: toast.completionId });
    setToast(error ? { message: friendlyError(error) } : null);
    onChanged?.();
  }, [toast, onChanged]);

  const hide = useCallback(() => setToast(null), []);
  return { complete, remove, removeMany, together, undo, toast, hide };
}
