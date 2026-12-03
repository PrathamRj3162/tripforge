import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { doc, getDoc } from 'firebase/firestore'
import { FiArrowLeft, FiCheck, FiLock, FiMinus, FiPlus, FiShield } from 'react-icons/fi'
import { useAuth } from '@/context/AuthContext'
import { BUDGET_OPTIONS, optionTitle } from '@/constants/options'
import { confirmBookingPayment, createBookingOrder, resendBookingCode, startBooking, verifyBookingEmail } from '@/lib/api'
import { db } from '@/lib/db'
import { formatInr } from '@/lib/money'
import { confirmSmsCode, phoneErrorMessage, resetVerifier, sendSmsCode } from '@/lib/phone'
import { payWithRazorpay } from '@/lib/razorpay'
import { useTitle } from '@/lib/useTitle'
import { DEPOSIT_PER_TRAVELER_PAISE, MAX_BOOKING_TRAVELERS, depositFor } from '../../shared/limits.js'

const STEPS = ['Details', 'Phone', 'Email', 'Payment']
const DEFAULT_TRAVELERS = { solo: 1, couple: 2, family: 4, friends: 6 }
const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
const maxIso = () => new Date(Date.now() + 364 * 864e5).toISOString().slice(0, 10)

function Stepper({ current }) {
  return (
    <ol className='flex items-center gap-2 text-sm' aria-label='Booking progress'>
      {STEPS.map((s, i) => (
        <li key={s} className='flex items-center gap-2'>
          <span className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${i < current ? 'bg-ink text-white' : i === current ? 'bg-brand text-white' : 'bg-gray-100 text-gray-400'}`} aria-current={i === current ? 'step' : undefined}>
            {i < current ? <FiCheck className='h-3.5 w-3.5' /> : i + 1}
          </span>
          <span className={`hidden sm:inline ${i === current ? 'font-semibold text-gray-900' : 'text-gray-400'}`}>{s}</span>
          {i < STEPS.length - 1 && <span className='mx-1 h-px w-6 bg-gray-200 sm:w-10' />}
        </li>
      ))}
    </ol>
  )
}

function Field({ label, hint, children, error }) {
  return (
    <label className='block'>
      <span className='mb-1.5 block text-sm font-medium text-gray-700'>{label}</span>
      {children}
      {error ? <span className='mt-1 block text-xs text-red-600'>{error}</span> : hint && <span className='mt-1 block text-xs text-gray-400'>{hint}</span>}
    </label>
  )
}

const inputCls = 'h-11 w-full rounded-xl border border-gray-200 bg-white px-3.5 text-sm text-gray-900 outline-none transition-colors focus:border-ink placeholder:text-gray-400'

function CodeInput({ value, onChange, disabled, autoFocus }) {
  return (
    <input
      inputMode='numeric'
      autoComplete='one-time-code'
      maxLength={6}
      value={value}
      autoFocus={autoFocus}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      placeholder='••••••'
      aria-label='6-digit code'
      className='h-14 w-48 rounded-xl border border-gray-200 text-center font-display text-2xl font-bold tracking-[0.4em] outline-none focus:border-ink disabled:bg-gray-50'
    />
  )
}

function ErrorNote({ children }) {
  if (!children) return null
  return <p className='mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700' role='alert'>{children}</p>
}

function PrimaryButton({ children, busy, ...props }) {
  return (
    <button type='button' {...props} disabled={busy || props.disabled} className='inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400'>
      {busy && <span className='h-4 w-4 rounded-full border-2 border-white/40 border-t-white animate-spin' />}
      {children}
    </button>
  )
}

export default function BookTrip() {
  const { tripId } = useParams()
  const [params] = useSearchParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [trip, setTrip] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({ name: user.displayName ?? '', email: user.email ?? '', phone: '', startDate: '', travelers: 2, hotelIndex: '', notes: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [booking, setBooking] = useState(null) // { bookingId, amount, emailSentTo }
  const [verificationId, setVerificationId] = useState(null)
  const [smsCode, setSmsCode] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const timer = useRef(null)
  useTitle(trip ? `Book ${trip.destination.split(',')[0]}` : 'Book')

  useEffect(() => () => { resetVerifier(); clearInterval(timer.current) }, [])

  // Load the trip, and resume a booking that was started earlier (?booking=ID).
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDoc(doc(db, 'users', user.uid, 'trips', tripId))
        if (!snap.exists()) { if (!cancelled) setLoadError('We couldn’t find that trip.'); return }
        const t = { id: snap.id, ...snap.data() }
        if (cancelled) return
        setTrip(t)
        setForm((f) => ({ ...f, travelers: DEFAULT_TRAVELERS[t.travelers] ?? 2, phone: user.phoneNumber?.replace(/^\+91/, '') ?? '' }))
        const resume = params.get('booking')
        if (resume) {
          const b = await getDoc(doc(db, 'users', user.uid, 'bookings', resume))
          if (b.exists() && !cancelled) {
            const data = b.data()
            if (data.status === 'confirmed') { navigate(`/bookings/${resume}`, { replace: true }); return }
            setBooking({ bookingId: resume, amount: data.amount, emailSentTo: data.contact.email })
            setForm((f) => ({ ...f, name: data.contact.name, email: data.contact.email, phone: data.contact.phone.replace(/^\+91/, ''), startDate: data.startDate, travelers: data.travelers }))
            setStep(data.status === 'awaiting_payment' ? 3 : 2)
          }
        }
      } catch (err) {
        console.error('[book]', err?.code, err?.message)
        if (!cancelled) setLoadError('We couldn’t load this trip. Please try again.')
      }
    })()
    return () => { cancelled = true }
  }, [tripId, user.uid]) // eslint-disable-line react-hooks/exhaustive-deps

  const e164 = `+91${form.phone}`
  const amount = trip ? depositFor(trip.budget, form.travelers) : 0
  const perPerson = trip ? DEPOSIT_PER_TRAVELER_PAISE[trip.budget] : 0
  const hotels = trip?.plan?.hotels ?? []
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }))

  const startCooldown = (sec = 30) => {
    setCooldown(sec)
    clearInterval(timer.current)
    timer.current = setInterval(() => setCooldown((c) => { if (c <= 1) { clearInterval(timer.current); return 0 } return c - 1 }), 1000)
  }

  const validateDetails = () => {
    const e = {}
    if (form.name.trim().length < 2) e.name = 'Enter the lead traveller’s full name.'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) e.email = 'Enter a valid email address.'
    if (!/^[6-9]\d{9}$/.test(form.phone)) e.phone = 'Enter a 10-digit Indian mobile number.'
    if (!form.startDate || form.startDate < todayIso() || form.startDate > maxIso()) e.startDate = 'Choose a date within the next year.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const createBooking = async () => {
    const res = await startBooking({
      tripId,
      contact: { name: form.name.trim(), email: form.email.trim(), phone: e164 },
      startDate: form.startDate,
      travelers: form.travelers,
      hotelIndex: form.hotelIndex === '' ? null : Number(form.hotelIndex),
      notes: form.notes.trim(),
    })
    setBooking(res)
    startCooldown()
    setStep(2)
  }

  const onDetails = async () => {
    setError('')
    if (!validateDetails()) return
    if (user.phoneNumber === e164) {
      // Number already verified on this account: skip the SMS step.
      setBusy(true)
      try { await createBooking() } catch (err) { setError(err.message) } finally { setBusy(false) }
      return
    }
    setStep(1)
  }

  const onSendSms = async () => {
    setError('')
    setBusy(true)
    try {
      setVerificationId(await sendSmsCode(e164, 'recaptcha-container'))
      setSmsCode('')
      startCooldown()
    } catch (err) {
      console.error('[sms]', err?.code)
      setError(phoneErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const onVerifySms = async () => {
    setError('')
    setBusy(true)
    try {
      await confirmSmsCode(verificationId, smsCode)
      await createBooking()
    } catch (err) {
      console.error('[sms-verify]', err?.code)
      setError(err?.code?.startsWith?.('auth/') ? phoneErrorMessage(err) : err.message)
    } finally {
      setBusy(false)
    }
  }

  const onVerifyEmail = async () => {
    setError('')
    setBusy(true)
    try {
      await verifyBookingEmail(booking.bookingId, emailCode)
      setStep(3)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const onResendEmail = async () => {
    setError('')
    try {
      await resendBookingCode(booking.bookingId)
      startCooldown()
      setEmailCode('')
    } catch (err) {
      setError(err.message)
    }
  }

  const onPay = async () => {
    setError('')
    setBusy(true)
    try {
      const order = await createBookingOrder(booking.bookingId)
      const response = await payWithRazorpay(order)
      const result = await confirmBookingPayment({ bookingId: booking.bookingId, ...response })
      navigate(`/bookings/${result.bookingId}?new=1`, { replace: true })
    } catch (err) {
      if (err?.code !== 'payment_cancelled') setError(err.message)
      setBusy(false)
    }
  }

  const summary = useMemo(() => trip && [
    ['Trip', `${trip.destination.split(',')[0]}, ${trip.days} ${trip.days === 1 ? 'day' : 'days'}`],
    ['Budget', optionTitle(BUDGET_OPTIONS, trip.budget)],
    ['Start date', form.startDate ? new Date(form.startDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'],
    ['Travellers', String(form.travelers)],
  ], [trip, form.startDate, form.travelers])

  if (loadError) {
    return (
      <div className='mx-auto mt-24 max-w-md px-5 text-center'>
        <h1 className='text-2xl font-bold text-gray-900'>{loadError}</h1>
        <Link to='/my-trips' className='mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700'><FiArrowLeft className='h-4 w-4' /> My trips</Link>
      </div>
    )
  }
  if (!trip) return <div className='mx-auto max-w-5xl px-5 py-12 md:px-10'><div className='skeleton h-8 w-64' /><div className='skeleton mt-8 h-96 !rounded-2xl' /></div>

  return (
    <div className='mx-auto max-w-5xl px-5 pb-24 pt-8 md:px-10'>
      <Link to={`/view-trip/${tripId}`} className='inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900'><FiArrowLeft className='h-4 w-4' /> Back to itinerary</Link>
      <div className='mt-4 flex flex-wrap items-end justify-between gap-4'>
        <h1 className='text-3xl font-extrabold text-gray-900'>Book your {trip.destination.split(',')[0]} trip</h1>
        <Stepper current={step} />
      </div>

      <div className='mt-10 grid gap-10 lg:grid-cols-[1fr_320px]'>
        <div>
          {step === 0 && (
            <section aria-labelledby='details-h'>
              <h2 id='details-h' className='text-lg font-bold text-gray-900'>Lead traveller</h2>
              <p className='mt-1 text-sm text-gray-500'>We’ll use these details for hotel confirmations.</p>
              <div className='mt-6 grid gap-5 sm:grid-cols-2'>
                <Field label='Full name' error={errors.name}><input className={inputCls} value={form.name} onChange={set('name')} autoComplete='name' /></Field>
                <Field label='Email' error={errors.email} hint='We’ll send a code to confirm it.'><input className={inputCls} type='email' value={form.email} onChange={set('email')} autoComplete='email' /></Field>
                <Field label='Mobile number' error={errors.phone} hint='We’ll text a code to confirm it.'>
                  <div className='flex h-11 items-center rounded-xl border border-gray-200 bg-white focus-within:border-ink'>
                    <span className='border-r border-gray-200 px-3 text-sm text-gray-500'>+91</span>
                    <input className='h-full min-w-0 flex-1 bg-transparent px-3 text-sm outline-none' inputMode='numeric' autoComplete='tel-national' value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, '').slice(0, 10) }))} placeholder='98765 43210' />
                  </div>
                </Field>
                <Field label='Start date' error={errors.startDate}><input className={inputCls} type='date' min={todayIso()} max={maxIso()} value={form.startDate} onChange={set('startDate')} /></Field>
                <Field label='Travellers'>
                  <div className='inline-flex h-11 items-center rounded-xl border border-gray-200'>
                    <button type='button' aria-label='One traveller fewer' disabled={form.travelers <= 1} onClick={() => set('travelers')(form.travelers - 1)} className='flex h-11 w-11 items-center justify-center text-gray-600 disabled:text-gray-300'><FiMinus className='h-4 w-4' /></button>
                    <span className='w-10 text-center font-semibold tabular-nums' aria-live='polite'>{form.travelers}</span>
                    <button type='button' aria-label='One traveller more' disabled={form.travelers >= MAX_BOOKING_TRAVELERS} onClick={() => set('travelers')(form.travelers + 1)} className='flex h-11 w-11 items-center justify-center text-gray-600 disabled:text-gray-300'><FiPlus className='h-4 w-4' /></button>
                  </div>
                </Field>
                <Field label='Preferred hotel'>
                  <select className={inputCls} value={form.hotelIndex} onChange={set('hotelIndex')}>
                    <option value=''>No preference</option>
                    {hotels.map((h, i) => <option key={h.hotelName} value={i}>{h.hotelName}{h.price ? ` · ${h.price}` : ''}</option>)}
                  </select>
                </Field>
                <div className='sm:col-span-2'>
                  <Field label='Notes for our travel desk' hint='Optional. Dietary needs, accessibility, room preferences.'>
                    <textarea className={`${inputCls} h-24 py-2.5`} maxLength={500} value={form.notes} onChange={set('notes')} />
                  </Field>
                </div>
              </div>
              <ErrorNote>{error}</ErrorNote>
              <div className='mt-8'><PrimaryButton busy={busy} onClick={onDetails}>Continue</PrimaryButton></div>
            </section>
          )}

          {step === 1 && (
            <section aria-labelledby='phone-h'>
              <h2 id='phone-h' className='text-lg font-bold text-gray-900'>Verify your mobile number</h2>
              <p className='mt-1 text-sm text-gray-500'>We’ll send a 6-digit code by SMS to <span className='font-medium text-gray-900'>+91 {form.phone}</span>. <button type='button' className='font-medium text-gray-900 underline underline-offset-2' onClick={() => { setStep(0); setVerificationId(null); setError('') }}>Change</button></p>
              {!verificationId ? (
                <div className='mt-6'><PrimaryButton busy={busy} onClick={onSendSms}>Send code</PrimaryButton></div>
              ) : (
                <div className='mt-6'>
                  <CodeInput value={smsCode} onChange={setSmsCode} disabled={busy} autoFocus />
                  <div className='mt-5 flex flex-wrap items-center gap-4'>
                    <PrimaryButton busy={busy} disabled={smsCode.length !== 6} onClick={onVerifySms}>Verify and continue</PrimaryButton>
                    <button type='button' disabled={cooldown > 0 || busy} onClick={onSendSms} className='text-sm font-medium text-gray-600 hover:text-gray-900 disabled:text-gray-300'>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}</button>
                  </div>
                </div>
              )}
              <ErrorNote>{error}</ErrorNote>
              <div id='recaptcha-container' />
            </section>
          )}

          {step === 2 && booking && (
            <section aria-labelledby='email-h'>
              <h2 id='email-h' className='text-lg font-bold text-gray-900'>Check your email</h2>
              <p className='mt-1 text-sm text-gray-500'>We sent a 6-digit code to <span className='font-medium text-gray-900'>{booking.emailSentTo}</span>. It expires in 10 minutes.</p>
              <div className='mt-6'>
                <CodeInput value={emailCode} onChange={setEmailCode} disabled={busy} autoFocus />
                <div className='mt-5 flex flex-wrap items-center gap-4'>
                  <PrimaryButton busy={busy} disabled={emailCode.length !== 6} onClick={onVerifyEmail}>Verify email</PrimaryButton>
                  <button type='button' disabled={cooldown > 0} onClick={onResendEmail} className='text-sm font-medium text-gray-600 hover:text-gray-900 disabled:text-gray-300'>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}</button>
                </div>
              </div>
              <ErrorNote>{error}</ErrorNote>
            </section>
          )}

          {step === 3 && booking && (
            <section aria-labelledby='pay-h'>
              <h2 id='pay-h' className='text-lg font-bold text-gray-900'>Pay the deposit</h2>
              <p className='mt-1 max-w-lg text-sm text-gray-500'>Your phone and email are verified. Pay the deposit to confirm the booking. Our travel desk confirms hotel availability within 24 hours, and the deposit is adjusted against your final invoice.</p>
              <div className='mt-6 flex flex-wrap items-center gap-4'>
                <PrimaryButton busy={busy} onClick={onPay}><FiLock className='h-4 w-4' /> Pay {formatInr(booking.amount ?? amount)}</PrimaryButton>
                <span className='text-xs text-gray-400'>UPI, cards, netbanking and wallets via Razorpay</span>
              </div>
              <ErrorNote>{error}</ErrorNote>
            </section>
          )}
        </div>

        <aside>
          <div className='sticky top-24 rounded-2xl border border-gray-100 p-5'>
            <p className='text-xs font-semibold uppercase tracking-[0.16em] text-gray-400'>Booking summary</p>
            <dl className='mt-4 space-y-2.5 text-sm'>
              {summary.map(([k, v]) => (
                <div key={k} className='flex justify-between gap-3'><dt className='text-gray-500'>{k}</dt><dd className='text-right font-medium text-gray-900'>{v}</dd></div>
              ))}
            </dl>
            <div className='mt-4 border-t border-gray-100 pt-4 text-sm'>
              <div className='flex justify-between text-gray-500'><span>Deposit per traveller</span><span className='tabular-nums'>{formatInr(perPerson)}</span></div>
              <div className='mt-2 flex items-baseline justify-between'><span className='font-semibold text-gray-900'>Due now</span><span className='font-display text-xl font-bold tabular-nums text-gray-900'>{formatInr(booking?.amount ?? amount)}</span></div>
            </div>
            <p className='mt-4 flex items-start gap-2 text-xs leading-relaxed text-gray-400'><FiShield className='mt-0.5 h-3.5 w-3.5 shrink-0' /> Payments are processed by Razorpay. TripForge never sees your card or UPI details.</p>
          </div>
        </aside>
      </div>
    </div>
  )
}
