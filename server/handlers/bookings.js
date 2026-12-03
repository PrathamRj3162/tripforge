import { requireUser } from '../auth.js'
import { HttpError } from '../errors.js'
import { json, readJson, withApi } from '../http.js'
import { createRateLimiter } from '../rateLimit.js'

// One factory for the four signed-in booking steps. Each POST carries a Firebase ID token;
// the phone claim in that token is what proves the SMS verification.
export const BOOKING_ACTIONS = {
  'booking-start': 'start',
  'booking-resend-code': 'resendEmail',
  'booking-verify-email': 'verifyEmail',
  'booking-order': 'createOrder',
  'booking-confirm': 'confirmPayment',
}

export function createBookingHandler({ route, verifyIdToken, getBookingService, limiter = createRateLimiter({ windowMs: 60_000, max: 20 }), log }) {
  const method = BOOKING_ACTIONS[route]
  if (!method) throw new Error(`unknown booking route ${route}`)
  return withApi({ route, methods: ['POST'] }, async (request) => {
    const user = await requireUser(request, verifyIdToken)
    const burst = limiter.check(user.uid)
    if (!burst.ok) {
      throw new HttpError(429, 'rate_limited', 'Too many requests. Please wait a moment.', { headers: { 'Retry-After': String(burst.retryAfterSec) } })
    }
    const body = await readJson(request)
    const service = await getBookingService()
    return json(await service[method]({ user, body }))
  }, { log })
}

// POST /api/razorpay-webhook   (no login: Razorpay signs the raw body instead)
export function createRazorpayWebhookHandler({ getBookingService, log }) {
  return withApi({ route: 'razorpay-webhook', methods: ['POST'] }, async (request) => {
    const rawBody = await request.text()
    if (rawBody.length > 64_000) throw new HttpError(413, 'payload_too_large', 'Too large.')
    const service = await getBookingService()
    return json(await service.handleWebhook({ rawBody, signature: request.headers.get('x-razorpay-signature') }))
  }, { log })
}
