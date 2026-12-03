import { createRazorpayWebhookHandler } from '../server/handlers/bookings.js'
import { realDeps } from '../server/runtime.js'

export default { fetch: createRazorpayWebhookHandler(realDeps) }
