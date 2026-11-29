// When a USB stick is paid for, the delivery address goes out with the order.
//
//  - You get an email with everything needed to ship it: who, the address, the phone number for the courier, what was
//    ordered, the shipping choice and what was paid. Replying to it writes to the customer.
//  - The customer gets a confirmation that shows where it is going, so a wrong address is noticed at once.
//
// Each email is sent once per order, however many times Stripe repeats its message or the customer reloads the success
// page. Stripe's own dashboard still has the order and the address; this is the copy that comes to you.
//
// Set ORDER_NOTIFY_EMAIL to choose where the order emails go (it is the support address when not set).

import { esc, mailConfigured, sendEmail, SUPPORT_EMAIL } from './mailer.js';
import { shippingOf } from './orders.js';
import { getOrderForShipping } from './stripe.js';

const money = (cents, currency = 'usd') => new Intl.NumberFormat('en-US', { style: 'currency', currency: String(currency).toUpperCase() }).format((cents || 0) / 100);
const oneLine = (s) => String(s || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 150); // customer text in a subject
const site = () => (process.env.SITE_URL || 'https://www.scorpionai.tech').replace(/\/+$/, '');

// Everything a person needs to know about the order, as plain data.
export function summarize(session) {
  const currency = session.currency || session.line_items?.data?.[0]?.currency || 'usd';
  const ship = shippingOf(session);
  const rate = session.shipping_cost?.shipping_rate;
  return {
    id: session.id,
    placed: session.created ? new Date(session.created * 1000).toUTCString() : '',
    customer: { name: session.customer_details?.name || ship?.name || '', email: session.customer_details?.email || '', phone: ship?.phone || session.customer_details?.phone || '' },
    address: ship?.lines || null,
    items: (session.line_items?.data || []).map((i) => ({ name: i.description, quantity: i.quantity || 1, total: money(i.amount_total, currency) })),
    shippingMethod: (typeof rate === 'object' ? rate?.display_name : '') || '',
    shippingCost: session.shipping_cost ? money(session.shipping_cost.amount_total, currency) : '',
    total: money(session.amount_total, currency),
    stripe: session.payment_intent ? `https://dashboard.stripe.com/${session.livemode ? '' : 'test/'}payments/${typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent.id}` : '',
  };
}

function ownerEmail(o) {
  const addressText = o.address ? o.address.join('\n') : 'NO ADDRESS WAS FOUND. Open the payment in Stripe before shipping.';
  const text = [
    'A Scorpion USB stick was ordered and paid.',
    '',
    'SHIP TO',
    addressText,
    o.customer.phone ? `Phone: ${o.customer.phone}` : 'Phone: (not given)',
    `Email: ${o.customer.email}`,
    '',
    'ORDERED',
    ...o.items.map((i) => `- ${i.name} x${i.quantity}   ${i.total}`),
    o.shippingMethod ? `Shipping: ${o.shippingMethod}   ${o.shippingCost}` : '',
    `Paid in total: ${o.total}`,
    '',
    `Order: ${o.id}`,
    o.placed ? `Placed: ${o.placed}` : '',
    o.stripe ? `Stripe: ${o.stripe}` : '',
    '',
    'Reply to this email to write to the customer.',
  ].filter((l, i, all) => l !== '' || all[i - 1] !== '').join('\n');
  const rows = o.items.map((i) => `<tr><td style="padding:4px 12px 4px 0">${esc(i.name)} &times;${esc(i.quantity)}</td><td style="text-align:right">${esc(i.total)}</td></tr>`).join('');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;color:#1a1405">
<h2 style="margin:0 0 12px">New USB order</h2>
<p style="margin:0 0 4px;font-size:12px;letter-spacing:1px;color:#777">SHIP TO</p>
<p style="font-size:16px;line-height:1.45;margin:0 0 6px">${o.address ? o.address.map(esc).join('<br>') : '<b>No address was found. Open the payment in Stripe before shipping.</b>'}</p>
<p style="margin:0 0 16px;font-size:14px">Phone: ${esc(o.customer.phone || '(not given)')}<br>Email: ${esc(o.customer.email)}</p>
<p style="margin:0 0 4px;font-size:12px;letter-spacing:1px;color:#777">ORDERED</p>
<table style="font-size:14px;border-collapse:collapse;width:100%">${rows}${o.shippingMethod ? `<tr><td style="padding:4px 12px 4px 0">${esc(o.shippingMethod)}</td><td style="text-align:right">${esc(o.shippingCost)}</td></tr>` : ''}<tr><td style="padding:8px 12px 4px 0;border-top:1px solid #ddd"><b>Paid in total</b></td><td style="text-align:right;border-top:1px solid #ddd"><b>${esc(o.total)}</b></td></tr></table>
<p style="font-size:12px;color:#777;margin-top:16px">Order ${esc(o.id)}${o.stripe ? ` &middot; <a href="${esc(o.stripe)}">open in Stripe</a>` : ''}<br>Reply to this email to write to the customer.</p></div>`;
  const place = o.address ? o.address.slice(-2).join(', ') : 'no address';
  return { subject: oneLine(`New USB order: ${o.items[0]?.name || 'Scorpion USB'} to ${o.customer.name || o.customer.email}, ${place}`), text, html };
}

function customerEmail(o) {
  const text = [
    'Thank you for your order.',
    '',
    `We will ship your ${o.items.map((i) => i.name).join(' and ') || 'Scorpion USB stick'} to:`,
    ...(o.address || ['(we could not read your address: please reply to this email)']),
    '',
    o.shippingMethod ? `Shipping: ${o.shippingMethod}. We'll email you the tracking number when it ships.` : "We'll email you the tracking number when it ships.",
    `Order reference: ${o.id}`,
    '',
    `If anything in the address is wrong, reply to this email right away, before it ships.`,
    `Your downloads are always at ${site()}/account.html`,
  ].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;color:#1a1405">
