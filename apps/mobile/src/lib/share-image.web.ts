/** Web: SVG auf eine Leinwand zeichnen, als PNG teilen (Handy) oder herunterladen (Computer). */
export async function svgToPngBlob(svg: string, width: number, height: number): Promise<Blob> {
  const img = new Image();
  img.decoding = 'sync';
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Bild lässt sich nicht zeichnen'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Kein Bild'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function sharePng(fileName: string, _base64: string, svg: string, width = 1080, height = 1350): Promise<'shared' | 'downloaded'> {
  const blob = await svgToPngBlob(svg, width, height);
  const file = new File([blob], fileName, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'downloaded';
}
