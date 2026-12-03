import { createHmac, timingSafeEqual } from 'node:crypto'
import { HttpError } from './errors.js'

// Razorpay over its REST API (no SDK needed). Only the server holds the key secret.

function safeEqualHex(a, b) {
  const x = Buffer.from(String(a ?? ''), 'utf8')
  const y = Buffer.from(String(b ?? ''), 'utf8')
  return x.length === y.length && timingSafeEqual(x, y)
}

// Checkout success handler: signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret).
export function verifyPaymentSignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false
  const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex')
  return safeEqualHex(expected, signature)
}

// Webhooks: signature = HMAC_SHA256(raw request body, webhook_secret).
export function verifyWebhookSignature({ body, signature, secret }) {
  if (!body || !signature || !secret) return false
  const expected = createHmac('sha256', secret).update(body).digest('hex')
  return safeEqualHex(expected, signature)
}

export function createRazorpayClient({ keyId, keySecret, fetchImpl = fetch, baseUrl = 'https://api.razorpay.com/v1' }) {
  const auth = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64')

  async function call(path, { method = 'GET', body } = {}) {
    let res
    try {
      res = await fetchImpl(`${baseUrl}${path}`, {
        method,
        headers: { Authorization: auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15_000),
      })
    } catch (err) {
      throw new HttpError(502, 'payment_provider_unreachable', 'The payment service could not be reached. Please try again.', { cause: err })
    }
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      const status = res.status === 401 ? 'payment_misconfigured' : 'payment_provider_error'
      throw new HttpError(502, status, 'The payment service rejected the request. Please try again.', {
        cause: new Error(`razorpay ${res.status}: ${data?.error?.description ?? 'unknown'}`),
      })
    }
    return data
  }

  return {
    keyId,
    createOrder: ({ amount, currency = 'INR', receipt, notes }) =>
      call('/orders', { method: 'POST', body: { amount, currency, receipt, notes } }),
    fetchPayment: (paymentId) => call(`/payments/${encodeURIComponent(paymentId)}`),
  }
}
