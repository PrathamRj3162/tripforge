import { requireUser } from '../auth.js'
import { json, withApi } from '../http.js'

// GET /api/quota   (needs a Firebase ID token). Today's AI plan allowance for the signed-in user.
export function createQuotaHandler({ verifyIdToken, getQuotaStatus, log }) {
  return withApi({ route: 'quota', methods: ['GET'] }, async (request) => {
    const user = await requireUser(request, verifyIdToken)
    return json(await getQuotaStatus({ uid: user.uid }))
  }, { log })
}
