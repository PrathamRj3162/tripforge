import { createHash, randomInt, timingSafeEqual } from 'node:crypto'

// Six-digit one-time codes. Only a salted hash is stored, never the code itself.
export const OTP_TTL_MS = 10 * 60 * 1000
export const OTP_MAX_ATTEMPTS = 5
export const OTP_MAX_SENDS = 3
export const OTP_RESEND_COOLDOWN_MS = 30 * 1000

export const generateCode = (rand = randomInt) => String(rand(0, 1_000_000)).padStart(6, '0')

export const hashCode = (code, salt) => createHash('sha256').update(`${salt}:${code}`).digest('hex')

export function codeMatches(code, salt, expectedHash) {
  if (!/^\d{6}$/.test(String(code ?? ''))) return false
  const a = Buffer.from(hashCode(code, salt), 'hex')
  const b = Buffer.from(String(expectedHash ?? ''), 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
