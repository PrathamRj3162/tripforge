import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { createBookingService, makeReference, maskEmail } from '../server/bookings.js'
import { confirmationEmail, createMailer, formatInr, otpEmail } from '../server/email.js'
import { codeMatches, generateCode, hashCode } from '../server/otp.js'
import { createRazorpayClient, verifyPaymentSignature, verifyWebhookSignature } from '../server/payments.js'
import { createBookingHandler, createRazorpayWebhookHandler } from '../server/handlers/bookings.js'
import { depositFor } from '../shared/limits.js'
import { createFakeDb } from './helpers/fakeDb.js'
import { makeTrip, silentLog } from './helpers/trip.js'

const SECRET = 'key_secret_test'
const WEBHOOK_SECRET = 'whsec_test'
const T0 = new Date('2026-12-03T10:00:00Z')
const sign = (data, secret) => createHmac('sha256', secret).update(data).digest('hex')

async function setup({ mailFails = false, payment = {} } = {}) {
  const db = createFakeDb()
  await db.collection('users').doc('u1').collection('trips').doc('trip12345678').set({
    destination: 'Lisbon, Portugal', days: 3, budget: 'moderate', travelers: 'couple', plan: makeTrip(3),
  })
  const sent = []
  const orders = []
  let clock = T0.getTime()
  const codes = ['123456', '654321', '111111']
  const service = createBookingService({
    db,
    keySecret: SECRET,
    webhookSecret: WEBHOOK_SECRET,
    now: () => new Date(clock),
    salt: () => 'salt',
    code: () => codes.shift(),
    reference: () => 'TF-ABC234',
    mailer: { send: async (msg) => { if (mailFails) throw new Error('mail down'); sent.push(msg); return 'm1' } },
    razorpay: {
      keyId: 'rzp_test_x',
      createOrder: async (o) => { orders.push(o); return { id: `order_${orders.length}` } },
      fetchPayment: async (id) => ({ id, order_id: 'order_1', amount: 199800, status: 'captured', ...payment }),
    },
  })
  const user = { uid: 'u1', email: 'a@b.c', phone: '+919999999999' }
  const tick = (ms) => { clock += ms }
  return { db, service, sent, orders, user, tick }
}

const startBody = (over = {}) => ({
  tripId: 'trip12345678', contact: { name: 'Asha Rao', email: 'Asha@Example.com', phone: '+919999999999' },
  startDate: '2026-12-20', travelers: 2, hotelIndex: 1, notes: '', ...over,
})

async function toPayment(ctx) {
  const { bookingId } = await ctx.service.start({ user: ctx.user, body: startBody() })
  await ctx.service.verifyEmail({ user: ctx.user, body: { bookingId, code: '123456' } })
  const order = await ctx.service.createOrder({ user: ctx.user, body: { bookingId } })
  return { bookingId, order }
}

test('deposit is computed on the server from the trip budget and traveller count', () => {
  assert.equal(depositFor('moderate', 2), 199800)
  assert.equal(depositFor('cheap', 1), 49900)
  assert.equal(depositFor('nonsense', 3), 0)
  assert.equal(formatInr(199800), '₹1,998.00')
})

test('OTP: six digits, salted hash, constant-time compare, rejects junk', () => {
  assert.match(generateCode(() => 42), /^000042$/)
  const h = hashCode('123456', 's')
  assert.ok(codeMatches('123456', 's', h))
  assert.ok(!codeMatches('123457', 's', h))
  assert.ok(!codeMatches('12345', 's', h))
  assert.ok(!codeMatches('123456', 'other-salt', h))
})

