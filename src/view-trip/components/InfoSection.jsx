import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { deleteDoc, doc } from 'firebase/firestore'
import { toast } from 'sonner'
import { FiArrowLeft, FiCheck, FiCopy, FiMap, FiPrinter, FiTrash2 } from 'react-icons/fi'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useAuth } from '@/context/AuthContext'
import { db } from '@/lib/db'
import PlacePhoto from '@/components/custom/PlacePhoto'
import { BUDGET_OPTIONS, TRAVELER_OPTIONS, optionTitle, travelerText } from '@/constants/options'
import { itineraryToText, mapsSearchUrl } from '@/lib/itinerary'

export default function InfoSection({ trip }) {
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const { user } = useAuth()
  const navigate = useNavigate()
  const cancelDelete = useCallback(() => { if (!deleting) setConfirming(false) }, [deleting])

  const onDelete = async () => {
    setDeleting(true)
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id))
      toast(`Deleted your ${trip.destination.split(',')[0]} trip.`)
      navigate('/my-trips', { replace: true })
    } catch (err) {
      console.error('[delete-trip]', err?.code)
      toast('Couldn’t delete the trip. Please try again.')
      setDeleting(false)
    }
  }
  const [city, ...region] = trip.destination.split(',')
  const stops = (trip.plan?.itinerary ?? []).reduce((n, d) => n + (d.plan?.length ?? 0), 0)

  const copy = async () => {
    const text = itineraryToText(trip, {
      budgetLabel: optionTitle(BUDGET_OPTIONS, trip.budget),
      travelersLabel: TRAVELER_OPTIONS.find((t) => t.id === trip.travelers)?.title ?? trip.travelers,
    })
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast('Itinerary copied to clipboard.')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast('Couldn’t copy to the clipboard.')
    }
  }

  const facts = [
    ['Length', `${trip.days} ${trip.days === 1 ? 'day' : 'days'}`],
    ['Budget', optionTitle(BUDGET_OPTIONS, trip.budget)],
    ['Travelers', travelerText(trip.travelers)],
    ['Stops', String(stops)],
  ]

  return (
    <div className='mb-12'>
      <Link to='/my-trips' className='no-print mb-5 inline-flex items-center gap-1.5 text-sm text-gray-500 transition-colors hover:text-gray-900'>
        <FiArrowLeft className='h-4 w-4' /> My trips
      </Link>

      <div className='relative overflow-hidden rounded-3xl'>
        <PlacePhoto query={trip.destination} alt={trip.destination} className='h-[300px] w-full md:h-[420px]' />
        <div className='absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent' />
        <div className='absolute bottom-0 left-0 right-0 p-6 md:p-10'>
          <p className='text-xs font-semibold uppercase tracking-[0.2em] text-white/70'>{region.join(',').trim() || 'Your trip'}</p>
          <h1 className='mt-1 text-4xl font-extrabold text-white md:text-6xl'>{city}</h1>
        </div>
      </div>

      <div className='mt-6 flex flex-col gap-6 md:flex-row md:items-start md:justify-between'>
        <dl className='grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4'>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt className='text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400'>{k}</dt>
              <dd className='mt-0.5 font-semibold text-gray-900'>{v}</dd>
            </div>
          ))}
        </dl>
        <div className='no-print flex shrink-0 flex-wrap gap-2'>
          <button type='button' onClick={copy} className='inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700 transition-colors hover:border-gray-300 hover:text-gray-900'>
            {copied ? <FiCheck className='h-4 w-4 text-emerald-600' /> : <FiCopy className='h-4 w-4' />} {copied ? 'Copied' : 'Copy'}
          </button>
          <button type='button' onClick={() => window.print()} className='inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700 transition-colors hover:border-gray-300 hover:text-gray-900'>
            <FiPrinter className='h-4 w-4' /> Print
          </button>
          <a href={mapsSearchUrl(trip.destination)} target='_blank' rel='noopener noreferrer' className='inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700 transition-colors hover:border-gray-300 hover:text-gray-900'>
            <FiMap className='h-4 w-4' /> Maps
          </a>
          <button type='button' onClick={() => setConfirming(true)} aria-label='Delete trip' title='Delete trip' className='inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium text-gray-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600'>
            <FiTrash2 className='h-4 w-4' /> <span className='sm:hidden'>Delete</span>
          </button>
          <Link to={`/book/${trip.id}`} className='inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark'>
            Book this trip
          </Link>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title={`Delete your ${city} trip?`}
        body='The itinerary and hotels will be removed from your account. Bookings you’ve paid for are kept. This can’t be undone.'
        confirmLabel='Delete trip'
        destructive
        busy={deleting}
        onConfirm={onDelete}
        onCancel={cancelDelete}
      />

      {trip.plan?.summary && <p className='mt-6 max-w-3xl text-[15px] leading-relaxed text-gray-600'>{trip.plan.summary}</p>}
    </div>
  )
}
