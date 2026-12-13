import { describe, expect, it } from 'vitest';

import { dropExpired, enqueue, isAlreadyDone, isNetworkError, parseQueue, type QueuedCompletion } from './outbox';

const item = (taskId: string, queuedAt = '2026-12-05T10:00:00Z'): QueuedCompletion => ({
  taskId,
  title: 'Abfall',
  seenDue: '2026-12-05',
  memberId: null,
  queuedAt,
});

describe('outbox', () => {
  it('erkennt Netzwerkfehler', () => {
    expect(isNetworkError(new TypeError('Network request failed'))).toBe(true);
    expect(isNetworkError({ message: 'TypeError: Failed to fetch' })).toBe(true);
    expect(isNetworkError({ message: 'Schon erledigt von Ida.' })).toBe(false);
  });

  it('erkennt "schon erledigt"', () => {
    expect(isAlreadyDone({ message: 'Schon erledigt von Ida.', hint: 'already_done' })).toBe(true);
    expect(isAlreadyDone({ message: 'Aufgabe nicht gefunden.' })).toBe(false);
  });

  it('nimmt dieselbe Aufgabe nur einmal auf', () => {
    const q = enqueue(enqueue([], item('a')), item('a', '2026-12-05T11:00:00Z'));
    expect(q).toHaveLength(1);
    expect(q[0].queuedAt).toBe('2026-12-05T11:00:00Z');
  });

  it('verwirft alte Einträge', () => {
    const q = [item('a', '2026-12-01T10:00:00Z'), item('b', '2026-12-05T09:00:00Z')];
    expect(dropExpired(q, new Date('2026-12-05T10:00:00Z')).map((x) => x.taskId)).toEqual(['b']);
  });

  it('liest kaputte Daten als leer', () => {
    expect(parseQueue('nicht json')).toEqual([]);
    expect(parseQueue('{"a":1}')).toEqual([]);
    expect(parseQueue(JSON.stringify([item('a')]))).toHaveLength(1);
  });
});
