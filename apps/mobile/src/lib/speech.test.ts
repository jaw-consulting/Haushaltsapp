import { beforeEach, expect, it, vi } from 'vitest';

type Listener = (e: unknown) => void;
const native = vi.hoisted(() => ({
  granted: true,
  services: [] as string[],
  starts: [] as { lang: string }[],
  onStart: (() => {}) as (n: number) => void,
  on: {} as Record<string, Set<Listener>>,
}));
const emit = (name: string, e: unknown = null) => [...(native.on[name] ?? [])].forEach((f) => f(e));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    addListener: (name: string, f: Listener) => {
      (native.on[name] ??= new Set()).add(f);
      return { remove: () => native.on[name].delete(f) };
    },
    requestPermissionsAsync: async () => ({ granted: native.granted }),
    getSpeechRecognitionServices: () => native.services,
    getDefaultRecognitionService: () => ({ packageName: 'x' }),
    isRecognitionAvailable: () => true,
    start: (o: { lang: string }) => native.onStart(native.starts.push(o)),
    stop: () => {},
    abort: () => {},
  },
}));

import { listen } from './speech';

const fail = (error: string) => (emit('error', { error }), emit('end'));
const say = (transcript: string, isFinal: boolean) => emit('result', { isFinal, results: [{ transcript }] });

async function run(onStart: (n: number) => void) {
  native.onStart = onStart;
  const ends: unknown[][] = [];
  const texts: string[] = [];
  const session = listen('de-CH', { onText: (t) => texts.push(t), onEnd: (...a) => ends.push(a) });
  await vi.advanceTimersByTimeAsync(1);
  return { ends, texts, session };
}
const listeners = () => Object.values(native.on).reduce((n, s) => n + s.size, 0);

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(native, { granted: true, services: [], starts: [], on: {} });
});

it('schreibt mit und meldet den fertigen Satz einmal', async () => {
  const { ends, texts } = await run(() => (say('Bad', false), say('Bad putzen', true), emit('end')));
  expect(texts).toEqual(['Bad', 'Bad putzen']);
  expect(ends).toEqual([['done', 'Bad putzen']]);
  expect(listeners()).toBe(0);
});

it('nimmt den nächsten Dienst oder die nächste Region, wenn einer die Sprache nicht kann', async () => {
  const { ends } = await run((n) => (n === 1 ? fail('language-not-supported') : (say('Milch kaufen', true), emit('end'))));
  expect(native.starts.map((s) => s.lang)).toEqual(['de-CH', 'de-DE']);
  expect(ends).toEqual([['done', 'Milch kaufen']]);
});

it('gibt am Schluss den Grund an und probiert bei Stille nicht weiter', async () => {
  expect((await run(() => fail('service-not-allowed'))).ends).toEqual([['unavailable', '']]);
  native.starts = [];
  expect((await run(() => fail('no-speech'))).ends).toEqual([['silent', '']]);
  expect(native.starts).toHaveLength(1);
});

it('ohne Erlaubnis startet nichts', async () => {
  native.granted = false;
  const { ends } = await run(() => {});
  expect(ends).toEqual([['blocked', '']]);
  expect(native.starts).toEqual([]);
});

it('hängt nicht, wenn der Dienst schweigt, und Abbrechen meldet nichts', async () => {
  const a = await run(() => say('Müll raus', false));
  await vi.advanceTimersByTimeAsync(7000);
  expect(a.ends).toEqual([['done', 'Müll raus']]);
  const b = await run(() => {});
  b.session.cancel();
  await vi.advanceTimersByTimeAsync(20000);
  expect(b.ends).toEqual([]);
  expect(listeners()).toBe(0);
});
