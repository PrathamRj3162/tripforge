import { useState } from 'react'
import { FiNavigation } from 'react-icons/fi'
import { dayRouteUrl } from '@/lib/itinerary'
import PlaceCardItem from './PlaceCardItem'

function DayTimeline({ day, destination }) {
  const route = dayRouteUrl(day, destination)
  return (
    <section className='print-break-avoid'>
      <div className='mb-5 flex flex-wrap items-end justify-between gap-3'>
        <div>
          <p className='text-xs font-semibold uppercase tracking-[0.16em] text-brand'>Day {day.day}</p>
          {day.theme && <h3 className='mt-0.5 text-xl font-bold text-gray-900'>{day.theme}</h3>}
        </div>
        {route && (
          <a href={route} target='_blank' rel='noopener noreferrer' className='no-print inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-900'>
            <FiNavigation className='h-3.5 w-3.5' /> Route for the day
          </a>
        )}
      </div>
      <ol className='relative'>
        {day.plan?.map((place, i) => (
          <li key={`${place.placeName}-${i}`} className='relative grid grid-cols-[1.75rem_1fr] gap-x-4 pb-2'>
            {/* the rail */}
            <div className='flex flex-col items-center'>
              <span className='z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-ink text-[11px] font-bold text-white ring-1 ring-gray-200'>
                {i + 1}
              </span>
              {i < day.plan.length - 1 && <span className='w-px flex-1 bg-gray-200' />}
            </div>
            <div className='min-w-0 pb-4'>
              {place.bestTime && <p className='mb-1.5 text-xs font-medium text-gray-400'>{place.bestTime}</p>}
              <PlaceCardItem place={place} destination={destination} />
              {i < day.plan.length - 1 && day.plan[i + 1]?.travelTime && (
                <p className='mt-3 text-xs text-gray-400'>↓ {day.plan[i + 1].travelTime} to the next stop</p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

export default function PlacesToVisit({ trip }) {
  const days = trip.plan?.itinerary ?? []
  const [selected, setSelected] = useState('all')
  if (!days.length) return null
  const shown = selected === 'all' ? days : days.filter((d) => d.day === selected)

  return (
    <div className='mb-16'>
      <div className='mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4'>
        <h2 className='text-2xl font-bold text-gray-900'>Itinerary</h2>
        <div className='no-print -mx-1 flex gap-1 overflow-x-auto px-1' role='tablist' aria-label='Choose a day'>
          {['all', ...days.map((d) => d.day)].map((key) => {
            const active = selected === key
            return (
              <button
                key={key}
                type='button'
                role='tab'
                aria-selected={active}
                onClick={() => setSelected(key)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${active ? 'bg-ink text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'}`}
              >
                {key === 'all' ? 'All days' : `Day ${key}`}
              </button>
            )
          })}
        </div>
      </div>
      <div className='grid gap-14 lg:grid-cols-2 lg:gap-x-12'>
        {shown.map((day) => <DayTimeline key={day.day} day={day} destination={trip.destination} />)}
      </div>
    </div>
  )
}
