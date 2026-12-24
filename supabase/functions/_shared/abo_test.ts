// Tests mit nachgebautem Stripe: deno test supabase/functions/_shared/
import { assert, assertEquals } from 'jsr:@std/assert@1';

import { checkoutParams, handleEvent, runCancelRequest, subscriptionIdOf, subState, type SubState } from './abo.ts';
import { formEncode, signStripePayload, stripeClient, verifyStripeSignature, type StripeCall } from './stripe.ts';

/** Nachgebautes Stripe: hält Abos, Rechnungen, Zahlungen im Speicher und protokolliert Aufrufe. */
function fakeStripe() {
  const subs: Record<string, any> = {};
  const invoices: Record<string, any> = {};
  const charges: Record<string, any> = {};
  const calls: string[] = [];
  const call: StripeCall = async (method, path, params = {}) => {
    calls.push(`${method} ${path}${Object.keys(params).length && method !== 'GET' ? ' ' + formEncode(params) : ''}`);
    const [, , kind, id] = path.split('/');
    if (kind === 'subscriptions' && method === 'GET') return structuredClone(subs[id]);
    if (kind === 'subscriptions' && method === 'DELETE') return Object.assign(subs[id], { status: 'canceled' });
    if (kind === 'subscriptions' && method === 'POST') return Object.assign(subs[id], { cancel_at_period_end: params.cancel_at_period_end === 'true' });
    if (kind === 'invoices') return invoices[id];
    if (kind === 'charges') return { ...charges[id], invoice: invoices[charges[id].invoice] };
    if (kind === 'refunds') return { id: 're_1', status: 'succeeded' };
    throw new Error('unbekannt ' + path);
  };
  return { subs, invoices, charges, calls, call };
}

const END = 1798761600; // 2027-01-01
function sub(id: string, household: string, member: string, status = 'active', extra: Record<string, unknown> = {}) {
  return {
    id, status, customer: 'cus_' + member, cancel_at_period_end: false, latest_invoice: 'in_' + id,
    metadata: { household_id: household, member_id: member, product: 'ultra', billing: 'month' },
    items: { data: [{ current_period_end: END, price: { recurring: { interval: 'month' } } }] },
    ...extra,
  };
}

Deno.test('Signatur: echte Meldung ok, verändert oder alt abgelehnt', async () => {
  const body = JSON.stringify({ id: 'evt_1' });
  const h = await signStripePayload(body, 'whsec_test');
  assert(await verifyStripeSignature(body, h, 'whsec_test'));
  assert(!(await verifyStripeSignature(body + ' ', h, 'whsec_test')));
  assert(!(await verifyStripeSignature(body, h, 'whsec_anders')));
  assert(!(await verifyStripeSignature(body, await signStripePayload(body, 'whsec_test', 1000), 'whsec_test')));
  assert(!(await verifyStripeSignature(body, null, 'whsec_test')));
});

Deno.test('Stand: Laufzeitende am Abo-Posten (neue Stripe-Version) und am Abo (alte)', () => {
  assertEquals(subState(sub('sub_1', 'h', 'm')).period_end, '2027-01-01T00:00:00.000Z');
  assertEquals(subState({ ...sub('sub_1', 'h', 'm'), items: { data: [] }, current_period_end: END }).period_end, '2027-01-01T00:00:00.000Z');
  assertEquals(subscriptionIdOf({ type: 'invoice.paid', data: { object: { parent: { subscription_details: { subscription: 'sub_9' } } } } }), 'sub_9');
});

Deno.test('Kauf: Meldung wird nicht geglaubt, der Stand kommt von Stripe', async () => {
  const s = fakeStripe();
  s.subs.sub_1 = sub('sub_1', 'hh', 'mami');
  const applied: SubState[] = [];
  // Meldung behauptet «canceled», Stripe sagt «active»: es gilt Stripe
  const r = await handleEvent({ type: 'customer.subscription.updated', data: { object: { id: 'sub_1', status: 'canceled' } } }, s.call, async (x) => (applied.push(x), 'ok'));
  assertEquals(r, 'ok');
  assertEquals(applied[0].status, 'active');
  assertEquals(applied[0].household_id, 'hh');
  assertEquals(await handleEvent({ type: 'customer.created', data: { object: {} } }, s.call, async () => 'ok'), 'ignored');
});

