// Ablauf Web-Abo (Ultra, später Plus) unabhängig von Supabase und Stripe, damit er mit Nachbauten testbar ist.
import type { StripeCall } from './stripe.ts';

export type Product = 'ultra' | 'plus';
export type Billing = 'month' | 'year';
export const ALIVE = ['active', 'trialing', 'past_due', 'incomplete'];

/** Preis-IDs aus der Umgebung: STRIPE_PRICE_ULTRA_MONTH, STRIPE_PRICE_ULTRA_YEAR, STRIPE_PRICE_PLUS_MONTH, STRIPE_PRICE_PLUS_YEAR */
export function priceId(env: (k: string) => string | undefined, product: Product, billing: Billing): string | null {
  return env(`STRIPE_PRICE_${product.toUpperCase()}_${billing.toUpperCase()}`) ?? null;
}

export type SubState = {
  household_id: string | null;
  member_id: string | null;
  product: Product;
  billing: Billing;
  customer: string;
  subscription: string;
  status: string;
  period_end: string | null;
  cancel_at_period_end: boolean;
};

/** Stripe-Abo in unseren Stand. Neuere Stripe-Versionen führen das Laufzeitende am Abo-Posten statt am Abo. */
export function subState(sub: any): SubState {
  const item = sub.items?.data?.[0];
  const end = sub.current_period_end ?? item?.current_period_end ?? null;
  const md = sub.metadata ?? {};
  return {
    household_id: md.household_id || null,
    member_id: md.member_id || null,
    product: md.product === 'plus' ? 'plus' : 'ultra',
    billing: (item?.price?.recurring?.interval ?? md.billing) === 'year' ? 'year' : 'month',
    customer: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id,
    subscription: sub.id,
    status: sub.status,
    period_end: end ? new Date(end * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end || !!sub.cancel_at,
  };
}

/** Zu welchem Abo gehört die Meldung? */
export function subscriptionIdOf(event: any): string | null {
  const o = event?.data?.object ?? {};
  if (event.type?.startsWith('customer.subscription.')) return o.id ?? null;
  if (event.type === 'checkout.session.completed') return typeof o.subscription === 'string' ? o.subscription : o.subscription?.id ?? null;
  if (event.type?.startsWith('invoice.')) {
    return o.subscription ?? o.parent?.subscription_details?.subscription ?? null;
  }
  return null;
}

export const HANDLED = [
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_failed',
  'charge.refunded',
  'charge.dispute.created',
];

export type ApplyFn = (s: SubState) => Promise<string>;

/**
 * Eine Stripe-Meldung verarbeiten. Regel: nie dem Inhalt der Meldung trauen, immer den aktuellen Stand bei Stripe holen.
 * Doppelte oder vertauschte Meldungen schaden so nicht.
 */
export async function handleEvent(event: any, stripe: StripeCall, apply: ApplyFn): Promise<string> {
  if (!HANDLED.includes(event?.type)) return 'ignored';

  let subId = subscriptionIdOf(event);
  // Erstattung oder Rückbuchung: Abo sofort beenden, damit nicht weiter abgebucht wird
  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    const charge = event.data.object;
    const chargeId = event.type === 'charge.dispute.created' ? charge.charge : charge.id;
    if (event.type === 'charge.refunded' && !charge.refunded) return 'partial_refund';
    const full = chargeId ? await stripe('GET', `/v1/charges/${chargeId}`, { 'expand[]': 'invoice' }) : null;
    const inv = full?.invoice;
    subId = inv?.subscription ?? inv?.parent?.subscription_details?.subscription ?? null;
    if (!subId) return 'no_subscription';
    const current = await stripe('GET', `/v1/subscriptions/${subId}`);
    if (ALIVE.includes(current.status)) await stripe('DELETE', `/v1/subscriptions/${subId}`);
  }
  if (!subId) return 'no_subscription';

  const sub = await stripe('GET', `/v1/subscriptions/${subId}`);
  const state = subState(sub);
  const result = await apply(state);
  if (result === 'duplicate') {
    // Zwei Personen haben gleichzeitig gekauft: das zweite Abo sofort beenden und die Zahlung erstatten
    await stripe('DELETE', `/v1/subscriptions/${subId}`);
    const invId = typeof sub.latest_invoice === 'string' ? sub.latest_invoice : sub.latest_invoice?.id;
    if (invId) {
      const inv = await stripe('GET', `/v1/invoices/${invId}`, { 'expand[]': 'payments' });
      const pi = inv.payment_intent ?? inv.payments?.data?.[0]?.payment?.payment_intent;
      if (pi && inv.amount_paid > 0) await stripe('POST', '/v1/refunds', { payment_intent: typeof pi === 'string' ? pi : pi.id });
    }
  }
  return result;
}

/** Kündigungsaufträge aus der Datenbank (Haushalt oder zahlende Person gelöscht) bei Stripe ausführen. */
export async function runCancelRequest(stripe: StripeCall, subscription: string, request: 'now' | 'period_end'): Promise<void> {
  const current = await stripe('GET', `/v1/subscriptions/${subscription}`);
  if (!ALIVE.includes(current.status)) return;
  if (request === 'now') await stripe('DELETE', `/v1/subscriptions/${subscription}`);
  else await stripe('POST', `/v1/subscriptions/${subscription}`, { cancel_at_period_end: 'true' });
}

/** Parameter für die Bezahlseite (Checkout, Abo). */
export function checkoutParams(o: {
  price: string;
  householdId: string;
  memberId: string;
  product: Product;
  billing: Billing;
  email?: string | null;
  appUrl: string;
  locale?: string;
}): Record<string, string> {
  const md = { household_id: o.householdId, member_id: o.memberId, product: o.product, billing: o.billing };
  const p: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][price]': o.price,
    'line_items[0][quantity]': '1',
    client_reference_id: o.householdId,
    success_url: `${o.appUrl}/abo?kauf=ok`,
    cancel_url: `${o.appUrl}/abo?kauf=abbruch`,
    locale: o.locale ?? 'auto',
    allow_promotion_codes: 'false',
  };
  for (const [k, v] of Object.entries(md)) {
    p[`metadata[${k}]`] = v;
    p[`subscription_data[metadata][${k}]`] = v;
  }
  if (o.email) p.customer_email = o.email;
  return p;
}
