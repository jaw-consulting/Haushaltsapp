import { extractTextFromImage, isSupported } from 'expo-text-extractor';

import { parseReceipt, type ReceiptGuess } from './kasse';

/** K2 (Plus): Beleg auf dem Gerät lesen (Apple Vision / Google ML Kit). Im Browser nicht verfügbar. */
export const canScanReceipts = isSupported;

export async function scanReceipt(uri: string): Promise<ReceiptGuess | null> {
  if (!isSupported) return null;
  try {
    const lines = await extractTextFromImage(uri);
    return parseReceipt(lines.join('\n'));
  } catch {
    return null;
  }
}
