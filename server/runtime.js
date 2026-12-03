import { readCache, writeCache } from './cache.js'
import { getConfig, requireEnv } from './config.js'
import { getAdmin } from './firebaseAdmin.js'
import { createGeminiCaller } from './gemini.js'
import { createBookingService } from './bookings.js'
import { createMailer } from './email.js'
import { createRazorpayClient } from './payments.js'
import { createPlacesClient } from './places.js'
import { consumeQuota, getQuotaStatus as readQuotaStatus, refundQuota } from './quota.js'
import { saveTrip } from './trips.js'
import { createTripService } from './tripService.js'
import { toGeminiSchema } from './tripSchema.js'

// Wires the real services into the handlers. Nothing here starts until a request needs it,
// so a request without a login is answered (401) before any key is touched.

// getAdmin() failing is a server problem (500). Only a failing verifyIdToken() means "bad token" (401).
export async function verifyIdToken(token) {
  const { auth } = await getAdmin()
  return auth.verifyIdToken(token)
}

let tripService
export async function getTripService() {
  if (tripService) return tripService
  const config = getConfig()
  const apiKey = requireEnv('GEMINI_API_KEY')
  const { db } = await getAdmin()
  tripService = createTripService({
    config,
    geminiSchema: toGeminiSchema(),
    callModel: createGeminiCaller({ apiKey }),
    readCache: (key) => readCache({ db, key }),
    writeCache: (key, plan, model) => writeCache({ db, key, plan, model, ttlMs: config.cacheTtlMs }),
    consumeQuota: ({ uid }) => consumeQuota({ db, uid, userLimit: config.dailyTripLimit, globalLimit: config.globalDailyTripLimit }),
    refundQuota: ({ uid, day }) => refundQuota({ db, uid, day }),
    saveTrip: (args) => saveTrip({ db, ...args }),
  })
  return tripService
}

let places
export function getPlaces() {
  if (!places) places = createPlacesClient({ apiKey: requireEnv('GOOGLE_PLACES_API_KEY'), types: getConfig().placesTypes })
  return places
}

export async function getQuotaStatus({ uid }) {
  const { db } = await getAdmin()
  return readQuotaStatus({ db, uid, userLimit: getConfig().dailyTripLimit })
}

let bookingService
export async function getBookingService() {
  if (bookingService) return bookingService
  const keyId = requireEnv('RAZORPAY_KEY_ID')
  const keySecret = requireEnv('RAZORPAY_KEY_SECRET')
  const mailer = createMailer({ apiKey: requireEnv('RESEND_API_KEY'), from: process.env.RESEND_FROM || undefined })
  const { db } = await getAdmin()
  bookingService = createBookingService({
    db,
    mailer,
    razorpay: createRazorpayClient({ keyId, keySecret }),
    keySecret,
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || null,
  })
  return bookingService
}

export const realDeps = { verifyIdToken, getTripService, getPlaces, getQuotaStatus, getBookingService }
