// Kleiner Stripe-Zugang ohne SDK (Web-Verkauf, spec Verkaufsplan «Web-Verkauf»).
// STRIPE_API_BASE erlaubt Tests gegen einen nachgebauten Stripe.

export type StripeCall = (method: 'GET' | 'POST' | 'DELETE', path: string, params?: Record<string, string>) => Promise<any>;

/** Formular-Kodierung wie Stripe sie erwartet: a[b][c]=x */
export function formEncode(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

export function stripeClient(secret: string, base = 'https://api.stripe.com', fetcher: typeof fetch = fetch): StripeCall {
  return async (method, path, params = {}) => {
    const query = method === 'GET' && Object.keys(params).length ? `?${formEncode(params)}` : '';
    const res = await fetcher(`${base}${path}${query}`, {
      method,
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: method === 'GET' ? undefined : formEncode(params),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Stripe ${res.status}: ${body?.error?.message ?? 'Fehler'}`);
    return body;
  };
}

export function stripeFromEnv(): StripeCall | null {
  const key = Deno.env.get('STRIPE_SECRET_KEY');
  return key ? stripeClient(key, Deno.env.get('STRIPE_API_BASE') ?? undefined) : null;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Prüft die Signatur einer Stripe-Meldung (Header Stripe-Signature: t=…,v1=…), höchstens 5 Minuten alt. */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000)): Promise<boolean> {
  if (!header) return false;
  const parts = header.split(',').map((p) => p.split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(nowSec - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)));
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}

function timingSafeEqual(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Für Tests: Header so bauen, wie Stripe ihn schickt. */
export async function signStripePayload(payload: string, secret: string, t = Math.floor(Date.now() / 1000)): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `t=${t},v1=${hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)))}`;
}
