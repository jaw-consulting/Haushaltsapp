/**
 * S6: Kurz offline abhaken. Abhaken ohne Verbindung landet in einer kleinen Warteschlange auf dem Gerät
 * und wird nachgeschickt, sobald wieder Verbindung besteht. Längere Offline-Nutzung ist nicht Teil der V1.
 */
export type QueuedCompletion = {
  taskId: string;
  title: string;
  seenDue: string | null;
  memberId: string | null;
  queuedAt: string;
};

/** Einträge, die älter sind, werden verworfen (keine längere Offline-Nutzung). */
export const MAX_AGE_HOURS = 48;

export function isNetworkError(error: unknown): boolean {
  const e = error as { message?: string; name?: string } | null;
  const msg = `${e?.name ?? ''} ${e?.message ?? ''}`;
  return /Network request failed|Failed to fetch|NetworkError|Load failed|fetch failed|timed? ?out/i.test(msg);
}

export function isAlreadyDone(error: unknown): boolean {
  const e = error as { message?: string; hint?: string } | null;
  return e?.hint === 'already_done' || /^Schon erledigt von /.test(e?.message ?? '');
}

/** Fügt hinzu; dieselbe Aufgabe steht höchstens einmal drin. */
export function enqueue(queue: QueuedCompletion[], item: QueuedCompletion): QueuedCompletion[] {
  return [...queue.filter((q) => q.taskId !== item.taskId), item];
}

export function dropExpired(queue: QueuedCompletion[], now: Date = new Date()): QueuedCompletion[] {
  const limit = now.getTime() - MAX_AGE_HOURS * 3_600_000;
  return queue.filter((q) => new Date(q.queuedAt).getTime() >= limit);
}

export function parseQueue(raw: string | null | undefined): QueuedCompletion[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data.filter((q) => q && typeof q.taskId === 'string') : [];
  } catch {
    return [];
  }
}
