// Values shared by the browser and the server, so the two can never disagree.
export const MIN_DAYS = 1
export const MAX_DAYS = 7
export const BUDGET_IDS = ['cheap', 'moderate', 'luxury']
export const TRAVELER_IDS = ['solo', 'couple', 'family', 'friends']

// Booking deposit, in paise (₹1 = 100 paise), per traveller, by budget tier.
// The browser shows it; the server alone decides what is charged.
export const DEPOSIT_PER_TRAVELER_PAISE = { cheap: 49900, moderate: 99900, luxury: 249900 }
export const MAX_BOOKING_TRAVELERS = 12
export const depositFor = (budget, travelers) => (DEPOSIT_PER_TRAVELER_PAISE[budget] ?? 0) * travelers
