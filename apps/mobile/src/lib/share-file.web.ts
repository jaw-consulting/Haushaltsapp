/** Web: Datei direkt herunterladen. */
import { tr } from '../i18n';
export async function shareText(fileName: string, text: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Web: Druckdialog des Browsers öffnen, dort "Als PDF sichern". */
export async function sharePdf(_fileName: string, html: string) {
  const w = window.open('', '_blank');
  if (!w) throw new Error(tr('Pop-up blockiert. Bitte Pop-ups für diese Seite erlauben.'));
  w.document.write(html);
  w.document.close();
  w.focus();
  w.print();
}
