/**
 * Web: Kamera direkt in der App (getUserMedia) statt der Kamera-App des Handys.
 *
 * Warum: Öffnet die Web-App die Kamera-App (input capture), braucht Android viel Speicher und
 * beendet dabei oft den Browser im Hintergrund. Nach dem Foto lädt die Seite neu, man landet auf
 * der Startseite und das Foto samt Formular ist weg. Mit der Kamera in der App verlässt man die
 * Seite nie. Nur wenn das nicht geht (keine Erlaubnis, keine Kamera), bleibt die Kamera-App.
 *
 * Fotos und gewählte Bilder werden vor dem Hochladen verkleinert (längste Seite 2000 px, JPEG),
 * damit ein Beleg rund 200–500 KB statt mehrere MB braucht.
 */
import { tr } from '@/i18n';

export type PickedFile = { uri: string; name: string; mime: string; size: number };

const MAX_SIDE = 2000;
const QUALITY = 0.75;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration>, text?: string) {
  const e = document.createElement(tag);
  Object.assign(e.style, style);
  if (text) e.textContent = text;
  return e;
}

function button(label: string, primary = false) {
  const b = el('button', {
    minHeight: '48px',
    padding: '0 18px',
    borderRadius: '24px',
    border: primary ? 'none' : '1px solid rgba(255,255,255,0.5)',
    background: primary ? '#FF7A59' : 'transparent',
    color: primary ? '#2A1A12' : '#fff',
    font: '600 16px system-ui, sans-serif',
    cursor: 'pointer',
  }, label);
  b.type = 'button';
  return b;
}

function canvasToFile(canvas: HTMLCanvasElement, name: string): Promise<PickedFile | null> {
  return new Promise((resolve) =>
    canvas.toBlob(
      (blob) => resolve(blob ? { uri: URL.createObjectURL(blob), name, mime: 'image/jpeg', size: blob.size } : null),
      'image/jpeg',
      QUALITY,
    ),
  );
}