test('Razorpay signatures: payment = HMAC(order|payment), webhook = HMAC(raw body)', () => {
  const sig = sign('order_1|pay_1', SECRET)
  assert.ok(verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_1', signature: sig, secret: SECRET }))
  assert.ok(!verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_2', signature: sig, secret: SECRET }))
  assert.ok(!verifyPaymentSignature({ orderId: 'order_1', paymentId: 'pay_1', signature: sig, secret: 'wrong' }))
  const body = '{"event":"order.paid"}'
  assert.ok(verifyWebhookSignature({ body, signature: sign(body, WEBHOOK_SECRET), secret: WEBHOOK_SECRET }))
  assert.ok(!verifyWebhookSignature({ body: body + ' ', signature: sign(body, WEBHOOK_SECRET), secret: WEBHOOK_SECRET }))
})

test('start: needs a Firebase-verified phone that matches the contact phone', async () => {
  const ctx = await setup()
  await assert.rejects(ctx.service.start({ user: { uid: 'u1' }, body: startBody() }), { code: 'phone_not_verified' })
  await assert.rejects(ctx.service.start({ user: { ...ctx.user, phone: '+918888888888' }, body: startBody() }), { code: 'phone_mismatch' })
  assert.equal(ctx.sent.length, 0)
})

test('start: validates the trip, the date and the input before anything is sent', async () => {
  const ctx = await setup()
  await assert.rejects(ctx.service.start({ user: ctx.user, body: startBody({ tripId: 'missingTrip123' }) }), { code: 'trip_not_found' })
  await assert.rejects(ctx.service.start({ user: ctx.user, body: startBody({ startDate: '2026-11-01' }) }), { code: 'invalid_input' })
  await assert.rejects(ctx.service.start({ user: ctx.user, body: startBody({ travelers: 0 }) }), { code: 'invalid_input' })
  await assert.rejects(ctx.service.start({ user: ctx.user, body: startBody({ amount: 1 }) }), { code: 'invalid_input' }) // the client can't set the price
  assert.equal(ctx.sent.length, 0)
})

test('start: creates the booking, emails a code and stores only its hash, out of the user-readable booking', async () => {
  const ctx = await setup()
  const res = await ctx.service.start({ user: ctx.user, body: startBody() })
  assert.equal(res.amount, 199800)
  assert.equal(res.emailSentTo, 'as••@example.com')
  assert.equal(ctx.sent[0].to, 'asha@example.com')
  assert.match(ctx.sent[0].subject, /^123456 is your TripForge verification code$/)
  const booking = ctx.db.store.get(`users/u1/bookings/${res.bookingId}`)
  assert.equal(booking.status, 'verifying')
  assert.equal(booking.hotelName, 'Hotel 2')
  assert.doesNotMatch(JSON.stringify(booking), /"123456"|hash|salt/) // nothing about the code in the user-readable doc
  const otp = ctx.db.store.get(`emailOtps/${res.bookingId}`)
  assert.equal(otp.hash, hashCode('123456', 'salt'))
})

test('email code: wrong codes count down, then lock; expiry is enforced', async () => {
  const ctx = await setup()
  const { bookingId } = await ctx.service.start({ user: ctx.user, body: startBody() })
  await assert.rejects(ctx.service.verifyEmail({ user: ctx.user, body: { bookingId, code: '000000' } }), (e) => e.code === 'otp_invalid' && e.details.attemptsLeft === 4)
  for (let i = 0; i < 4; i += 1) await ctx.service.verifyEmail({ user: ctx.user, body: { bookingId, code: '000000' } }).catch(() => {})
  await assert.rejects(ctx.service.verifyEmail({ user: ctx.user, body: { bookingId, code: '123456' } }), { code: 'otp_locked' })

  const fresh = await setup()
  const b = await fresh.service.start({ user: fresh.user, body: startBody() })
  fresh.tick(11 * 60 * 1000)
  await assert.rejects(fresh.service.verifyEmail({ user: fresh.user, body: { bookingId: b.bookingId, code: '123456' } }), { code: 'otp_expired' })
})

test('email code: resend has a cooldown and a cap, and a new code replaces the old one', async () => {
  const ctx = await setup()
  const { bookingId } = await ctx.service.start({ user: ctx.user, body: startBody() })
  await assert.rejects(ctx.service.resendEmail({ user: ctx.user, body: { bookingId } }), { code: 'otp_cooldown' })
  ctx.tick(31_000)
  await ctx.service.resendEmail({ user: ctx.user, body: { bookingId } })
  await assert.rejects(ctx.service.verifyEmail({ user: ctx.user, body: { bookingId, code: '123456' } }), { code: 'otp_invalid' })
  await ctx.service.verifyEmail({ user: ctx.user, body: { bookingId, code: '654321' } })
  assert.equal(ctx.db.store.get(`users/u1/bookings/${bookingId}`).status, 'awaiting_payment')
})

test('order: refused before email verification, then created once and reused', async () => {
  const ctx = await setup()
  const { bookingId } = await ctx.service.start({ user: ctx.user, body: startBody() })
  await assert.rejects(ctx.service.createOrder({ user: ctx.user, body: { bookingId } }), { code: 'email_not_verified' })
  await ctx.service.verifyEmail({ user: ctx.user, body: { bookingId, code: '123456' } })
  const a = await ctx.service.createOrder({ user: ctx.user, body: { bookingId } })
  const b = await ctx.service.createOrder({ user: ctx.user, body: { bookingId } })
  assert.equal(a.orderId, 'order_1')
  assert.equal(b.orderId, 'order_1')
  assert.equal(ctx.orders.length, 1)
  assert.deepEqual(ctx.orders[0], { amount: 199800, currency: 'INR', receipt: bookingId, notes: { uid: 'u1', bookingId } })
  assert.equal(a.keyId, 'rzp_test_x')
})

test('another user cannot touch my booking (their path has no such document)', async () => {
  const ctx = await setup()
  const { bookingId } = await ctx.service.start({ user: ctx.user, body: startBody() })
  await assert.rejects(ctx.service.verifyEmail({ user: { uid: 'u2', phone: '+919999999999' }, body: { bookingId, code: '123456' } }), { code: 'booking_not_found' })
})

test('payment: a valid signature AND a captured payment of the right amount confirm the booking, with an email', async () => {
  const ctx = await setup()
  const { bookingId } = await toPayment(ctx)
  const body = { bookingId, razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sign('order_1|pay_1', SECRET) }
  const res = await ctx.service.confirmPayment({ user: ctx.user, body })
  assert.deepEqual(res, { reference: 'TF-ABC234', bookingId })
  const b = ctx.db.store.get(`users/u1/bookings/${bookingId}`)
  assert.equal(b.status, 'confirmed')
  assert.equal(b.paymentId, 'pay_1')
  assert.equal(b.confirmationEmailSent, true)
  assert.match(ctx.sent.at(-1).subject, /Booking confirmed: Lisbon, Portugal \(TF-ABC234\)/)
  // calling again is harmless and sends no second email
  await ctx.service.confirmPayment({ user: ctx.user, body })
  assert.equal(ctx.sent.filter((m) => /Booking confirmed/.test(m.subject)).length, 1)
})

test('payment: forged signature, wrong order, wrong amount or unpaid status are all refused', async () => {
  const forged = await setup()
  const f = await toPayment(forged)
  await assert.rejects(forged.service.confirmPayment({ user: forged.user, body: { bookingId: f.bookingId, razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sign('order_1|pay_1', 'not-the-secret') } }), { code: 'payment_signature_invalid' })
  await assert.rejects(forged.service.confirmPayment({ user: forged.user, body: { bookingId: f.bookingId, razorpay_order_id: 'order_9', razorpay_payment_id: 'pay_1', razorpay_signature: sign('order_9|pay_1', SECRET) } }), { code: 'order_mismatch' })

  for (const payment of [{ amount: 100 }, { status: 'failed' }, { order_id: 'order_other' }]) {
    const ctx = await setup({ payment })
    const { bookingId } = await toPayment(ctx)
    await assert.rejects(ctx.service.confirmPayment({ user: ctx.user, body: { bookingId, razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sign('order_1|pay_1', SECRET) } }), { code: 'payment_not_completed' })
    assert.equal(ctx.db.store.get(`users/u1/bookings/${bookingId}`).status, 'awaiting_payment')
  }
})

test('a failed confirmation email never undoes a confirmed payment', async () => {
  const ctx = await setup()
  const { bookingId } = await toPayment(ctx)
  ctx.service // switch the mailer off after the code email went out
  const db = ctx.db
  const failing = createBookingService({
    db, keySecret: SECRET, reference: () => 'TF-XYZ789', now: () => T0,
    mailer: { send: async () => { throw new Error('down') } },
    razorpay: { keyId: 'k', fetchPayment: async (id) => ({ id, order_id: 'order_1', amount: 199800, status: 'captured' }) },
  })
  const res = await failing.confirmPayment({ user: ctx.user, body: { bookingId, razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: sign('order_1|pay_1', SECRET) } })
  assert.equal(res.reference, 'TF-XYZ789')
  const b = db.store.get(`users/u1/bookings/${bookingId}`)
  assert.equal(b.status, 'confirmed')
  assert.equal(b.confirmationEmailSent, false)
})

test('webhook: order.paid with a valid signature confirms the booking; bad signatures and other events do nothing', async () => {
  const ctx = await setup()
  const { bookingId } = await toPayment(ctx)
  const event = JSON.stringify({ event: 'order.paid', payload: { order: { entity: { id: 'order_1', amount_paid: 199800, notes: { uid: 'u1', bookingId } } }, payment: { entity: { id: 'pay_9' } } } })
  await assert.rejects(ctx.service.handleWebhook({ rawBody: event, signature: sign(event, 'wrong') }), { code: 'invalid_signature' })
  const other = JSON.stringify({ event: 'payment.failed' })
  assert.deepEqual(await ctx.service.handleWebhook({ rawBody: other, signature: sign(other, WEBHOOK_SECRET) }), { ignored: 'payment.failed' })
  assert.equal(ctx.db.store.get(`users/u1/bookings/${bookingId}`).status, 'awaiting_payment')
  const res = await ctx.service.handleWebhook({ rawBody: event, signature: sign(event, WEBHOOK_SECRET) })
  assert.deepEqual(res, { ok: true, reference: 'TF-ABC234' })
  assert.equal(ctx.db.store.get(`users/u1/bookings/${bookingId}`).confirmedBy, 'webhook')
})

test('handlers: login required, POST only, and the service gets the verified user', async () => {
  const seen = []
  const handler = createBookingHandler({
    route: 'booking-start',
    verifyIdToken: async (t) => { if (t === 'good') return { uid: 'u1', phone_number: '+919999999999' }; throw new Error('bad') },
    getBookingService: async () => ({ start: async ({ user, body }) => { seen.push({ user, body }); return { bookingId: 'b1' } } }),
    log: silentLog,
  })
  const post = (headers, body = '{}') => new Request('http://x/api/booking-start', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body })
  assert.equal((await handler(post({}))).status, 401)
  assert.equal((await handler(new Request('http://x/api/booking-start', { headers: { Authorization: 'Bearer good' } }))).status, 405)
  const ok = await handler(post({ Authorization: 'Bearer good' }, '{"a":1}'))
  assert.equal(ok.status, 200)
  assert.deepEqual(seen[0], { user: { uid: 'u1', email: null, phone: '+919999999999' }, body: { a: 1 } })
  assert.throws(() => createBookingHandler({ route: 'nope' }))
})

test('webhook handler passes the raw body and signature header through', async () => {
  let got
  const handler = createRazorpayWebhookHandler({ getBookingService: async () => ({ handleWebhook: async (args) => { got = args; return { ok: true } } }), log: silentLog })
  const res = await handler(new Request('http://x/api/razorpay-webhook', { method: 'POST', headers: { 'x-razorpay-signature': 'abc' }, body: '{"x":1}' }))
  assert.equal(res.status, 200)
  assert.deepEqual(got, { rawBody: '{"x":1}', signature: 'abc' })
})

test('mailer: maps Resend test-mode restriction to a clear 422; sends from/to/subject/html/text', async () => {
  const calls = []
  const ok = createMailer({ apiKey: 'k', fetchImpl: async (url, init) => { calls.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization }); return Response.json({ id: 'e1' }) } })
  assert.equal(await ok.send({ to: 'a@b.c', subject: 's', html: '<p>h</p>', text: 't' }), 'e1')
  assert.equal(calls[0].url, 'https://api.resend.com/emails')
  assert.deepEqual(calls[0].body.to, ['a@b.c'])
  assert.equal(calls[0].auth, 'Bearer k')
  const restricted = createMailer({ apiKey: 'k', fetchImpl: async () => Response.json({ message: 'You can only send testing emails to your own email address' }, { status: 403 }) })
  await assert.rejects(restricted.send({ to: 'x@y.z', subject: 's', html: 'h', text: 't' }), { code: 'email_not_deliverable', status: 422 })
})

