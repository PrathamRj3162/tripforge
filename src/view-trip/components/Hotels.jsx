import HotelCardItem from './HotelCardItem'

export default function Hotels({ trip }) {
  if (!trip.plan?.hotels?.length) return null
  return (
    <div className='mb-12 print-break-avoid'>
      <div className='mb-6 flex items-end justify-between gap-4 border-b border-gray-100 pb-4'>
        <div>
          <h2 className='text-2xl font-bold text-gray-900'>Where to stay</h2>
          <p className='mt-1 text-sm text-gray-500'>{trip.plan.hotels.length} options that fit your budget. Prices are estimates per night.</p>
        </div>
      </div>
      <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        {trip.plan.hotels.map((hotel, i) => <HotelCardItem hotel={hotel} destination={trip.destination} key={`${hotel.hotelName}-${i}`} />)}
      </div>
    </div>
  )
}
