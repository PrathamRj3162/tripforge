import { randomBytes } from 'node:crypto'
import { z } from 'zod/v4'
import { MAX_BOOKING_TRAVELERS, depositFor } from '../shared/limits.js'
import { HttpError } from './errors.js'
import { confirmationEmail, otpEmail } from './email.js'
import { OTP_MAX_ATTEMPTS, OTP_MAX_SENDS, OTP_RESEND_COOLDOWN_MS, OTP_TTL_MS, codeMatches, generateCode, hashCode } from './otp.js'
import { verifyPaymentSignature, verifyWebhookSignature } from './payments.js'

// A booking moves:  verifying (phone done, email code sent) -> awaiting_payment -> confirmed.
// Phone ownership is proven by Firebase (SMS OTP) and arrives as a signed claim in the ID token.
// Email ownership is proven by our own 6-digit code. Money is proven by Razorpay's signature AND
// by fetching the payment from Razorpay, so a forged success callback cannot confirm a booking.

const DAY_MS = 24 * 60 * 60 * 1000
const E164 = /^\+[1-9]\d{7,14}$/

const StartInput = z.strictObject({
  tripId: z.string().regex(/^[A-Za-z0-9]{1,40}$/),
  contact: z.strictObject({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email().max(120),
    phone: z.string().regex(E164),
  }),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  travelers: z.number().int().min(1).max(MAX_BOOKING_TRAVELERS),
  hotelIndex: z.number().int().min(0).max(5).nullable().optional(),
  notes: z.string().trim().max(500).optional().default(''),
})

const IdInput = z.strictObject({ bookingId: z.string().regex(/^[A-Za-z0-9]{1,40}$/) })
const CodeInput = IdInput.extend({ code: z.string().regex(/^\d{6}$/) })
const PayInput = IdInput.extend({
  razorpay_order_id: z.string().min(5).max(64),
  razorpay_payment_id: z.string().min(5).max(64),
  razorpay_signature: z.string().regex(/^[a-f0-9]{64}$/),
})

function parse(schema, body) {
  const r = schema.safeParse(body)
  if (!r.success) {
    const issues = r.error.issues.slice(0, 6).map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
    throw new HttpError(400, 'invalid_input', 'Please check your booking details.', { details: { issues } })
  }
  return r.data
}

