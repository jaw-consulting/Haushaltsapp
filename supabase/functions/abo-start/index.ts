// Edge Function «abo-start»: öffnet die Bezahlseite von Stripe für Ultra (später Plus).
// Prüft Anmeldung und Haushalt, lehnt ein zweites laufendes Abo ab. Freigeschaltet wird erst durch stripe-webhook.
// Ohne STRIPE_SECRET_KEY antwortet sie «noch nicht verfügbar» (Verkauf noch nicht gestartet).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { ALIVE, checkoutParams, priceId, type Billing, type Product } from '../_shared/abo.ts';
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
  const product: Product = body.product === 'plus' ? 'plus' : 'ultra';
  const billing: Billing = body.billing === 'year' ? 'year' : 'month';
  const price = priceId((k) => Deno.env.get(k), product, billing);
  if (!price) return json({ error: 'Dieses Abo gibt es noch nicht.' }, 400);

  const { data: me } = await admin
    .from('members')
    .select('id, household_id')
    .eq('household_id', body.household_id ?? '')
    .eq('user_id', auth.user.id)
    .maybeSingle();
  if (!me) return json({ error: 'Kein Zugriff.' }, 403);

  const { count } = await admin
    .from('household_subscriptions')
    .select('id', { count: 'exact', head: true })
    .eq('household_id', me.household_id)
    .in('status', ALIVE);
  if ((count ?? 0) > 0) return json({ error: 'Euer Haushalt hat schon ein Abo.' }, 409);

  const session = await stripe(
    'POST',
    '/v1/checkout/sessions',
    checkoutParams({
      price,
      householdId: me.household_id,
      memberId: me.id,
      product,
      billing,
      email: auth.user.email,
      appUrl: Deno.env.get('APP_URL') ?? 'https://haushaltsapp-jaw.netlify.app',
      locale: ['de', 'fr', 'en'].includes(body.locale) ? body.locale : 'auto',
    }),
  );
  return json({ url: session.url });
});
