// Edge Function «abo-verwalten»: öffnet die Abo-Verwaltung von Stripe (Zahlungsmittel, Rechnungen, Wechsel, Kündigen).
// Nur für die Person, die bezahlt.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { ALIVE } from '../_shared/abo.ts';
import { stripeFromEnv } from '../_shared/stripe.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Nur POST' }, 405);
  const stripe = stripeFromEnv();
  if (!stripe) return json({ error: 'Der Kauf ist noch nicht verfügbar.' }, 503);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = await admin.auth.getUser(jwt);
  if (!auth?.user) return json({ error: 'Nicht angemeldet.' }, 401);
  const body = await req.json().catch(() => ({}));

  const { data: me } = await admin
    .from('members')
    .select('id, household_id')
    .eq('household_id', body.household_id ?? '')
    .eq('user_id', auth.user.id)
    .maybeSingle();
  if (!me) return json({ error: 'Kein Zugriff.' }, 403);

  const { data: sub } = await admin
    .from('household_subscriptions')
    .select('stripe_customer_id')
    .eq('household_id', me.household_id)
    .eq('member_id', me.id)
    .in('status', ALIVE)
    .maybeSingle();
  if (!sub) return json({ error: 'Das Abo verwaltet die Person, die bezahlt.' }, 403);

  const portal = await stripe('POST', '/v1/billing_portal/sessions', {
    customer: sub.stripe_customer_id,
    return_url: `${Deno.env.get('APP_URL') ?? 'https://haushaltsapp-jaw.netlify.app'}/abo`,
  });
  return json({ url: portal.url });
});