Deno.test('Gleichzeitiger Kauf: zweites Abo wird beendet und erstattet', async () => {
  const s = fakeStripe();
  s.subs.sub_2 = sub('sub_2', 'hh', 'papi');
  s.invoices.in_sub_2 = { id: 'in_sub_2', amount_paid: 790, payment_intent: 'pi_2' };
  const r = await handleEvent({ type: 'checkout.session.completed', data: { object: { subscription: 'sub_2' } } }, s.call, async () => 'duplicate');
  assertEquals(r, 'duplicate');
  assertEquals(s.subs.sub_2.status, 'canceled');
  assert(s.calls.includes('POST /v1/refunds payment_intent=pi_2'));
});

Deno.test('Erstattung: Abo endet sofort, Teil-Erstattung nicht', async () => {
  const s = fakeStripe();
  s.subs.sub_3 = sub('sub_3', 'hh', 'mami');
  s.invoices.in_3 = { id: 'in_3', subscription: 'sub_3' };
  s.charges.ch_3 = { id: 'ch_3', invoice: 'in_3' };
  const applied: SubState[] = [];
  assertEquals(await handleEvent({ type: 'charge.refunded', data: { object: { id: 'ch_3', refunded: false } } }, s.call, async () => 'ok'), 'partial_refund');
  await handleEvent({ type: 'charge.refunded', data: { object: { id: 'ch_3', refunded: true } } }, s.call, async (x) => (applied.push(x), 'ok'));
  assertEquals(applied[0].status, 'canceled');
});

Deno.test('Löschen: Haushalt weg = sofort, zahlende Person weg = aufs Laufzeitende, beendet = nichts', async () => {
  const s = fakeStripe();
  s.subs.a = sub('a', 'hh', 'm');
  s.subs.b = sub('b', 'hh', 'm');
  s.subs.c = sub('c', 'hh', 'm', 'canceled');
  await runCancelRequest(s.call, 'a', 'now');
  await runCancelRequest(s.call, 'b', 'period_end');
  await runCancelRequest(s.call, 'c', 'now');
  assertEquals(s.subs.a.status, 'canceled');
  assertEquals(s.subs.b.status, 'active');
  assertEquals(s.subs.b.cancel_at_period_end, true);
  assert(!s.calls.includes('DELETE /v1/subscriptions/c'));
});

Deno.test('Bezahlseite: Haushalt und Person in den Metadaten des Abos', () => {
  const p = checkoutParams({ price: 'price_u', householdId: 'hh', memberId: 'm', product: 'ultra', billing: 'year', appUrl: 'https://x.app', email: 'a@b.c' });
  assertEquals(p.mode, 'subscription');
  assertEquals(p['subscription_data[metadata][household_id]'], 'hh');
  assertEquals(p.success_url, 'https://x.app/abo?kauf=ok');
});

Deno.test('Stripe-Zugang: Formular, Schlüssel, Fehler', async () => {
  const seen: Request[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    seen.push(new Request(url, init));
    return new Response(JSON.stringify(url.includes('kaputt') ? { error: { message: 'Nein' } } : { ok: 1 }), { status: url.includes('kaputt') ? 400 : 200 });
  }) as typeof fetch;
  const st = stripeClient('sk_test_x', 'http://mock', fetcher);
  await st('POST', '/v1/checkout/sessions', { 'line_items[0][price]': 'p' });
  assertEquals(seen[0].headers.get('Authorization'), 'Bearer sk_test_x');
  assertEquals(await seen[0].text(), 'line_items%5B0%5D%5Bprice%5D=p');
  let failed = false;
  await st('GET', '/v1/kaputt').catch(() => (failed = true));
  assert(failed);
});
