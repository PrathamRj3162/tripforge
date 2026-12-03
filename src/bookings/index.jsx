import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore'
import { FiArrowLeft, FiCheckCircle, FiClock } from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { db } from '@/lib/db'
import { classifyLoadError } from '@/lib/loadError'
import { formatInr } from '@/lib/money'
import { useTitle } from '@/lib/useTitle'
import { formatDateTimeIn, formatPhone } from '../../shared/format.js'

const STATUS = {
  confirmed: { label: 'Confirmed', cls: 'bg-emerald-50 text-emerald-700' },
  awaiting_payment: { label: 'Payment pending', cls: 'bg-amber-50 text-amber-700' },
  verifying: { label: 'Verification pending', cls: 'bg-gray-100 text-gray-600' },
}
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const LOAD_ERRORS = { denied: 'You don’t have access to these bookings.', offline: 'Couldn’t reach the server. Check your connection.', error: 'Something went wrong loading your bookings.' }

export function BookingList() {
  const { user } = useAuth()
  const [items, setItems] = useState(null)
  const [failure, setFailure] = useState(null)
  useTitle('Bookings')

  useEffect(() => {
    let cancelled = false
    getDocs(query(collection(db, 'users', user.uid, 'bookings'), orderBy('createdAt', 'desc'), limit(50)))
      .then((snap) => { if (!cancelled) setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }))) })
      .catch((err) => { console.error('[bookings]', err?.code); if (!cancelled) setFailure(classifyLoadError(err)) })
    return () => { cancelled = true }
  }, [user.uid])

  return (
    <div className='mx-auto max-w-4xl px-5 pb-24 pt-10 md:px-10'>
      <h1 className='text-3xl font-extrabold text-gray-900'>Bookings</h1>
      <p className='mt-1 text-sm text-gray-500'>Deposits and booking requests for your trips.</p>
      <div className='mt-8'>
        {failure && <p className='rounded-xl border border-red-100 bg-red-50 p-5 text-sm text-red-700' role='alert'>{LOAD_ERRORS[failure]}</p>}
        {!failure && items === null && [1, 2, 3].map((n) => <div key={n} className='skeleton mb-3 h-20 !rounded-2xl' />)}
        {items?.length === 0 && (
          <div className='py-20 text-center'>
            <h2 className='text-lg font-bold text-gray-900'>No bookings yet</h2>
            <p className='mt-1 text-sm text-gray-500'>Open a trip and choose “Book this trip” to reserve it.</p>
            <Link to='/my-trips' className='mt-6 inline-block rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-white hover:bg-black'>Go to my trips</Link>
          </div>
        )}
        {items?.length > 0 && (
          <ul className='divide-y divide-gray-100 rounded-2xl border border-gray-100'>
            {items.map((b) => {
              const s = STATUS[b.status] ?? STATUS.verifying
              const to = b.status === 'confirmed' ? `/bookings/${b.id}` : `/book/${b.tripId}?booking=${b.id}`
              return (
                <li key={b.id}>
                  <Link to={to} className='flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-gray-50'>
                    <div className='min-w-0'>
                      <p className='truncate font-semibold text-gray-900'>{b.destination}</p>
                      <p className='text-sm text-gray-500'>{fmtDate(b.startDate)} · {b.travelers} {b.travelers === 1 ? 'traveller' : 'travellers'}{b.reference ? ` · ${b.reference}` : ''}</p>
                    </div>
                    <div className='flex items-center gap-4'>
                      <span className='font-semibold tabular-nums text-gray-900'>{formatInr(b.amount)}</span>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${s.cls}`}>{s.label}</span>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

export function BookingDetail() {
  const { bookingId } = useParams()
  const [params] = useSearchParams()
  const { user } = useAuth()
  const [b, setB] = useState(undefined)
  useTitle(b?.reference ? `Booking ${b.reference}` : 'Booking')

  useEffect(() => {
    let cancelled = false
    getDoc(doc(db, 'users', user.uid, 'bookings', bookingId))
      .then((snap) => { if (!cancelled) setB(snap.exists() ? snap.data() : null) })
      .catch((err) => { console.error('[booking]', err?.code); if (!cancelled) setB(null) })
    return () => { cancelled = true }
  }, [bookingId, user.uid])

  if (b === undefined) return <div className='mx-auto max-w-2xl px-5 py-12'><div className='skeleton h-64 !rounded-2xl' /></div>
  if (b === null) {
    return (
      <div className='mx-auto mt-24 max-w-md px-5 text-center'>
        <h1 className='text-2xl font-bold text-gray-900'>Booking not found</h1>
        <Link to='/bookings' className='mt-6 inline-block text-sm font-semibold text-gray-700 underline'>All bookings</Link>
      </div>
    )
  }
  const confirmed = b.status === 'confirmed'
  const rows = [
    ['Reference', b.reference ?? '—'],
    ['Destination', b.destination],
    ['Start date', fmtDate(b.startDate)],
    ['Length', `${b.days} ${b.days === 1 ? 'day' : 'days'}`],
    ['Travellers', String(b.travelers)],
    ...(b.hotelName ? [['Preferred hotel', b.hotelName]] : []),
    ['Lead traveller', b.contact?.name],
    ['Email', b.contact?.email],
    ['Mobile', formatPhone(b.contact?.phone)],
    [confirmed ? 'Deposit paid' : 'Deposit due', formatInr(b.amount)],
    ...(b.paymentId ? [['Payment ID', b.paymentId]] : []),
    ...(b.confirmedAt?.toDate ? [['Paid on', formatDateTimeIn(b.confirmedAt.toDate())]] : []),
    ['Paid via', 'Razorpay'],
  ]
  return (
    <div className='mx-auto max-w-2xl px-5 pb-24 pt-8'>
      <Link to='/bookings' className='no-print inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900'><FiArrowLeft className='h-4 w-4' /> All bookings</Link>
      <div className='print-only mb-8'>
        <div className='flex items-center justify-between border-b border-gray-200 pb-4'>
          <img src='/logo.svg' alt='TripForge' className='h-7' />
          <div className='text-right text-xs text-gray-500'>
            <p className='font-semibold text-gray-900'>{confirmed ? 'Payment receipt' : 'Booking summary'}</p>
            <p>tripforge-travel.vercel.app</p>
          </div>
        </div>
      </div>
      <div className='mt-6 rounded-3xl border border-gray-100 p-6 md:p-8 print:mt-0 print:rounded-none print:border-0 print:p-0'>
        <div className='flex items-start gap-4'>
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${confirmed ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'}`}>
            {confirmed ? <FiCheckCircle className='h-6 w-6' /> : <FiClock className='h-6 w-6' />}
          </span>
          <div>
            <h1 className='text-2xl font-extrabold text-gray-900'>{confirmed ? (params.get('new') ? 'Payment received. You’re booked.' : 'Booking confirmed') : 'Booking not completed'}</h1>
            <p className='mt-1 text-sm text-gray-500'>
              {confirmed
                ? `A confirmation was sent to ${b.contact?.email}. Our travel desk will confirm hotel availability within 24 hours.`
                : 'Finish verification and payment to confirm this booking.'}
            </p>
          </div>
        </div>
        <dl className='mt-8 divide-y divide-gray-100 border-y border-gray-100 text-sm'>
          {rows.map(([k, v]) => (
            <div key={k} className='flex justify-between gap-4 py-3'><dt className='text-gray-500'>{k}</dt><dd className='text-right font-medium text-gray-900 [overflow-wrap:anywhere]'>{v}</dd></div>
          ))}
        </dl>
        <p className='print-only mt-8 text-xs leading-relaxed text-gray-500'>
          This receipt confirms a deposit towards your trip. The deposit is adjusted against your final invoice. Payment processed by Razorpay.
        </p>
        <div className='no-print mt-6 flex flex-wrap gap-3'>
          {confirmed ? (
            <button type='button' onClick={() => window.print()} className='rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:border-gray-300'>Print receipt</button>
          ) : (
            <Link to={`/book/${b.tripId}?booking=${bookingId}`} className='rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark'>Continue booking</Link>
          )}
          <Link to={`/view-trip/${b.tripId}`} className='rounded-xl px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-100'>View itinerary</Link>
        </div>
      </div>
    </div>
  )
}
