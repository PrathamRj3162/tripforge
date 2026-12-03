import { cacheKey } from './cache.js'
import { HttpError } from './errors.js'
import { getErrorStatus } from './gemini.js'
import { buildPrompt, buildRepairPrompt, SYSTEM_INSTRUCTION } from './prompt.js'
import { parseTrip, parseTripText } from './tripSchema.js'

// Statuses that mean "this model cannot help right now": try the next model.
const TRY_NEXT_MODEL = new Set([404, 429, 500, 502, 503, 504])
// Statuses that usually clear up within seconds: worth one short, backed-off retry on the same model.
const TRANSIENT = new Set([429, 503])

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Exponential backoff with +-25% jitter, so many clients do not retry in lockstep.
export function backoffMs(attempt, baseMs, random = Math.random) {
  const raw = baseMs * 2 ** attempt
  return Math.round(raw * (0.75 + random() * 0.5))
}

function mapModelError(err) {
  if (err instanceof HttpError) return err
  const status = getErrorStatus(err)
  if (status === 401 || status === 403) {
    return new HttpError(502, 'ai_auth_failed', 'The trip planner is temporarily unavailable. Please try again later.', { cause: err })
  }
  if (status === 429 || status === 503) {
    return new HttpError(503, 'ai_busy', 'We’re seeing heavy traffic right now. Please try again in a minute.', {
      headers: { 'Retry-After': status === 503 ? '30' : '60' }, cause: err,
    })
  }
  if (status === 404) {
    return new HttpError(502, 'ai_model_unavailable', 'The trip planner is temporarily unavailable. Please try again later.', { cause: err })
  }
  if (status === 504) {
    return new HttpError(504, 'ai_timeout', 'Building your plan took too long. Please try again.', { cause: err })
  }
  return new HttpError(502, 'ai_failed', 'We couldn’t build your plan. Please try again.', { cause: err })
}

function quotaError(quota) {
  const headers = { 'Retry-After': String(quota.retryAfterSec) }
  const details = { retryAfterSec: quota.retryAfterSec }
  if (quota.scope === 'global') {
    return new HttpError(429, 'ai_capacity_reached', 'We’ve hit today’s planning capacity. Please try again tomorrow. Popular destinations may still be available.', { headers, details })
  }
  return new HttpError(429, 'daily_limit_reached', `You’ve used all ${quota.limit} of today’s trip plans. Your allowance resets at midnight UTC.`, { headers, details })
}

// Tries each model in turn. A reply that fails validation gets ONE repair retry in total
// (it costs a request, so it is limited). Stops when the time budget is used up.
async function generateWithFallback({ input, config, callModel, geminiSchema, now, sleep }) {
  const models = [config.geminiModel, ...config.geminiFallbackModels]
  const basePrompt = buildPrompt(input)
  const deadline = now().getTime() + config.totalBudgetMs
  let repairUsed = false
  let lastError = null
  const maxTransient = config.transientRetries ?? 0
  const retryBaseMs = config.retryBaseMs ?? 1_500

  for (const model of models) {
    let prompt = basePrompt
    let transientUsed = 0
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remaining = deadline - now().getTime()
      if (remaining < 5_000) throw lastError ? mapModelError(lastError) : new HttpError(504, 'ai_timeout', 'Building your plan took too long. Please try again.')
      try {
        const text = await callModel({
          model,
          system: SYSTEM_INSTRUCTION,
          prompt,
          schema: geminiSchema,
          thinkingLevel: config.geminiThinkingLevel,
          timeoutMs: Math.min(config.modelTimeoutMs, remaining),
        })
        const parsed = parseTripText(text, { days: input.days })
        if (parsed.ok) return { plan: parsed.data, model }
        lastError = new HttpError(502, 'bad_model_output', 'We couldn’t build a complete plan. Please try again.', {
          cause: new Error(parsed.issues.join('; ')),
        })
        if (repairUsed) break
        repairUsed = true
        prompt = buildRepairPrompt(basePrompt, parsed.issues)
      } catch (err) {
        const status = getErrorStatus(err)
        if (!TRY_NEXT_MODEL.has(status)) throw mapModelError(err)
        lastError = err
        if (TRANSIENT.has(status) && transientUsed < maxTransient) {
          const wait = backoffMs(transientUsed, retryBaseMs)
          // Only wait if a retry would still leave a useful slice of the time budget.
          if (deadline - now().getTime() - wait >= 15_000) {
            transientUsed += 1
            await sleep(wait)
            attempt -= 1 // a transient retry does not use up the repair attempt
            continue
          }
        }
        break
      }
    }
  }
  throw mapModelError(lastError)
}

// Orchestrates one request: cache -> daily quota -> Gemini (validated) -> cache + save.
// Every dependency is injected, so the whole flow is unit-tested without Google or Firebase.
export function createTripService({
  config, geminiSchema, callModel, readCache, writeCache, consumeQuota, refundQuota, saveTrip,
  now = () => new Date(), sleep = defaultSleep,
}) {
  return {
    async generate({ uid, input }) {
      const key = cacheKey(input)

      if (!input.fresh) {
        const cached = await readCache(key)
        if (cached && parseTrip(cached, { days: input.days }).ok) {
          const tripId = await saveTrip({ uid, input, plan: cached, model: 'cache', cached: true })
          return { tripId, cached: true, model: 'cache', remainingToday: null }
        }
      }

      const quota = await consumeQuota({ uid })
      if (!quota.ok) throw quotaError(quota)

      let result
      try {
        result = await generateWithFallback({ input, config, callModel, geminiSchema, now, sleep })
      } catch (err) {
        await refundQuota({ uid, day: quota.day }).catch(() => {}) // the user got nothing, so give it back
        throw err
      }

      await Promise.resolve(writeCache(key, result.plan, result.model)).catch(() => {}) // a cache miss is not fatal
      const tripId = await saveTrip({ uid, input, plan: result.plan, model: result.model, cached: false })
      return { tripId, cached: false, model: result.model, remainingToday: quota.remaining }
    },
  }
}
