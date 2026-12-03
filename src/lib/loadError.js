// Firestore error codes -> what actually went wrong. Only a successful read of a missing
// document means "not found"; everything else is a different, fixable problem.
export function classifyLoadError(err, online = typeof navigator === 'undefined' ? true : navigator.onLine) {
  const code = String(err?.code ?? '')
  if (code === 'permission-denied' || code === 'unauthenticated') return 'denied'
  if (code === 'unavailable' || code === 'deadline-exceeded' || online === false) return 'offline'
  return 'error'
}
