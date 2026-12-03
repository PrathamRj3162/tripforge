import { formatPhone } from '../shared/format.js'
import { HttpError } from './errors.js'

// Transactional email through Resend's REST API. Templates are plain, table-based HTML that
// renders the same in Gmail, Outlook and Apple Mail, with a text part for every message.

const escape = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export const formatInr = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(paise / 100)

function layout({ preheader, body }) {
  return `<!doctype html><html><body style="margin:0;background:#f5f5f4;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#14161a">
<span style="display:none;max-height:0;overflow:hidden">${escape(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px">
<tr><td style="font-size:18px;font-weight:700;letter-spacing:-0.01em;padding-bottom:24px">TripForge</td></tr>
${body}
</table>
<p style="font-size:12px;color:#8a8f98;margin:16px 0 0">TripForge · tripforge-travel.vercel.app</p>
</td></tr></table></body></html>`
}

export function otpEmail({ name, code, destination }) {
  const first = String(name ?? '').split(' ')[0] || 'there'
  return {
    subject: `${code} is your TripForge verification code`,
    text: `Hi ${first},\n\nYour verification code for the ${destination} booking is ${code}. It expires in 10 minutes.\n\nIf you didn't request this, you can ignore this email.\n\nTripForge`,
    html: layout({
      preheader: `Your code is ${code}. It expires in 10 minutes.`,
      body: `<tr><td style="font-size:15px;line-height:1.6">Hi ${escape(first)},<br>Use this code to confirm your email for the <strong>${escape(destination)}</strong> booking.</td></tr>
<tr><td style="padding:24px 0"><div style="font-size:32px;font-weight:700;letter-spacing:8px;background:#f5f5f4;border-radius:12px;padding:16px;text-align:center">${escape(code)}</div></td></tr>
<tr><td style="font-size:13px;color:#5f6670;line-height:1.6">The code expires in 10 minutes. If you didn't request it, you can ignore this email.</td></tr>`,
    }),
  }
}

export function confirmationEmail({ booking }) {
  const rows = [
    ['Reference', booking.reference],
    ['Destination', booking.destination],
    ['Start date', booking.startDate],
    ['Length', `${booking.days} ${booking.days === 1 ? 'day' : 'days'}`],
    ['Travellers', String(booking.travelers)],
    ...(booking.hotelName ? [['Preferred hotel', booking.hotelName]] : []),
    ['Deposit paid', formatInr(booking.amount)],
    ['Payment ID', booking.paymentId],
    ['Mobile', formatPhone(booking.contact?.phone)],
  ]
  const first = String(booking.contact?.name ?? '').split(' ')[0] || 'there'
  return {
    subject: `Booking confirmed: ${booking.destination} (${booking.reference})`,
    text: `Hi ${first},\n\nWe've received your deposit and your booking request is confirmed.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nOur travel desk will confirm hotel availability and send the final itinerary within 24 hours. The deposit is adjusted against your final invoice.\n\nTripForge`,
    html: layout({
      preheader: `Booking ${booking.reference} confirmed. Deposit of ${formatInr(booking.amount)} received.`,
      body: `<tr><td style="font-size:22px;font-weight:700;padding-bottom:8px">Booking confirmed</td></tr>
<tr><td style="font-size:15px;line-height:1.6;padding-bottom:20px">Hi ${escape(first)}, we've received your deposit. Our travel desk will confirm hotel availability and send your final itinerary within 24 hours.</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;border-top:1px solid #eee">
${rows.map(([k, v]) => `<tr><td style="padding:10px 0;border-bottom:1px solid #eee;color:#5f6670">${escape(k)}</td><td style="padding:10px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600">${escape(v)}</td></tr>`).join('')}
</table></td></tr>
<tr><td style="font-size:13px;color:#5f6670;line-height:1.6;padding-top:20px">The deposit is adjusted against your final invoice. Reply to this email with any changes.</td></tr>`,
    }),
  }
}

export function createMailer({ apiKey, from = 'TripForge <onboarding@resend.dev>', fetchImpl = fetch }) {
  return {
    async send({ to, subject, html, text }) {
      let res
      try {
        res = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from, to: [to], subject, html, text }),
          signal: AbortSignal.timeout(10_000),
        })
      } catch (err) {
        throw new HttpError(502, 'email_unreachable', 'We couldn’t send the email. Please try again.', { cause: err })
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        // Without a verified domain, Resend only delivers to the account owner's own address.
        if (res.status === 403 && /own email|verify a domain/i.test(String(data?.message))) {
          throw new HttpError(422, 'email_not_deliverable', 'Email delivery to this address isn’t enabled yet. Use the email address registered with our mail provider, or contact support.', {
            cause: new Error(`resend 403: ${data?.message}`),
          })
        }
        throw new HttpError(502, 'email_failed', 'We couldn’t send the email. Please try again.', { cause: new Error(`resend ${res.status}: ${data?.message ?? 'unknown'}`) })
      }
      return data.id
    },
  }
}
