import { beforeEach, describe, expect, it } from 'vitest';

import { clearDraft, draftHasContent, readDraft, resumeAfterCamera, writeDraft } from './expense-draft';

const mem = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: () => null,
  length: 0,
} as Storage;

const base = {
  amountText: '47.85',
  title: 'Einkauf',
  category: 'groceries',
  spentOn: '2026-12-20',
  paidBy: 'kasse',
  forWhom: ['a', 'b'],
  mode: 'equal',
  values: {},
  shop: 'Migros',
  householdId: 'h1',
};

describe('Entwurf der Ausgabe', () => {
  beforeEach(() => mem.clear());

  it('bleibt 2 Stunden und nur für denselben Haushalt', () => {
    writeDraft(base, 1000);
    expect(readDraft('h1', 1000 + 60_000)?.shop).toBe('Migros');
    expect(readDraft('h2', 1000)).toBeNull();
    expect(readDraft('h1', 1000 + 3 * 60 * 60 * 1000)).toBeNull();
    clearDraft();
    expect(readDraft('h1', 1000)).toBeNull();
  });

  it('öffnet das Formular nach einem Neustart während der Kamera genau einmal', () => {
    writeDraft({ ...base, cameraAt: 5000 }, 5000);
    expect(resumeAfterCamera('h1', 6000)).toBe(true);
    expect(resumeAfterCamera('h1', 7000)).toBe(false);
    expect(readDraft('h1', 7000)?.amountText).toBe('47.85');
  });

  it('nicht mehr, wenn die Kamera lange her ist', () => {
    writeDraft({ ...base, cameraAt: 0 }, 20 * 60 * 1000);
    expect(resumeAfterCamera('h1', 20 * 60 * 1000)).toBe(false);
  });

  it('leere Formulare lohnen sich nicht', () => {
    expect(draftHasContent({ amountText: ' ', shop: '' })).toBe(false);
    expect(draftHasContent({ amountText: '', shop: 'Coop' })).toBe(true);
  });
});
