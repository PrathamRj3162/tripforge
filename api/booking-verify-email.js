import { createBookingHandler } from '../server/handlers/bookings.js'
import { realDeps } from '../server/runtime.js'

export default { fetch: createBookingHandler({ route: 'booking-verify-email', ...realDeps }) }
