// Formatting shared by the browser and the server (emails), so both read the same.

// "+919876543210" -> "+91 98765 43210". Other countries keep the E.164 form.
export function formatPhone(e164) {
  const s = String(e164 ?? '')
  const m = /^\+91(\d{5})(\d{5})$/.exec(s)
  return m ? `+91 ${m[1]} ${m[2]}` : s
}

export const formatDateTimeIn = (date) =>
  new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(date) + ' IST'
