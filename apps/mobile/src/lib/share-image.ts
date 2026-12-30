import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Bild (PNG als Base64 aus react-native-svg) im Cache ablegen und das Teilen-Menü öffnen. */
export async function sharePng(fileName: string, base64: string, _svg: string): Promise<'shared' | 'downloaded'> {
  const bin = globalThis.atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: fileName, UTI: 'public.png' });
  return 'shared';
}
