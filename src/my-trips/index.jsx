import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, deleteDoc, doc, getDocs, limit, orderBy, query, writeBatch } from 'firebase/firestore'
import { toast } from 'sonner'
import { FiPlus, FiSearch, FiTrash2, FiX } from 'react-icons/fi'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { BUDGET_OPTIONS } from '@/constants/options'
import { useAuth } from '@/context/AuthContext'
import { db } from '@/lib/db'
import { classifyLoadError } from '@/lib/loadError'
import { useTitle } from '@/lib/useTitle'
import UserTripCardItem from './components/UserTripCardItem'

const LOAD_ERRORS = {
  denied: 'You don’t have permission to read these trips. Try signing out and back in.',
  offline: 'Couldn’t reach the server. Check your connection.',
  error: 'Something went wrong loading your trips.',
}

function MyTrips() {
  const { user } = useAuth()
  const [trips, setTrips] = useState(null)
  const [failure, setFailure] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const [budget, setBudget] = useState('all')
  const [pending, setPending] = useState(null) // trip waiting for delete confirmation
  const [deleting, setDeleting] = useState(false)
  const [confirmAll, setConfirmAll] = useState(false)
  useTitle('My trips')

  useEffect(() => {
    let cancelled = false
    setFailure(null)
    setTrips(null)
    const q = query(collection(db, 'users', user.uid, 'trips'), orderBy('createdAt', 'desc'), limit(50))
    getDocs(q)
      .then((snap) => { if (!cancelled) setTrips(snap.docs.map((d) => ({ id: d.id, ...d.data() }))) })
      .catch((err) => { console.error('[my-trips]', err?.code, err?.message); if (!cancelled) setFailure(classifyLoadError(err)) })
    return () => { cancelled = true }
  }, [user.uid, attempt])

  const visible = useMemo(() => {
    if (!trips) return []
    const needle = search.trim().toLowerCase()
    return trips.filter((t) => (budget === 'all' || t.budget === budget) && (!needle || String(t.destination).toLowerCase().includes(needle)))
  }, [trips, search, budget])

  const cancelDelete = useCallback(() => { if (!deleting) setPending(null) }, [deleting])

  const confirmDelete = async () => {
    const trip = pending
    setDeleting(true)
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'trips', trip.id))
      setTrips((list) => list.filter((x) => x.id !== trip.id))
      toast(`Deleted your ${trip.destination.split(',')[0]} trip.`)
      setPending(null)
    } catch (err) {
      console.error(err)
      toast('Couldn’t delete the trip. Please try again.')
    } finally {
      setDeleting(false)
    }
  }

  const cancelDeleteAll = useCallback(() => { if (!deleting) setConfirmAll(false) }, [deleting])

  // Deletes every trip on the account, not only the 50 on screen, in batches (Firestore allows 500 writes per batch).
  const deleteAll = async () => {
    setDeleting(true)
    try {
      const snap = await getDocs(collection(db, 'users', user.uid, 'trips'))
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(db)
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref))
        await batch.commit()
      }
      setTrips([])
      setSearch('')
      setBudget('all')
      setConfirmAll(false)
      toast(`Deleted ${snap.docs.length} ${snap.docs.length === 1 ? 'trip' : 'trips'}.`)
    } catch (err) {
      console.error('[delete-all]', err?.code)
      toast('Couldn’t delete all trips. Please try again.')
    } finally {
      setDeleting(false)
    }
  }

  const filtering = search.trim() || budget !== 'all'

  return (
    <div className='min-h-screen bg-white'>
      <div className='mx-auto max-w-6xl px-5 pb-24 pt-10 md:px-10'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div>
            <h1 className='text-3xl font-extrabold text-gray-900'>My trips</h1>
            <p className='mt-1 text-sm text-gray-500'>
              {trips === null && !failure ? 'Loading…' : trips?.length ? `${trips.length} saved ${trips.length === 1 ? 'trip' : 'trips'}` : ''}
            </p>
          </div>
          <div className='flex items-center gap-2'>
            {trips?.length > 0 && (
              <button type='button' onClick={() => setConfirmAll(true)} className='inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600'>
                <FiTrash2 className='h-4 w-4' /> Delete all
              </button>
            )}
            <Link to='/create-trip' className='inline-flex items-center gap-2 rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-black'>
              <FiPlus className='h-4 w-4' /> New trip
            </Link>
          </div>
        </div>

        {trips?.length > 0 && (
          <div className='mt-8 flex flex-col gap-3 sm:flex-row sm:items-center'>
            <label className='flex h-11 flex-1 items-center gap-2.5 rounded-xl border border-gray-200 px-3.5 focus-within:border-ink sm:max-w-xs'>
              <FiSearch className='h-4 w-4 text-gray-400' />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder='Search destinations'
                aria-label='Search destinations'
                className='min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-400'
              />
              {search && (
                <button type='button' onClick={() => setSearch('')} aria-label='Clear search' className='text-gray-400 hover:text-gray-700'>
                  <FiX className='h-4 w-4' />
                </button>
              )}
            </label>
            <div className='flex gap-1' role='radiogroup' aria-label='Filter by budget'>
              {[{ id: 'all', title: 'All' }, ...BUDGET_OPTIONS].map((o) => (
                <button
                  key={o.id}
                  type='button'
                  role='radio'
                  aria-checked={budget === o.id}
                  onClick={() => setBudget(o.id)}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${budget === o.id ? 'bg-ink text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-900'}`}
                >
                  {o.title}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className='mt-8'>
          {failure && (
            <div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-red-50 p-5 text-sm text-red-700' role='alert'>
              {LOAD_ERRORS[failure]}
              <button type='button' onClick={() => setAttempt((n) => n + 1)} className='font-semibold underline underline-offset-2'>Try again</button>
            </div>
          )}

          {!failure && trips === null && (
            <div className='grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3'>
              {[...Array(6)].map((_, i) => (
                <div key={i}>
                  <div className='skeleton aspect-[4/3] !rounded-2xl' />
                  <div className='skeleton mt-3 h-4 w-2/3' />
                  <div className='skeleton mt-2 h-3 w-1/3' />
                </div>
              ))}
            </div>
          )}

          {trips?.length === 0 && (
            <div className='mx-auto max-w-sm py-24 text-center'>
              <h2 className='text-xl font-bold text-gray-900'>No trips yet</h2>
              <p className='mt-2 text-sm text-gray-500'>Your plans show up here once you build one. It takes about half a minute.</p>
              <Link to='/create-trip' className='mt-6 inline-flex items-center gap-2 rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white hover:bg-brand-dark'>
                <FiPlus className='h-4 w-4' /> Plan your first trip
              </Link>
            </div>
          )}

          {trips?.length > 0 && visible.length === 0 && filtering && (
            <p className='py-16 text-center text-sm text-gray-500'>
              No trips match.{' '}
              <button type='button' className='font-semibold text-gray-900 underline underline-offset-2' onClick={() => { setSearch(''); setBudget('all') }}>Clear filters</button>
            </p>
          )}

          {visible.length > 0 && (
            <div className='grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3'>
              {visible.map((trip) => <UserTripCardItem trip={trip} key={trip.id} onDelete={() => setPending(trip)} />)}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending ? `Delete your ${pending.destination.split(',')[0]} trip?` : ''}
        body='The itinerary and hotels will be removed from your account. This can’t be undone.'
        confirmLabel='Delete trip'
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
      <ConfirmDialog
        open={confirmAll}
        title={`Delete all ${trips?.length ?? ''} trips?`}
        body='Every saved itinerary on your account will be removed. Bookings you’ve paid for are kept. This can’t be undone.'
        confirmLabel='Delete all trips'
        destructive
        busy={deleting}
        onConfirm={deleteAll}
        onCancel={cancelDeleteAll}
      />
    </div>
  )
}

export default MyTrips
