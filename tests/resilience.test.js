import test from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../server/errors.js'
import { createQuotaHandler } from '../server/handlers/quota.js'
import { consumeQuota, getQuotaStatus } from '../server/quota.js'
import { backoffMs, createTripService } from '../server/tripService.js'
import { createFakeDb } from './helpers/fakeDb.js'
import { makeTrip, silentLog, validInput } from './helpers/trip.js'

const apiError = (status, message = 'upstream') => Object.assign(new Error(message), { status })

function setup({ responses, config = {} }) {
  const calls = []
  const sleeps = []
  const refunds = []
  const queue = [...responses]
  const service = createTripService({
    config: {
      geminiModel: 'm1', geminiFallbackModels: ['m2'], geminiThinkingLevel: 'low',
      modelTimeoutMs: 45_000, totalBudgetMs: 80_000, transientRetries: 1, retryBaseMs: 1_000, ...config,
    },
    geminiSchema: { type: 'object' },
    callModel: async (args) => {
      calls.push(args.model)
      const next = queue.shift()
      if (next instanceof Error) throw next
      return JSON.stringify(next)
    },
    readCache: async () => null,
    writeCache: async () => {},
    consumeQuota: async () => ({ ok: true, remaining: 4, day: '2026-12-03' }),
    refundQuota: async (args) => { refunds.push(args) },
    saveTrip: async () => 'trip1',
    sleep: async (ms) => { sleeps.push(ms) },
  })
  return { service, calls, sleeps, refunds }
}
const run = (ctx) => ctx.service.generate({ uid: 'u1', input: validInput() })

test('backoff doubles per attempt and stays within +-25% jitter', () => {
  assert.equal(backoffMs(0, 1000, () => 0.5), 1000)
  assert.equal(backoffMs(1, 1000, () => 0.5), 2000)
  assert.equal(backoffMs(0, 1000, () => 0), 750)
  assert.equal(backoffMs(0, 1000, () => 1), 1250)
})

test('a 503 "high demand" is retried once on the same model after a backoff', async () => {
  const ctx = setup({ responses: [apiError(503, 'This model is currently experiencing high demand'), makeTrip(2)] })
  const result = await run(ctx)
  assert.equal(result.model, 'm1')
  assert.deepEqual(ctx.calls, ['m1', 'm1'])
  assert.equal(ctx.sleeps.length, 1)
  assert.ok(ctx.sleeps[0] >= 750 && ctx.sleeps[0] <= 1250)
})

test('a second 503 moves on to the fallback model', async () => {
  const ctx = setup({ responses: [apiError(503), apiError(503), makeTrip(2)] })
  const result = await run(ctx)
  assert.equal(result.model, 'm2')
  assert.deepEqual(ctx.calls, ['m1', 'm1', 'm2'])
})

test('when every model stays at 503 the user gets ai_busy (503 + Retry-After), not a generic failure, and the quota is refunded', async () => {
  const ctx = setup({ responses: [apiError(503), apiError(503), apiError(503), apiError(503)] })
  await assert.rejects(run(ctx), (err) => {
    assert.ok(err instanceof HttpError)
    assert.equal(err.status, 503)
    assert.equal(err.code, 'ai_busy')
    assert.equal(err.headers['Retry-After'], '30')
    return true
  })
  assert.equal(ctx.refunds.length, 1)
})

test('a 503 that only says UNAVAILABLE in its message also maps to ai_busy', async () => {
  const ctx = setup({ responses: [new Error('{"error":{"status":"UNAVAILABLE"}}'), new Error('UNAVAILABLE'), new Error('UNAVAILABLE'), new Error('UNAVAILABLE')] })
  await assert.rejects(run(ctx), { code: 'ai_busy' })
})

test('non-transient errors (500) are not retried on the same model', async () => {
  const ctx = setup({ responses: [apiError(500), makeTrip(2)] })
  await run(ctx)
  assert.deepEqual(ctx.calls, ['m1', 'm2'])
  assert.equal(ctx.sleeps.length, 0)
})

test('transientRetries: 0 disables the same-model retry', async () => {
  const ctx = setup({ responses: [apiError(503), makeTrip(2)], config: { transientRetries: 0 } })
  await run(ctx)
  assert.deepEqual(ctx.calls, ['m1', 'm2'])
})

test('getQuotaStatus reports what consumeQuota has used, without spending any', async () => {
  const db = createFakeDb()
  const now = new Date('2026-12-03T10:00:00Z')
  const fresh = await getQuotaStatus({ db, uid: 'u1', now, userLimit: 8 })
  assert.deepEqual({ used: fresh.used, remaining: fresh.remaining, limit: fresh.limit }, { used: 0, remaining: 8, limit: 8 })
  await consumeQuota({ db, uid: 'u1', now, userLimit: 8, globalLimit: 100 })
  await consumeQuota({ db, uid: 'u1', now, userLimit: 8, globalLimit: 100 })
  const after = await getQuotaStatus({ db, uid: 'u1', now, userLimit: 8 })
  assert.equal(after.used, 2)
  assert.equal(after.remaining, 6)
  assert.equal(after.resetsInSec, 14 * 3600)
  assert.equal((await getQuotaStatus({ db, uid: 'u1', now, userLimit: 8 })).used, 2)
})

test('GET /api/quota needs a login and returns the status for that user', async () => {
  const seen = []
  const handler = createQuotaHandler({
    verifyIdToken: async (t) => { if (t === 'good') return { uid: 'u9' }; throw new Error('bad') },
    getQuotaStatus: async ({ uid }) => { seen.push(uid); return { limit: 8, used: 3, remaining: 5 } },
    log: silentLog,
  })
  const anon = await handler(new Request('http://x/api/quota'))
  assert.equal(anon.status, 401)
  const ok = await handler(new Request('http://x/api/quota', { headers: { Authorization: 'Bearer good' } }))
  assert.equal(ok.status, 200)
  assert.deepEqual(await ok.json(), { limit: 8, used: 3, remaining: 5 })
  assert.deepEqual(seen, ['u9'])
  const post = await handler(new Request('http://x/api/quota', { method: 'POST', headers: { Authorization: 'Bearer good' } }))
  assert.equal(post.status, 405)
})
