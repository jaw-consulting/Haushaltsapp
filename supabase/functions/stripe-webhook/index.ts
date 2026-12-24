// Edge Function «stripe-webhook»: nimmt Meldungen von Stripe an, prüft die Signatur, holt den aktuellen Stand
// und schaltet über apply_subscription frei oder ab. Ohne JWT-Prüfung deployen (Stripe hat kein Supabase-Login).
import { createClient } from 'npm:@supabase/supabase-js@2';

import { handleEvent, type SubState } from '../_shared/abo.ts';
import { stripeFromEnv, verifyStripeSignature } from '../_shared/stripe.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function apply(s: SubState): Promise<string> {
  const { data, error } = await admin.rpc('apply_subscription', {
    p_household_id: s.household_id,
    p_member_id: s.member_id,
    p_product: s.product,
    p_billing: s.billing,
    p_customer: s.customer,
    p_subscription: s.subscription,
    p_status: s.status,
    p_period_end: s.period_end,
    p_cancel_at_period_end: s.cancel_at_period_end,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

Deno.serve(async (req) => {
  const stripe = stripeFromEnv();
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!stripe || !secret) return new Response('Nicht eingerichtet', { status: 503 });
  const payload = await req.text();
  if (!(await verifyStripeSignature(payload, req.headers.get('Stripe-Signature'), secret))) {
    return new Response('Signatur ungültig', { status: 400 });
  }
  try {
    const result = await handleEvent(JSON.parse(payload), stripe, apply);
    return Response.json({ result });
  } catch (e) {
    // 500: Stripe schickt die Meldung später nochmals
    console.error('stripe-webhook', (e as Error).message);
    return new Response('Fehler', { status: 500 });
  }
});
