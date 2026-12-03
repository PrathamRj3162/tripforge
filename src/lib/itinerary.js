// Plain-text version of a trip, for "Copy itinerary" (paste into notes, WhatsApp, email).
export function itineraryToText(trip, { budgetLabel = trip.budget, travelersLabel = trip.travelers } = {}) {
  const lines = []
  const days = trip.plan?.itinerary ?? []
  lines.push(`${trip.destination}: ${trip.days} ${trip.days === 1 ? 'day' : 'days'}, ${budgetLabel} budget, ${travelersLabel}`)
  if (trip.plan?.summary) lines.push('', trip.plan.summary)
  for (const day of days) {
    lines.push('', `Day ${day.day}${day.theme ? `: ${day.theme}` : ''}`)
    for (const p of day.plan ?? []) {
      const meta = [p.bestTime, p.ticketPricing].filter(Boolean).join(' · ')
      lines.push(`- ${p.placeName}${meta ? ` (${meta})` : ''}`)
      if (p.travelTime) lines.push(`  Getting there: ${p.travelTime}`)
    }
  }
  const hotels = trip.plan?.hotels ?? []
  if (hotels.length) {
    lines.push('', 'Hotels')
    for (const h of hotels) lines.push(`- ${h.hotelName}, ${h.price}${h.rating ? `, ${h.rating}★` : ''}`)
  }
  lines.push('', 'Planned with TripForge. AI-generated: check opening hours and prices before you go.')
  return lines.join('\n')
}

export const mapsSearchUrl = (query) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query)

// One Google Maps directions link through every stop of a day, in order (Maps allows up to 9 waypoints).
export function dayRouteUrl(day, destination) {
  const stops = (day.plan ?? []).map((p) => `${p.placeName}, ${destination}`)
  if (stops.length < 2) return stops.length ? mapsSearchUrl(stops[0]) : null
  const params = new URLSearchParams({ api: '1', origin: stops[0], destination: stops[stops.length - 1], travelmode: 'transit' })
  const middle = stops.slice(1, -1).slice(0, 9)
  if (middle.length) params.set('waypoints', middle.join('|'))
  return `https://www.google.com/maps/dir/?${params.toString()}`
}
