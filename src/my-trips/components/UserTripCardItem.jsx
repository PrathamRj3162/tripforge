import { Link } from 'react-router-dom'
import { FiTrash2 } from 'react-icons/fi'
import PlacePhoto from '@/components/custom/PlacePhoto'
import { BUDGET_OPTIONS, TRAVELER_OPTIONS, optionTitle } from '@/constants/options'

function created(trip) {
  const d = trip.createdAt?.toDate?.()
  return d ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null
}

export default function UserTripCardItem({ trip, onDelete }) {
  const [city, ...region] = String(trip.destination).split(',')
  const trav = TRAVELER_OPTIONS.find((t) => t.id === trip.travelers)?.title ?? trip.travelers
  const date = created(trip)
  return (
    <div className='group relative'>
      <Link to={`/view-trip/${trip.id}`} className='block'>
        <PlacePhoto query={trip.destination} alt={trip.destination} showCredit={false} className='aspect-[4/3] w-full rounded-2xl' />
        <div className='mt-3 flex items-start justify-between gap-3'>
          <div className='min-w-0'>
            <p className='truncate font-semibold text-gray-900'>{city}</p>
            {region.length > 0 && <p className='truncate text-sm text-gray-400'>{region.join(',').trim()}</p>}
          </div>
          {date && <span className='shrink-0 pt-0.5 text-xs text-gray-400'>{date}</span>}
        </div>
        <p className='mt-1 text-sm text-gray-500'>
          {trip.days} {trip.days === 1 ? 'day' : 'days'} · {optionTitle(BUDGET_OPTIONS, trip.budget)} · {trav}
        </p>
      </Link>
      <button
        type='button'
        onClick={onDelete}
        aria-label={`Delete trip to ${trip.destination}`}
        className='absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-gray-500 opacity-100 shadow-sm transition-opacity hover:text-red-600 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100'
      >
        <FiTrash2 className='h-4 w-4' />
      </button>
    </div>
  )
}