function drawScaled(source: CanvasImageSource, w: number, h: number) {
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Bild verkleinern und als JPEG speichern. PDFs und nicht lesbare Bilder (z. B. HEIC) bleiben wie sie sind. */
export async function shrinkImage(file: PickedFile): Promise<PickedFile> {
  if (!file.mime.startsWith('image/') || file.mime === 'image/gif') return file;
  const img = new Image();
  img.src = file.uri;
  try {
    await img.decode();
  } catch {
    return file;
  }
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) return file;
  if (Math.max(w, h) <= MAX_SIDE && file.mime === 'image/jpeg' && file.size > 0 && file.size < 600_000) return file;
  const out = await canvasToFile(drawScaled(img, w, h), file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg');
  return out && (!file.size || out.size < file.size) ? out : file;
}

/** Kamera-App des Handys über ein Dateifeld. Muss direkt in einem Tipp aufgerufen werden. */
function systemCamera(resolve: (f: PickedFile | null) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.setAttribute('capture', 'environment');
  input.style.display = 'none';
  document.body.appendChild(input);
  const done = async () => {
    const f = input.files?.[0];
    input.remove();
    if (!f) return resolve(null);
    resolve(await shrinkImage({ uri: URL.createObjectURL(f), name: f.name || 'Foto.jpg', mime: f.type || 'image/jpeg', size: f.size }));
  };
  input.addEventListener('change', done, { once: true });
  input.addEventListener('cancel', () => {
    input.remove();
    resolve(null);
  }, { once: true });
  input.click();
}

/** Foto mit der Kamera in der App. null = abgebrochen. */
export function capturePhoto(): Promise<PickedFile | null> {
  return new Promise((resolve) => {
    let stream: MediaStream | null = null;
    let finished = false;

    const overlay = el('div', {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483000',
      background: '#000',
      display: 'flex',
      flexDirection: 'column',
    });
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-label', tr('Foto aufnehmen'));
    const stage = el('div', { flex: '1', position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' });
    const video = el('video', { width: '100%', height: '100%', objectFit: 'contain' });
    video.playsInline = true;
    video.muted = true;
    video.autoplay = true;
    const still = el('img', { width: '100%', height: '100%', objectFit: 'contain', display: 'none' });
    still.alt = tr('Aufgenommenes Foto');
    const message = el('p', { color: '#fff', font: '16px system-ui, sans-serif', textAlign: 'center', padding: '24px', maxWidth: '420px', display: 'none' });
    stage.append(video, still, message);

    const bar = el('div', {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '12px',
      padding: '16px 20px',
      paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
      background: '#000',
    });
    overlay.append(stage, bar);

    const cancel = button(tr('Abbrechen'));
    const shutter = el('button', {
      width: '76px',
      height: '76px',
      borderRadius: '50%',
      border: '5px solid rgba(255,255,255,0.6)',
      background: '#fff',
      backgroundClip: 'padding-box',
      cursor: 'pointer',
      flexShrink: '0',
    });
    shutter.type = 'button';
    shutter.setAttribute('aria-label', tr('Foto aufnehmen'));
    const systemBtn = button(tr('Kamera-App'));
    const retake = button(tr('Nochmals'));
    const use = button(tr('Foto verwenden'), true);

    let shot: PickedFile | null = null;

    function close(result: PickedFile | null) {
      if (finished) return;
      finished = true;
      stream?.getTracks().forEach((t) => t.stop());
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      if (shot && shot !== result) URL.revokeObjectURL(shot.uri);
      resolve(result);
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(null);
    document.addEventListener('keydown', onKey);

    function showLive() {
      if (shot) URL.revokeObjectURL(shot.uri);
      shot = null;
      still.style.display = 'none';
      video.style.display = 'block';
      bar.replaceChildren(cancel, shutter, systemBtn);
    }

    function showFallback(text: string) {
      stream?.getTracks().forEach((t) => t.stop());
      video.style.display = 'none';
      message.textContent = text;
      message.style.display = 'block';
      const open = button(tr('Kamera-App öffnen'), true);
      // Direkt im Tipp öffnen, sonst blockiert der Browser das Dateifeld
      open.onclick = () => {
        finished = true;
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        systemCamera(resolve);
      };
      bar.replaceChildren(cancel, open);
    }

    cancel.onclick = () => close(null);
    retake.onclick = showLive;
    use.onclick = () => close(shot);
    systemBtn.onclick = () => {
      finished = true;
      stream?.getTracks().forEach((t) => t.stop());
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      systemCamera(resolve);
    };
    shutter.onclick = async () => {
      if (!video.videoWidth) return;
      const file = await canvasToFile(drawScaled(video, video.videoWidth, video.videoHeight), 'Beleg.jpg');
      if (!file) return;
      shot = file;
      still.src = file.uri;
      still.style.display = 'block';
      video.style.display = 'none';
      bar.replaceChildren(retake, use);
    };

    bar.replaceChildren(cancel);
    document.body.appendChild(overlay);

    if (!navigator.mediaDevices?.getUserMedia) {
      showFallback(tr('Dieser Browser kann die Kamera nicht direkt in der App öffnen.'));
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } })
      .then((s) => {
        if (finished) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        video.srcObject = s;
        video.play().catch(() => {});
        showLive();
      })
      .catch((e: { name?: string }) => {
        if (finished) return;
        showFallback(
          e?.name === 'NotAllowedError'
            ? tr('Die App darf die Kamera nicht verwenden. Erlaube die Kamera in den Browser-Einstellungen oder nimm die Kamera-App.')
            : tr('Die Kamera liess sich nicht starten.'),
        );
      });
  });
}

/** Nur auf Android-Apps nötig. */
export async function pendingPhoto(): Promise<PickedFile | null> {
  return null;
}
