import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FiArrowRight, FiArrowUpRight, FiClock, FiMapPin } from 'react-icons/fi'
import { FcGoogle } from 'react-icons/fc'
import { useAuth } from '@/context/AuthContext'

const img = (id) => `https://images.unsplash.com/${id}?w=900&q=70&auto=format&fit=crop`

// Each card starts a real plan: it opens /create-trip with the city and a sensible length filled in.
const QUICK_STARTS = [
  { city: 'Lisbon', place: 'Lisbon, Portugal', days: 3, note: 'Trams, tiles and pastéis', img: img('photo-1585208798174-6cedd86e019a') },
  { city: 'Kyoto', place: 'Kyoto, Japan', days: 4, note: 'Temples at first light', img: img('photo-1493976040374-85c8e12f0c0e') },
  { city: 'Bali', place: 'Bali, Indonesia', days: 5, note: 'Rice terraces and surf', img: img('photo-1537996194471-e657df975ab4') },
  { city: 'Paris', place: 'Paris, France', days: 3, note: 'Museums, bistros, the Seine', img: img('photo-1502602898657-3e91760cbb34') },
  { city: 'Jaipur', place: 'Jaipur, Rajasthan, India', days: 2, note: 'Forts and old bazaars', img: img('photo-1477587458883-47145ed94245') },
  { city: 'New York', place: 'New York, NY, USA', days: 4, note: 'Five boroughs on foot', img: img('photo-1538970272646-f61fabb3a8a2') },
]

// A real example of what the app produces, so visitors see the output before signing in.
const SAMPLE = {
  title: 'Lisbon, 3 days',
  meta: 'Comfortable budget · A couple',
  days: [
    {
      theme: 'Alfama and the old town',
      stops: [
        { time: '9:00', name: 'São Jorge Castle', detail: 'Go early for the view over the river before the tour groups arrive.', travel: null },
        { time: '11:30', name: 'Alfama backstreets', detail: 'Walk down through the lanes to the Fado Museum.', travel: '12 min walk' },
        { time: '14:00', name: 'Time Out Market', detail: 'Late lunch. Most stalls take cards.', travel: 'Tram 28, 20 min' },
        { time: '19:30', name: 'Miradouro de Santa Catarina', detail: 'Sunset with the locals, then dinner in Bica.', travel: '15 min walk' },
      ],
    },
    {
      theme: 'Belém and the riverfront',
      stops: [
        { time: '9:30', name: 'Jerónimos Monastery', detail: 'Buy the combined ticket online to skip the line.', travel: null },
        { time: '11:30', name: 'Pastéis de Belém', detail: 'The original custard tarts, two doors down.', travel: '3 min walk' },
        { time: '13:00', name: 'MAAT', detail: 'Walk the roof for free even if you skip the galleries.', travel: '15 min walk' },
        { time: '17:00', name: 'LX Factory', detail: 'Bookshops and dinner under the bridge.', travel: 'Tram 15, 10 min' },
      ],
    },
    {
      theme: 'A day in Sintra',
      stops: [
        { time: '8:30', name: 'Train from Rossio', detail: 'Trains run every 20 minutes. Sit on the left side.', travel: null },
        { time: '10:00', name: 'Pena Palace', detail: 'Book the 10:00 slot. Take the bus up and walk down.', travel: 'Bus 434, 15 min' },
        { time: '13:30', name: 'Quinta da Regaleira', detail: 'The initiation well is the highlight.', travel: '20 min walk' },
        { time: '18:00', name: 'Back to Lisbon', detail: 'Dinner in Príncipe Real.', travel: 'Train, 40 min' },
      ],
    },
  ],
}