test('Razorpay client: basic auth, JSON body, and a 401 maps to a server-side error', async () => {
  const calls = []
  const rp = createRazorpayClient({ keyId: 'id', keySecret: 'sec', fetchImpl: async (url, init) => { calls.push({ url, init }); return Response.json({ id: 'order_1' }) } })
  await rp.createOrder({ amount: 100, receipt: 'r', notes: {} })
  assert.equal(calls[0].url, 'https://api.razorpay.com/v1/orders')
  assert.equal(calls[0].init.headers.Authorization, 'Basic ' + Buffer.from('id:sec').toString('base64'))
  const bad = createRazorpayClient({ keyId: 'id', keySecret: 'sec', fetchImpl: async () => Response.json({ error: { description: 'auth' } }, { status: 401 }) })
  await assert.rejects(bad.fetchPayment('pay_1'), { code: 'payment_misconfigured', status: 502 })
})

test('emails escape user input and helpers format safely', () => {
  const m = otpEmail({ name: '<script>x</script> Rao', code: '123456', destination: 'Goa' })
  assert.doesNotMatch(m.html, /<script>/)
  assert.match(m.text, /123456/)
  const c = confirmationEmail({ booking: { reference: 'TF-1', destination: 'Goa', startDate: '2026-12-20', days: 2, travelers: 2, amount: 99800, paymentId: 'pay_1', contact: { name: 'A B' } } })
  assert.match(c.text, /Deposit paid: ₹998\.00/)
  assert.equal(maskEmail('ab@x.io'), 'ab•@x.io')
  assert.match(makeReference(Buffer.from([0, 1, 2, 3, 4, 5])), /^TF-[A-Z2-9]{6}$/)
})
