import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { orderView, shippingOf } from '../website/lib/orders.js';
import { resetMemoryKV } from '../website/lib/kv.js';
import * as webhook from '../website/api/stripe-webhook.js';
import * as order from '../website/api/order.js';

const WEBHOOK_SECRET = 'whsec_test';
const ID = 'cs_test_usborder1234567890';

const usbSession = (over = {}) => ({
  id: ID, payment_status: 'paid', livemode: false, created: 1790000000, currency: 'usd', amount_total: 5500, payment_intent: 'pi_123',
  customer_details: { email: 'jane@mail.com', name: 'Jane Doe', phone: '+1 305 555 0100' },
  shipping_details: { name: 'Jane Doe', address: { line1: '12 Ocean Dr', line2: 'Apt 4B', city: 'Miami', state: 'FL', postal_code: '33139', country: 'US' } },
  shipping_cost: { amount_total: 600, shipping_rate: { display_name: 'Standard shipping (5 to 10 business days)' } },
  line_items: { data: [{ description: 'Scorpion USB 64 GB', quantity: 1, amount_total: 4900, currency: 'usd' }] },
  metadata: { usb: 'usb-64', version: '0.1.8' },
  ...over,
});

let mails;
let stripeSession;
let refuseMail; // (to) => true makes Resend say no
let realFetch;

function fakeFetch(url, init) {
  const u = new URL(url);
  if (u.hostname === 'api.resend.com') {
    const mail = JSON.parse(init.body);
    if (refuseMail(mail.to[0])) return Promise.resolve(new Response('{}', { status: 422 }));
    mails.push(mail);
    return Promise.resolve(new Response('{"id":"1"}', { status: 200 }));
  }
  return Promise.resolve(new Response(JSON.stringify(stripeSession), { status: 200 }));
}

beforeEach(() => {
  resetMemoryKV();
  mails = [];
  stripeSession = usbSession();
  refuseMail = () => false;
  Object.assign(process.env, { STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, RESEND_API_KEY: 're_x', SESSION_SECRET: 's' });
  delete process.env.ORDER_NOTIFY_EMAIL;
  realFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch;
});
afterEach(() => { globalThis.fetch = realFetch; });

async function paidEvent(session = usbSession(), type = 'checkout.session.completed') {
  const body = JSON.stringify({ type, data: { object: session } });
  const t = Math.floor(Date.now() / 1000);
  const signature = `t=${t},v1=${createHmac('sha256', WEBHOOK_SECRET).update(`${t}.${body}`).digest('hex')}`;
  return webhook.POST(new Request('https://site.test/api/stripe-webhook', { method: 'POST', headers: { 'stripe-signature': signature }, body }));
}
const ownerMail = () => mails.find((m) => m.to[0] === 'support@scorpionai.tech');
const customerMail = () => mails.find((m) => m.to[0] === 'jane@mail.com');

test('the delivery address becomes lines to print, with the country spelled out and the phone for the courier', () => {
  const s = shippingOf(usbSession());
  assert.deepEqual(s.lines, ['Jane Doe', '12 Ocean Dr', 'Apt 4B', 'Miami, FL 33139', 'United States']);
  assert.equal(s.phone, '+1 305 555 0100');
  // newer Stripe API versions keep it under collected_information
  const moved = usbSession({ shipping_details: undefined, collected_information: { shipping_details: usbSession().shipping_details } });
  assert.deepEqual(shippingOf(moved).lines, s.lines);
  assert.equal(shippingOf({ customer_details: {} }), null); // a download-only order has none
  assert.deepEqual(orderView(usbSession()).usb.address, s.lines);
});

test('a paid USB order sends YOU the address and what to ship, and the customer where it is going', async () => {
  const res = await paidEvent();
  assert.equal(res.status, 200);
  assert.equal(mails.length, 2);

  const o = ownerMail();
  assert.match(o.subject, /New USB order: Scorpion USB 64 GB to Jane Doe, Miami, FL 33139, United States/);
  for (const line of ['Jane Doe', '12 Ocean Dr', 'Apt 4B', 'Miami, FL 33139', 'United States', '+1 305 555 0100', 'jane@mail.com', 'Scorpion USB 64 GB x1', '$49.00', '$6.00', '$55.00', 'Standard shipping (5 to 10 business days)']) {
    assert.ok(o.text.includes(line), `owner text has ${line}`);
  }
  assert.ok(o.text.includes(`Order: ${ID}`));
  assert.ok(o.text.includes('https://dashboard.stripe.com/test/payments/pi_123'));
  assert.equal(o.reply_to, 'jane@mail.com'); // replying writes to the customer
  assert.ok(o.html.includes('12 Ocean Dr<br>Apt 4B'));

  const c = customerMail();
  assert.match(c.subject, /where it is going/);
  assert.ok(c.text.includes('12 Ocean Dr') && c.text.includes('Miami, FL 33139') && c.text.includes('Standard shipping'));
  assert.ok(c.text.includes('reply to this email right away'));
  assert.equal(c.reply_to, 'support@scorpionai.tech');
});

