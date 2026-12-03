// Amounts are stored in paise (₹1 = 100 paise), the unit Razorpay uses.
export const formatInr = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0 }).format((paise ?? 0) / 100)
