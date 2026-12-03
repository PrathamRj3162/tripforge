import { FiMapPin, FiStar } from 'react-icons/fi'
import PlacePhoto from '@/components/custom/PlacePhoto'
import { mapsSearchUrl } from '@/lib/itinerary'

export default function HotelCardItem({ hotel, destination }) {
  return (
    <a
      href={mapsSearchUrl(`${hotel.hotelName}, ${hotel.hotelAddress}`)}
      target='_blank'
      rel='noopener noreferrer'
      className='group block overflow-hidden rounded-2xl border border-gray-100 bg-white transition-all hover:border-gray-200 hover:shadow-md'
    >
      <PlacePhoto query={`${hotel.hotelName}, ${destination}`} alt={hotel.hotelName} className='h-44 w-full' />
      <div className='p-4'>
        <div className='flex items-start justify-between gap-3'>
          <p className='font-semibold leading-snug text-gray-900 line-clamp-1'>{hotel.hotelName}</p>
          {typeof hotel.rating === 'number' && hotel.rating > 0 && (
            <span className='inline-flex shrink-0 items-center gap-1 text-sm font-medium text-gray-700'>
              <FiStar className='h-3.5 w-3.5 fill-amber-400 text-amber-400' /> {hotel.rating.toFixed(1)}
            </span>
          )}
        </div>
        <p className='mt-1 flex items-center gap-1 truncate text-xs text-gray-400'>
          <FiMapPin className='h-3 w-3 shrink-0' /> {hotel.hotelAddress}
        </p>
        {hotel.description && <p className='mt-2 text-sm text-gray-500 line-clamp-2'>{hotel.description}</p>}
        <div className='mt-3 flex items-center justify-between border-t border-gray-50 pt-3'>
          <span className='font-semibold text-gray-900'>{hotel.price}<span className='ml-1 text-xs font-normal text-gray-400'>/ night</span></span>
          <span className='no-print text-xs font-semibold text-gray-400 transition-colors group-hover:text-brand'>View on Maps →</span>
        </div>
      </div>
    </a>
  )
}
