import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyLoadError } from '../src/lib/loadError.js'
import { dayRouteUrl, itineraryToText, mapsSearchUrl } from '../src/lib/itinerary.js'
import { makeTrip } from './helpers/trip.js'

test('a Firestore permission error is "denied", not "trip not found"', () => {
  assert.equal(classifyLoadError({ code: 'permission-denied' }, true), 'denied')
  assert.equal(classifyLoadError({ code: 'unauthenticated' }, true), 'denied')
})

test('network failures are "offline" so the page offers a retry', () => {
  assert.equal(classifyLoadError({ code: 'unavailable' }, true), 'offline')
  assert.equal(classifyLoadError({ code: 'deadline-exceeded' }, true), 'offline')
  assert.equal(classifyLoadError({ code: 'internal' }, false), 'offline')
})

test('anything else is a generic, retryable error', () => {
  assert.equal(classifyLoadError(new Error('boom'), true), 'error')
  assert.equal(classifyLoadError(undefined, true), 'error')
})

test('itineraryToText lists every day and stop in order, plus hotels and a disclaimer', () => {
  const trip = { destination: 'Lisbon, Portugal', days: 2, budget: 'cheap', travelers: 'solo', plan: makeTrip(2) }
  const text = itineraryToText(trip, { budgetLabel: 'Cheap', travelersLabel: 'Just Me' })
  assert.match(text, /^Lisbon, Portugal: 2 days, Cheap budget, Just Me/)
  assert.ok(text.indexOf('Day 1') < text.indexOf('Day 2'))
  for (const day of trip.plan.itinerary) for (const p of day.plan) assert.ok(text.includes(p.placeName))
  assert.match(text, /\nHotels\n/)
  assert.match(text, /AI-generated/)
})

test('dayRouteUrl builds one Maps directions link through all stops of a day', () => {
  const day = { day: 1, plan: [{ placeName: 'A' }, { placeName: 'B' }, { placeName: 'C' }] }
  const url = new URL(dayRouteUrl(day, 'Rome'))
  assert.equal(url.hostname, 'www.google.com')
  assert.equal(url.searchParams.get('origin'), 'A, Rome')
  assert.equal(url.searchParams.get('destination'), 'C, Rome')
  assert.equal(url.searchParams.get('waypoints'), 'B, Rome')
  assert.equal(dayRouteUrl({ plan: [{ placeName: 'Solo' }] }, 'Rome'), mapsSearchUrl('Solo, Rome'))
  assert.equal(dayRouteUrl({ plan: [] }, 'Rome'), null)
})
