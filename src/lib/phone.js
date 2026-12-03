import { PhoneAuthProvider, RecaptchaVerifier, linkWithCredential, updatePhoneNumber } from 'firebase/auth'
import { auth } from './firebase'

// SMS one-time code through Firebase Phone Auth. The verified number is attached to the
// signed-in Google account, so the server sees it as the `phone_number` claim of the ID token.
let verifier

function getVerifier(containerId) {
  if (!verifier) verifier = new RecaptchaVerifier(auth, containerId, { size: 'invisible' })
  return verifier
}

export function resetVerifier() {
  try { verifier?.clear() } catch { /* already gone */ }
  verifier = null
}

export async function sendSmsCode(phone, containerId) {
  const provider = new PhoneAuthProvider(auth)
  try {
    return await provider.verifyPhoneNumber(phone, getVerifier(containerId))
  } catch (err) {
    resetVerifier()
    throw err
  }
}

export async function confirmSmsCode(verificationId, code) {
  const credential = PhoneAuthProvider.credential(verificationId, code)
  const user = auth.currentUser
  if (user.phoneNumber) await updatePhoneNumber(user, credential)
  else await linkWithCredential(user, credential)
  await user.getIdToken(true) // the next API call must carry the new phone_number claim
  return user.phoneNumber
}

const MESSAGES = {
  'auth/invalid-phone-number': 'That phone number doesn’t look right.',
  'auth/missing-phone-number': 'Enter your phone number.',
  'auth/too-many-requests': 'Too many attempts. Please try again later.',
  'auth/quota-exceeded': 'SMS limit reached for today. Please try again later.',
  'auth/invalid-verification-code': 'That code isn’t right. Check the SMS and try again.',
  'auth/code-expired': 'That code has expired. Send a new one.',
  'auth/credential-already-in-use': 'This number is already linked to another TripForge account.',
  'auth/account-exists-with-different-credential': 'This number is already linked to another TripForge account.',
  'auth/operation-not-allowed': 'Phone verification isn’t available right now. Please try again later.',
  'auth/captcha-check-failed': 'Security check failed. Refresh the page and try again.',
  'auth/requires-recent-login': 'For your security, sign out and sign in again, then retry.',
  'auth/billing-not-enabled': 'SMS verification isn’t available right now. Please try again later.',
}

export const phoneErrorMessage = (err) => MESSAGES[err?.code] ?? 'Phone verification failed. Please try again.'
