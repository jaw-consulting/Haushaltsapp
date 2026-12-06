import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/** Speichert Text als Datei im Cache und öffnet das Teilen-Menü (Mail, Dateien, AirDrop …). */
export async function shareText(fileName: string, text: string, mimeType: string) {
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: fileName,
    UTI: mimeType === 'text/csv' ? 'public.comma-separated-values-text' : undefined,
  });
}

/** Erstellt aus HTML ein PDF und öffnet das Teilen-Menü. */
export async function sharePdf(fileName: string, html: string) {
  const { uri } = await Print.printToFileAsync({ html });
  const target = new File(Paths.cache, fileName);
  if (target.exists) target.delete();
  new File(uri).move(target);
  await Sharing.shareAsync(target.uri, { mimeType: 'application/pdf', dialogTitle: fileName, UTI: 'com.adobe.pdf' });
}