export const maskEmail = (email) => {
  const [name, domain] = String(email).split('@')
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(1, name.length - 2))}@${domain}`
}

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O, 1/I
export const makeReference = (bytes = randomBytes(6)) => 'TF-' + [...bytes].map((b) => REF_ALPHABET.at(b % REF_ALPHABET.length)).join('')

export function createBookingService({ db, mailer, razorpay, webhookSecret, keySecret, now = () => new Date(), salt = () => randomBytes(8).toString('hex'), code = generateCode, reference = makeReference }) {
  const bookingRef = (uid, id) => db.collection('users').doc(uid).collection('bookings').doc(id)
  const otpRef = (id) => db.collection('emailOtps').doc(id) // server-only: the hash must never reach the browser

  async function loadBooking(uid, bookingId) {
    const snap = await bookingRef(uid, bookingId).get()
    if (!snap.exists) throw new HttpError(404, 'booking_not_found', 'We couldn’t find that booking.')
    return snap.data()
  }

  function requirePhone(user, phone) {
    if (!user.phone) throw new HttpError(403, 'phone_not_verified', 'Please verify your phone number first.')
    if (user.phone !== phone) throw new HttpError(403, 'phone_mismatch', 'The phone number doesn’t match the one you verified.')
  }

  async function sendCode({ bookingId, booking, previous }) {
    const t = now().getTime()
    const sends = previous?.sends ?? 0
    if (sends >= OTP_MAX_SENDS) throw new HttpError(429, 'otp_send_limit', 'Too many codes requested for this booking. Please start again.')
    if (previous?.lastSentAt && t - previous.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((OTP_RESEND_COOLDOWN_MS - (t - previous.lastSentAt)) / 1000)
      throw new HttpError(429, 'otp_cooldown', `Please wait ${wait} seconds before requesting another code.`, { headers: { 'Retry-After': String(wait) }, details: { retryAfterSec: wait } })
    }
    const value = code()
    const s = salt()
    const message = otpEmail({ name: booking.contact.name, code: value, destination: booking.destination })
    await mailer.send({ to: booking.contact.email, ...message })
    await otpRef(bookingId).set({ hash: hashCode(value, s), salt: s, expiresAt: t + OTP_TTL_MS, attempts: 0, sends: sends + 1, lastSentAt: t, used: false })
  }

  async function finalize({ uid, bookingId, paymentId, source }) {
    const ref = bookingRef(uid, bookingId)
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      if (!snap.exists) throw new HttpError(404, 'booking_not_found', 'We couldn’t find that booking.')
      const b = snap.data()
      if (b.status === 'confirmed') return { booking: b, newlyConfirmed: false } // idempotent: callback and webhook may both arrive
      const confirmed = { ...b, status: 'confirmed', paymentId, reference: reference(), confirmedAt: now(), confirmedBy: source, updatedAt: now() }
      tx.update(ref, { status: confirmed.status, paymentId, reference: confirmed.reference, confirmedAt: confirmed.confirmedAt, confirmedBy: source, updatedAt: confirmed.updatedAt })
      return { booking: confirmed, newlyConfirmed: true }
    })
    if (result.newlyConfirmed) {
      try {
        await mailer.send({ to: result.booking.contact.email, ...confirmationEmail({ booking: result.booking }) })
        await ref.update({ confirmationEmailSent: true })
      } catch {
        await ref.update({ confirmationEmailSent: false }).catch(() => {}) // the payment stands; the email can be resent by support
      }
    }
    return result.booking
  }

  return {
    // Step 1: details in, phone already verified -> booking created, email code sent.
    async start({ user, body }) {
      const input = parse(StartInput, body)
      requirePhone(user, input.contact.phone)
      const today = new Date(now().toISOString().slice(0, 10)).getTime()
      const start = Date.parse(input.startDate)
      if (!Number.isFinite(start) || start < today || start > today + 365 * DAY_MS) {
        throw new HttpError(400, 'invalid_input', 'Choose a start date between today and one year from now.')
      }
      const tripSnap = await db.collection('users').doc(user.uid).collection('trips').doc(input.tripId).get()
      if (!tripSnap.exists) throw new HttpError(404, 'trip_not_found', 'We couldn’t find that trip.')
      const trip = tripSnap.data()
      const hotel = input.hotelIndex == null ? null : trip.plan?.hotels?.[input.hotelIndex] ?? null
      const amount = depositFor(trip.budget, input.travelers)
      if (amount <= 0) throw new HttpError(400, 'invalid_input', 'This trip can’t be booked.')

      const booking = {
        uid: user.uid,
        tripId: input.tripId,
        destination: trip.destination,
        days: trip.days,
        budget: trip.budget,
        travelers: input.travelers,
        startDate: input.startDate,
        hotelName: hotel?.hotelName ?? null,
        notes: input.notes,
        contact: input.contact,
        amount,
        currency: 'INR',
        status: 'verifying',
        phoneVerified: true,
        emailVerified: false,
        createdAt: now(),
        updatedAt: now(),
      }
      const ref = await db.collection('users').doc(user.uid).collection('bookings').add(booking)
      await sendCode({ bookingId: ref.id, booking })
      return { bookingId: ref.id, amount, currency: 'INR', emailSentTo: maskEmail(input.contact.email) }
    },

    async resendEmail({ user, body }) {
      const { bookingId } = parse(IdInput, body)
      const booking = await loadBooking(user.uid, bookingId)
      if (booking.emailVerified) return { ok: true, alreadyVerified: true }
      const previous = (await otpRef(bookingId).get()).data()
      await sendCode({ bookingId, booking, previous })
      return { ok: true, emailSentTo: maskEmail(booking.contact.email) }
    },

    // Step 2: email code.
    async verifyEmail({ user, body }) {
      const { bookingId, code: entered } = parse(CodeInput, body)
      const ref = bookingRef(user.uid, bookingId)
      const outcome = await db.runTransaction(async (tx) => {
        const bSnap = await tx.get(ref)
        if (!bSnap.exists) return { error: 'booking_not_found' }
        if (bSnap.data().emailVerified) return { ok: true }
        const oSnap = await tx.get(otpRef(bookingId))
        const otp = oSnap.exists ? oSnap.data() : null
        if (!otp || otp.used) return { error: 'otp_missing' }
        if (now().getTime() > otp.expiresAt) return { error: 'otp_expired' }
        if (otp.attempts >= OTP_MAX_ATTEMPTS) return { error: 'otp_locked' }
        if (!codeMatches(entered, otp.salt, otp.hash)) {
          tx.update(otpRef(bookingId), { attempts: otp.attempts + 1 })
          return { error: 'otp_invalid', left: OTP_MAX_ATTEMPTS - otp.attempts - 1 }
        }
        tx.update(otpRef(bookingId), { used: true })
        tx.update(ref, { emailVerified: true, status: 'awaiting_payment', updatedAt: now() })
        return { ok: true }
      })
      if (outcome.ok) return { ok: true }
      const errors = {
        booking_not_found: [404, 'We couldn’t find that booking.'],
        otp_missing: [400, 'No active code. Request a new one.'],
        otp_expired: [410, 'That code has expired. Request a new one.'],
        otp_locked: [429, 'Too many wrong attempts. Request a new code.'],
        otp_invalid: [400, outcome.left > 0 ? `That code isn’t right. ${outcome.left} ${outcome.left === 1 ? 'try' : 'tries'} left.` : 'That code isn’t right. Request a new one.'],
      }
      const [status, message] = errors[outcome.error]
      throw new HttpError(status, outcome.error, message, { details: outcome.left !== undefined ? { attemptsLeft: outcome.left } : undefined })
    },

    // Step 3: a Razorpay order for the deposit. Reused if it already exists (safe to call twice).
    async createOrder({ user, body }) {
      const { bookingId } = parse(IdInput, body)
      const booking = await loadBooking(user.uid, bookingId)
      if (booking.status === 'confirmed') throw new HttpError(409, 'already_paid', 'This booking is already paid.')
      if (!booking.emailVerified) throw new HttpError(403, 'email_not_verified', 'Please verify your email first.')
      requirePhone(user, booking.contact.phone)
      let orderId = booking.orderId
      if (!orderId) {
        const order = await razorpay.createOrder({ amount: booking.amount, currency: booking.currency, receipt: bookingId, notes: { uid: user.uid, bookingId } })
        orderId = order.id
        await bookingRef(user.uid, bookingId).update({ orderId, updatedAt: now() })
      }
      return {
        orderId,
        amount: booking.amount,
        currency: booking.currency,
        keyId: razorpay.keyId,
        description: `Deposit · ${booking.destination}, ${booking.days} ${booking.days === 1 ? 'day' : 'days'}`,
        prefill: { name: booking.contact.name, email: booking.contact.email, contact: booking.contact.phone },
        notes: { uid: user.uid, bookingId },
      }
    },

    // Step 4: Checkout's success callback. Signature checked, then the payment itself is fetched from Razorpay.
    async confirmPayment({ user, body }) {
      const input = parse(PayInput, body)
      const booking = await loadBooking(user.uid, input.bookingId)
      if (booking.status === 'confirmed') return { reference: booking.reference, bookingId: input.bookingId }
      if (!booking.orderId || booking.orderId !== input.razorpay_order_id) throw new HttpError(400, 'order_mismatch', 'This payment doesn’t belong to this booking.')
      const valid = verifyPaymentSignature({ orderId: input.razorpay_order_id, paymentId: input.razorpay_payment_id, signature: input.razorpay_signature, secret: keySecret })
      if (!valid) throw new HttpError(400, 'payment_signature_invalid', 'We couldn’t verify this payment. If money was deducted, it will be refunded automatically.')
      const payment = await razorpay.fetchPayment(input.razorpay_payment_id)
      if (payment.order_id !== booking.orderId || payment.amount !== booking.amount || !['captured', 'authorized'].includes(payment.status)) {
        throw new HttpError(402, 'payment_not_completed', 'The payment hasn’t completed. If money was deducted, it will be refunded automatically.')
      }
      const confirmed = await finalize({ uid: user.uid, bookingId: input.bookingId, paymentId: input.razorpay_payment_id, source: 'checkout' })
      return { reference: confirmed.reference, bookingId: input.bookingId }
    },

    // Razorpay webhook (order.paid): confirms the booking even if the browser closed before the callback.
    async handleWebhook({ rawBody, signature }) {
      if (!webhookSecret) throw new HttpError(503, 'webhook_not_configured', 'Webhook is not configured.')
      if (!verifyWebhookSignature({ body: rawBody, signature, secret: webhookSecret })) throw new HttpError(401, 'invalid_signature', 'Invalid signature.')
      let event
      try { event = JSON.parse(rawBody) } catch { throw new HttpError(400, 'invalid_json', 'Invalid JSON.') }
      if (event.event !== 'order.paid') return { ignored: event.event ?? 'unknown' }
      const order = event.payload?.order?.entity
      const payment = event.payload?.payment?.entity
      const { uid, bookingId } = order?.notes ?? {}
      if (!uid || !bookingId) return { ignored: 'no booking notes' }
      const booking = await loadBooking(uid, bookingId)
      if (booking.orderId !== order.id || order.amount_paid !== booking.amount) return { ignored: 'mismatch' }
      const confirmed = await finalize({ uid, bookingId, paymentId: payment?.id ?? null, source: 'webhook' })
      return { ok: true, reference: confirmed.reference }
    },
  }
}
