import { createQuotaHandler } from '../server/handlers/quota.js'
import { realDeps } from '../server/runtime.js'

export default { fetch: createQuotaHandler(realDeps) }
