import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

export type PickedFile = { uri: string; name: string; mime: string; size: number };

const toFile = (a: ImagePicker.ImagePickerAsset, fallbackName: string): PickedFile => ({
  uri: a.uri,
  name: a.fileName ?? fallbackName,
  mime: a.mimeType ?? 'image/jpeg',
  size: a.fileSize ?? 0,
});

/** Native: Kamera des Geräts. Im Browser gilt camera.web.ts (Kamera direkt in der App). */
export async function capturePhoto(): Promise<PickedFile | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;
  const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 });
  if (r.canceled || !r.assets[0]) return null;
  return toFile(r.assets[0], 'Foto.jpg');
}

/** Native: Bilder kommen von der Kamera schon verkleinert (quality 0.6). */
export async function shrinkImage(file: PickedFile): Promise<PickedFile> {
  return file;
}

/**
 * Android beendet die App manchmal, während die Kamera offen ist. Beim nächsten Start liefert
 * diese Funktion das Foto nach, damit es nicht verloren geht.
 */
export async function pendingPhoto(): Promise<PickedFile | null> {
  if (Platform.OS !== 'android') return null;
  try {
    const r = await ImagePicker.getPendingResultAsync();
    if (!r || !('assets' in r) || r.canceled || !r.assets?.[0]) return null;
    return toFile(r.assets[0], 'Foto.jpg');
  } catch {
    return null;
  }
}