<h2 style="margin:0 0 12px">Thank you for your order</h2>
<p style="margin:0 0 8px">We will ship your ${esc(o.items.map((i) => i.name).join(' and ') || 'Scorpion USB stick')} to:</p>
<p style="font-size:16px;line-height:1.45;margin:0 0 14px;padding:12px 14px;background:#f6f1e3;border-radius:8px">${o.address ? o.address.map(esc).join('<br>') : 'We could not read your address: please reply to this email.'}</p>
<p style="font-size:14px;margin:0 0 8px">${o.shippingMethod ? `Shipping: ${esc(o.shippingMethod)}. ` : ''}We'll email you the tracking number when it ships.</p>
<p style="font-size:14px;margin:0 0 8px"><b>If anything in the address is wrong, reply to this email right away, before it ships.</b></p>
<p style="font-size:12px;color:#777">Order reference: ${esc(o.id)}<br>Your downloads are always at <a href="${esc(site())}/account.html">${esc(site())}/account.html</a></p></div>`;
  return { subject: 'Your Scorpion USB order: where it is going', text, html };
}

// Sends the two emails for a paid USB order, once each. Throws when YOUR email could not be sent, so that Stripe
// repeats its message and it is tried again; the customer's confirmation never holds that up.
export async function fulfilOrder(kv, sessionId) {
  if (!kv || !mailConfigured()) return { skipped: 'email is not set up' };
  const session = await getOrderForShipping(sessionId);
  if (session.payment_status !== 'paid' || !session.metadata?.usb) return { skipped: 'nothing to ship' };

  const o = summarize(session);
  const done = { owner: false, customer: false };

  const ownerKey = `shipmail:owner:${session.id}`;
  if (!(await kv.get(ownerKey))) {
    const mail = ownerEmail(o);
    const to = process.env.ORDER_NOTIFY_EMAIL || SUPPORT_EMAIL;
    if (!(await sendEmail({ to, ...mail, replyTo: o.customer.email || SUPPORT_EMAIL }))) throw new Error('the order email was refused by the mail service');
    await kv.put(ownerKey, '1');
    done.owner = true;
  }

  const customerKey = `shipmail:customer:${session.id}`;
  if (o.customer.email && !(await kv.get(customerKey))) {
    try {
      if (await sendEmail({ to: o.customer.email, ...customerEmail(o) })) {
        await kv.put(customerKey, '1');
        done.customer = true;
      }
    } catch (err) {
      console.error('the order confirmation could not be sent:', err.message);
    }
  }
  return done;
}