test('ORDER_NOTIFY_EMAIL chooses where your copy goes', async () => {
  process.env.ORDER_NOTIFY_EMAIL = 'shipping@example.com';
  await paidEvent();
  assert.ok(mails.some((m) => m.to[0] === 'shipping@example.com'));
  assert.equal(ownerMail(), undefined);
});

test('Stripe repeating itself, or the success page loading, never sends an order twice', async () => {
  await paidEvent();
  await paidEvent();
  await paidEvent(usbSession(), 'checkout.session.async_payment_succeeded');
  const res = await order.GET(new Request(`https://site.test/api/order?session_id=${ID}`));
  assert.equal(res.status, 200);
  assert.equal(mails.length, 2);
});

test('the success page sends the order on by itself when the webhook is not set up', async () => {
  delete process.env.STRIPE_WEBHOOK_SECRET;
  const res = await order.GET(new Request(`https://site.test/api/order?session_id=${ID}`));
  assert.equal(res.status, 200);
  assert.equal(mails.length, 2);
  assert.deepEqual((await res.json()).usb.address, ['Jane Doe', '12 Ocean Dr', 'Apt 4B', 'Miami, FL 33139', 'United States']);
});

test('if YOUR email is refused Stripe is told to try again, and it goes out on the retry', async () => {
  refuseMail = (to) => to === 'support@scorpionai.tech';
  assert.equal((await paidEvent()).status, 500);
  assert.equal(ownerMail(), undefined);

  refuseMail = () => false;
  assert.equal((await paidEvent()).status, 200);
  assert.ok(ownerMail());
  assert.equal(mails.filter((m) => m.to[0] === 'support@scorpionai.tech').length, 1);
});

test('a customer confirmation that fails never holds up your email', async () => {
  refuseMail = (to) => to === 'jane@mail.com';
  assert.equal((await paidEvent()).status, 200);
  assert.ok(ownerMail());
  assert.equal(customerMail(), undefined);
});

test('nothing is sent for a download-only order, an unpaid one, or when email is not set up', async () => {
  stripeSession = usbSession({ metadata: { edition: 'standard', platform: 'win', version: '0.1.8' } });
  await paidEvent(stripeSession);
  stripeSession = usbSession({ payment_status: 'unpaid' });
  await paidEvent(stripeSession);
  assert.equal(mails.length, 0);

  stripeSession = usbSession();
  delete process.env.RESEND_API_KEY;
  assert.equal((await paidEvent()).status, 200); // the order is still recorded; Stripe has the address
  assert.equal(mails.length, 0);
});

test('an order with no address says so loudly instead of going out blank', async () => {
  stripeSession = usbSession({ shipping_details: undefined });
  await paidEvent(stripeSession);
  assert.match(ownerMail().text, /NO ADDRESS WAS FOUND/);
  assert.match(ownerMail().html, /No address was found/);
});

test('what a customer typed into the address can not inject anything into the emails', async () => {
  stripeSession = usbSession({
    customer_details: { email: 'jane@mail.com', name: '<script>alert(1)</script>\r\nBcc: evil@x.com', phone: '1' },
    shipping_details: { name: '<script>alert(1)</script>\r\nBcc: evil@x.com', address: { line1: '"><img src=x onerror=alert(1)>', city: 'Miami', country: 'US' } },
  });
  await paidEvent(stripeSession);
  for (const mail of mails) {
    assert.ok(!mail.html.includes('<script>'), 'no raw script tag');
    assert.ok(!mail.html.includes('<img src=x'), 'no raw tag from the street line');
    assert.ok(mail.html.includes('&lt;script&gt;'));
    assert.ok(!/[\r\n]/.test(mail.subject), 'the subject is one line');
  }
});