function SampleItinerary() {
  const [day, setDay] = useState(0)
  const current = SAMPLE.days[day]
  return (
    <div className='rounded-3xl border border-gray-200/80 bg-white p-5 shadow-[0_24px_60px_-24px_rgba(20,22,26,0.25)] md:p-6'>
      <div className='flex items-start justify-between gap-4'>
        <div>
          <p className='font-display text-lg font-bold text-gray-900'>{SAMPLE.title}</p>
          <p className='text-xs text-gray-400'>{SAMPLE.meta}</p>
        </div>
        <span className='rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-gray-500'>Example</span>
      </div>
      <div className='mt-4 flex gap-1' role='tablist' aria-label='Example days'>
        {SAMPLE.days.map((d, i) => (
          <button
            key={d.theme}
            type='button'
            role='tab'
            aria-selected={day === i}
            onClick={() => setDay(i)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${day === i ? 'bg-ink text-white' : 'text-gray-500 hover:bg-gray-100'}`}
          >
            Day {i + 1}
          </button>
        ))}
      </div>
      <p className='mt-4 text-sm font-semibold text-gray-900'>{current.theme}</p>
      <ol className='mt-3'>
        {current.stops.map((s, i) => (
          <li key={s.name} className='grid grid-cols-[3rem_1rem_1fr] gap-x-3'>
            <span className='pt-0.5 text-right text-xs font-medium tabular-nums text-gray-400'>{s.time}</span>
            <span className='flex flex-col items-center'>
              <span className='mt-1.5 h-2 w-2 rounded-full bg-brand' />
              {i < current.stops.length - 1 && <span className='w-px flex-1 bg-gray-200' />}
            </span>
            <div className='pb-4'>
              <p className='text-sm font-semibold text-gray-900'>{s.name}</p>
              <p className='text-xs leading-relaxed text-gray-500'>{s.detail}</p>
              {current.stops[i + 1]?.travel && (
                <p className='mt-1.5 inline-flex items-center gap-1 text-[11px] text-gray-400'>
                  <FiClock className='h-3 w-3' /> {current.stops[i + 1].travel}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

export default function Hero() {
  const { user, signIn } = useAuth()
  const navigate = useNavigate()
  const start = (q) => navigate(`/create-trip?destination=${encodeURIComponent(q.place)}&days=${q.days}`)

  return (
    <div className='bg-white'>
      {/* Hero */}
      <section className='mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-14 md:px-10 lg:grid-cols-[1.05fr_1fr] lg:pt-20'>
        <div>
          <h1 className='text-[2.6rem] font-extrabold leading-[1.05] text-gray-900 md:text-6xl'>
            Plan the trip.
            <br />
            <span className='text-gray-400'>Skip the forty tabs.</span>
          </h1>
          <p className='mt-6 max-w-md text-lg leading-relaxed text-gray-600'>
            Pick a city, a budget and who’s coming. TripForge gives you hotels and a day-by-day route, timed and ordered so you aren’t crossing town twice.
          </p>
          <div className='mt-8 flex flex-wrap items-center gap-3'>
            {user ? (
              <>
                <Link to='/create-trip' className='inline-flex items-center gap-2 rounded-xl bg-brand px-6 py-3.5 font-semibold text-white transition-colors hover:bg-brand-dark'>
                  Plan a trip <FiArrowRight className='h-4 w-4' />
                </Link>
                <Link to='/my-trips' className='rounded-xl px-5 py-3.5 font-semibold text-gray-700 transition-colors hover:bg-gray-100'>
                  My trips
                </Link>
              </>
            ) : (
              <>
                <button type='button' onClick={signIn} className='inline-flex items-center gap-3 rounded-xl bg-ink px-6 py-3.5 font-semibold text-white transition-colors hover:bg-black'>
                  <FcGoogle className='h-5 w-5 rounded-full bg-white p-0.5' /> Continue with Google
                </button>
                <span className='text-sm text-gray-400'>Free. Trips stay private to your account.</span>
              </>
            )}
          </div>
          <dl className='mt-12 grid max-w-md grid-cols-3 gap-6 border-t border-gray-100 pt-6'>
            {[
              ['~30s', 'to a full plan'],
              ['1–7', 'days per trip'],
              ['Maps', 'link for every stop'],
            ].map(([k, v]) => (
              <div key={v}>
                <dt className='font-display text-xl font-bold text-gray-900'>{k}</dt>
                <dd className='mt-0.5 text-xs text-gray-500'>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <SampleItinerary />
      </section>

      {/* Quick starts */}
      <section className='border-t border-gray-100 bg-stone-50/60'>
        <div className='mx-auto max-w-6xl px-5 py-16 md:px-10 md:py-20'>
          <div className='flex flex-wrap items-end justify-between gap-4'>
            <div>
              <h2 className='text-2xl font-bold text-gray-900 md:text-3xl'>Start from a city</h2>
              <p className='mt-1 text-gray-500'>Tap one to open the planner with it filled in.</p>
            </div>
          </div>
          <div className='mt-8 grid grid-cols-2 gap-4 md:grid-cols-3'>
            {QUICK_STARTS.map((q) => (
              <button
                key={q.city}
                type='button'
                onClick={() => start(q)}
                className='group relative aspect-[4/5] overflow-hidden rounded-2xl text-left sm:aspect-[4/3]'
              >
                <img src={q.img} alt='' loading='lazy' className='absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]' />
                <span className='absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent' />
                <span className='absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-4'>
                  <span>
                    <span className='block font-display text-lg font-bold text-white md:text-xl'>{q.city}</span>
                    <span className='block text-xs text-white/75 md:text-sm'>{q.note}</span>
                  </span>
                  <span className='flex shrink-0 items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-gray-900 opacity-90 transition-opacity group-hover:opacity-100'>
                    {q.days}d <FiArrowUpRight className='h-3 w-3' />
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* What's in a plan: concrete, not a three-step template */}
      <section className='mx-auto max-w-6xl px-5 py-16 md:px-10 md:py-20'>
        <div className='grid gap-10 md:grid-cols-[1fr_1.4fr]'>
          <h2 className='text-2xl font-bold text-gray-900 md:text-3xl'>What you actually get</h2>
          <div className='divide-y divide-gray-100 border-y border-gray-100'>
            {[
              ['Hotels that fit the budget', 'Three to six options with a nightly price range, rating and a Maps link.'],
              ['Days ordered by area', 'Stops are grouped so you walk or ride between neighbours, with travel time between each.'],
              ['A route per day', 'One tap opens Google Maps directions through that day’s stops, in order.'],
              ['Yours to keep', 'Saved to your account. Copy it into a chat or print it for the trip.'],
            ].map(([t, d]) => (
              <div key={t} className='grid gap-1 py-5 sm:grid-cols-[14rem_1fr] sm:gap-6'>
                <p className='font-semibold text-gray-900'>{t}</p>
                <p className='text-gray-500'>{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Closing call to action */}
      {!user && (
        <section className='mx-auto max-w-6xl px-5 pb-20 md:px-10'>
          <div className='flex flex-col items-start justify-between gap-6 rounded-3xl bg-ink px-8 py-10 md:flex-row md:items-center md:px-12'>
            <div>
              <h2 className='text-2xl font-bold text-white'>Where to next?</h2>
              <p className='mt-1 text-white/60'>Sign in with Google and have a plan in about half a minute.</p>
            </div>
            <button type='button' onClick={signIn} className='inline-flex shrink-0 items-center gap-3 rounded-xl bg-white px-6 py-3.5 font-semibold text-gray-900 transition-colors hover:bg-gray-100'>
              <FcGoogle className='h-5 w-5' /> Continue with Google
            </button>
          </div>
        </section>
      )}

      <footer className='border-t border-gray-100'>
        <div className='mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 text-sm text-gray-400 md:flex-row md:px-10'>
          <div className='flex items-center gap-2'>
            <img src='/logo.svg' alt='TripForge' className='h-6 opacity-80' />
          </div>
          <p className='flex items-center gap-1.5'><FiMapPin className='h-3.5 w-3.5' /> AI-generated plans. Check details before you travel. Built by Pratham Raj.</p>
        </div>
      </footer>
    </div>
  )
}
