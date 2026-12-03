import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { FiAlertTriangle, FiArrowLeft, FiLock, FiWifiOff } from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { db } from '@/lib/db'
import { classifyLoadError } from '@/lib/loadError'
import { useTitle } from '@/lib/useTitle'
import Footer from '../components/Footer'
import Hotels from '../components/Hotels'
import InfoSection from '../components/InfoSection'
import PlacesToVisit from '../components/PlacesToVisit'

const STATES = {
  missing: {
    icon: FiAlertTriangle,
    title: 'This trip doesn’t exist',
    body: 'It may have been deleted, or the link is incomplete.',
  },
  denied: {
    icon: FiLock,
    title: 'You don’t have access to this trip',
    body: 'Trips are private to the account that created them. If this is yours, sign in with that Google account.',
  },
  offline: {
    icon: FiWifiOff,
    title: 'Couldn’t reach the server',
    body: 'Check your connection and try again. Your trip is saved.',
  },
  error: {
    icon: FiAlertTriangle,
    title: 'Something went wrong loading this trip',
    body: 'Your trip is saved. Please try again in a moment.',
  },
}

function LoadingSkeleton() {
  return (
    <div className='mx-auto max-w-6xl px-5 py-8 md:px-10'>
      <div className='skeleton h-4 w-20 mb-6' />
      <div className='skeleton h-[340px] md:h-[420px] w-full !rounded-3xl mb-8' />
      <div className='flex gap-2 mb-10'>
        {[1, 2, 3, 4].map((n) => <div key={n} className='skeleton h-9 w-20 !rounded-full' />)}
      </div>
      <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
        {[1, 2, 3, 4].map((n) => <div key={n} className='skeleton h-[200px] !rounded-2xl' />)}
      </div>
    </div>
  )
}

function ViewTrip() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const [state, setState] = useState({ status: 'loading', trip: null })
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  useTitle(state.trip?.destination?.split(',')[0] ?? 'Trip')

  useEffect(() => {
    let cancelled = false
    setState({ status: 'loading', trip: null })
    // Trips live under the signed-in user's own path, and firestore.rules only allow the owner to read them.
    getDoc(doc(db, 'users', user.uid, 'trips', tripId))
      .then((snap) => {
        if (!cancelled) setState(snap.exists() ? { status: 'ready', trip: { id: snap.id, ...snap.data() } } : { status: 'missing', trip: null })
      })
      .catch((err) => {
        console.error('[view-trip]', err?.code, err?.message)
        if (!cancelled) setState({ status: classifyLoadError(err), trip: null })
      })
    return () => {
      cancelled = true
    }
  }, [tripId, user.uid, attempt])

  if (state.status === 'loading') return <LoadingSkeleton />

  if (state.status !== 'ready') {
    const s = STATES[state.status]
    const Icon = s.icon
    const canRetry = state.status === 'offline' || state.status === 'error'
    return (
      <div className='mx-auto mt-24 max-w-md px-5 text-center' role='alert'>
        <span className='mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-gray-500'>
          <Icon className='h-5 w-5' />
        </span>
        <h1 className='text-2xl font-bold text-gray-900'>{s.title}</h1>
        <p className='mt-3 text-gray-500'>{s.body}</p>
        <div className='mt-7 flex items-center justify-center gap-3'>
          {canRetry && (
            <button type='button' onClick={retry} className='rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-black'>
              Try again
            </button>
          )}
          <Link to='/my-trips' className='inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:border-gray-300'>
            <FiArrowLeft className='h-4 w-4' /> My trips
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className='mx-auto max-w-6xl px-5 pt-8 md:px-10'>
      <InfoSection trip={state.trip} />
      <PlacesToVisit trip={state.trip} />
      <Hotels trip={state.trip} />
      <Footer />
    </div>
  )
}

export default ViewTrip
