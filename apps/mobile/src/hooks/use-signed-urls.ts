import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';

/** Signierte Adressen für mehrere Dateien im privaten Bucket auf einmal (1 Stunde gültig), Schlüssel = Pfad. */
export function useSignedUrls(paths: string[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = paths.join('|');
  useEffect(() => {
    const list = key ? key.split('|') : [];
    if (list.length === 0) return;
    let alive = true;
    supabase.storage
      .from('attachments')
      .createSignedUrls(list, 3600)
      .then(({ data }) => {
        if (!alive || !data) return;
        const next: Record<string, string> = {};
        for (const d of data) if (d.path && d.signedUrl) next[d.path] = d.signedUrl;
        setUrls(next);
      });
    return () => {
      alive = false;
    };
  }, [key]);
  return urls;
}
