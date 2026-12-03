import { FiArrowUpRight, FiStar } from 'react-icons/fi'
import PlacePhoto from '@/components/custom/PlacePhoto'
import { mapsSearchUrl } from '@/lib/itinerary'

export default function PlaceCardItem({ place, destination }) {
  return (
    <a
      href={mapsSearchUrl(`${place.placeName}, ${destination}`)}
      target='_blank'
      rel='noopener noreferrer'
      className='group flex gap-4 rounded-2xl border border-gray-100 bg-white p-3 transition-all hover:border-gray-200 hover:shadow-sm'
    >
      <PlacePhoto
        query={`${place.placeName}, ${destination}`}
        alt={place.placeName}
        showCredit={false}
        className='h-24 w-24 shrink-0 rounded-xl'
      />
      <div className='min-w-0 flex-1 py-0.5'>
        <div className='flex items-start justify-between gap-2'>
          <p className='font-semibold leading-snug text-gray-900'>{place.placeName}</p>
          <FiArrowUpRight className='no-print mt-0.5 h-4 w-4 shrink-0 text-gray-300 transition-colors group-hover:text-brand' />
        </div>
        <p className='mt-1 text-sm leading-relaxed text-gray-500 line-clamp-2'>{place.placeDetails}</p>
        <div className='mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500'>
          {place.ticketPricing && <span>{place.ticketPricing}</span>}
          {typeof place.rating === 'number' && place.rating > 0 && (
            <span className='inline-flex items-center gap-1'><FiStar className='h-3 w-3 fill-amber-400 text-amber-400' />{place.rating.toFixed(1)}</span>
          )}
        </div>
      </div>
    </a>
  )
}
