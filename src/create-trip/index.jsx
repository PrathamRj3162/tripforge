import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { FiArrowRight, FiCheck, FiMinus, FiPlus, FiAlertCircle } from 'react-icons/fi'
import PlacesAutocomplete from '@/components/custom/PlacesAutocomplete'
import { BUDGET_OPTIONS, TRAVELER_OPTIONS } from '@/constants/options'
import { fetchQuota, generateTrip } from '@/lib/api'
import { MAX_DAYS, MIN_DAYS } from '../../shared/limits.js'

const BUDGET_COPY = {
  cheap: { label: 'Shoestring', price: '$', hint: 'Hostels, street food, metro passes' },
  moderate: { label: 'Comfortable', price: '$$', hint: 'Boutique hotels, local restaurants' },
  luxury: { label: 'Splurge', price: '$$$', hint: '5-star stays, tasting menus, drivers' },
}

// What the user sees while Gemini works. Times are rough: they only pace the copy, not the request.
const STAGES = [
  { at: 0, text: 'Reading your preferences' },
  { at: 3, text: 'Shortlisting hotels in your budget' },
  { at: 8, text: 'Picking sights and grouping them by area' },
  { at: 15, text: 'Ordering each day around travel time' },
  { at: 24, text: 'Checking the plan before saving' },
]

function Step({ n, title, hint, done, children }) {
  return (
    <section className='grid grid-cols-[2rem_1fr] gap-x-4 md:gap-x-6'>
      <div className='flex flex-col items-center'>
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold transition-colors ${
            done ? 'bg-ink text-white' : 'border border-gray-200 text-gray-400'
          }`}
        >
          {done ? <FiCheck className='h-4 w-4' /> : n}
        </span>
        <span className='mt-2 w-px flex-1 bg-gray-100' />
      </div>
      <div className='pb-10'>
        <h2 className='text-[17px] font-bold text-gray-900 leading-8'>{title}</h2>
        {hint && <p className='text-sm text-gray-500 -mt-0.5 mb-4'>{hint}</p>}
        {!hint && <div className='mb-3' />}
        {children}
      </div>
    </section>
  )
}

function DayStepper({ value, onChange }) {
  const dec = () => onChange(Math.max(MIN_DAYS, value - 1))
  const inc = () => onChange(Math.min(MAX_DAYS, value + 1))
  return (
    <div className='flex flex-wrap items-center gap-4'>
      <div className='inline-flex items-center rounded-xl border border-gray-200 bg-white'>
        <button type='button' onClick={dec} disabled={value <= MIN_DAYS} aria-label='One day fewer' className='h-12 w-12 flex items-center justify-center text-gray-600 hover:text-gray-900 disabled:text-gray-300'>
          <FiMinus className='h-4 w-4' />
        </button>
        <span className='w-16 text-center font-display text-xl font-bold tabular-nums' aria-live='polite'>
          {value}
          <span className='ml-1 text-sm font-medium text-gray-400'>{value === 1 ? 'day' : 'days'}</span>
        </span>
        <button type='button' onClick={inc} disabled={value >= MAX_DAYS} aria-label='One day more' className='h-12 w-12 flex items-center justify-center text-gray-600 hover:text-gray-900 disabled:text-gray-300'>
          <FiPlus className='h-4 w-4' />
        </button>
      </div>
      <div className='flex gap-1.5' role='radiogroup' aria-label='Trip length'>
        {Array.from({ length: MAX_DAYS - MIN_DAYS + 1 }, (_, i) => i + MIN_DAYS).map((d) => (
          <button
            key={d}
            type='button'
            role='radio'
            aria-checked={value === d}
            onClick={() => onChange(d)}
            className={`h-9 w-9 rounded-full text-sm font-semibold transition-colors ${
              value === d ? 'bg-ink text-white' : 'bg-gray-50 text-gray-500 hover:bg-gray-100 hover:text-gray-900'
            }`}
          >
            {d}
          </button>
        ))}
      </div>
    </div>
  )
}

function GeneratingPanel({ destination, startedAt }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 250)
    return () => clearInterval(t)
  }, [startedAt])
  const current = STAGES.reduce((acc, s, i) => (elapsed >= s.at ? i : acc), 0)
  // Eases towards 92% so the bar never claims to be done before the server answers.
  const pct = Math.min(92, Math.round(92 * (1 - Math.exp(-elapsed / 14))))
  return (
    <div className='rounded-2xl border border-gray-100 bg-stone-50 p-6' role='status' aria-live='polite'>
      <div className='flex items-baseline justify-between gap-4'>
        <p className='font-display font-bold text-gray-900'>Planning {destination}</p>
        <p className='text-xs tabular-nums text-gray-400'>{Math.floor(elapsed)}s</p>
      </div>
      <div className='mt-4 h-1 overflow-hidden rounded-full bg-gray-200'>
        <div className='h-full rounded-full bg-brand transition-[width] duration-500 ease-out' style={{ width: `${pct}%` }} />
      </div>
      <ol className='mt-5 space-y-2.5'>
        {STAGES.map((s, i) => (
          <li key={s.text} className={`flex items-center gap-3 text-sm transition-colors ${i < current ? 'text-gray-400' : i === current ? 'text-gray-900 font-medium' : 'text-gray-300'}`}>
            {i < current ? (
              <FiCheck className='h-4 w-4 text-emerald-500' />
            ) : i === current ? (
              <span className='h-4 w-4 rounded-full border-2 border-gray-200 border-t-brand animate-spin' />
            ) : (
              <span className='h-4 w-4 flex items-center justify-center'><span className='h-1.5 w-1.5 rounded-full bg-gray-300' /></span>
            )}
            {s.text}
          </li>
        ))}
      </ol>
      {elapsed > 40 && <p className='mt-4 text-xs text-gray-500'>Taking longer than usual. The AI is busy, so we're retrying for you.</p>}
    </div>
  )
}

function CreateTrip() {
  const [params] = useSearchParams()
  const preset = params.get('destination')?.slice(0, 100) ?? ''
  const presetDays = Number(params.get('days'))

  const [destination, setDestination] = useState(preset ? { label: preset, placeId: null } : null)
  const [days, setDays] = useState(Number.isInteger(presetDays) && presetDays >= MIN_DAYS && presetDays <= MAX_DAYS ? presetDays : 3)
  const [budget, setBudget] = useState('')
  const [travelers, setTravelers] = useState('')
  const [fresh, setFresh] = useState(false)
  const [startedAt, setStartedAt] = useState(null)
  const [failure, setFailure] = useState(null)
  const [quota, setQuota] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    let cancelled = false
    fetchQuota().then((q) => { if (!cancelled) setQuota(q) }).catch(() => {}) // the page works without it
    return () => { cancelled = true }
  }, [])

  const loading = startedAt !== null
  const missing = [!destination && 'a destination', !budget && 'a budget', !travelers && 'who is going'].filter(Boolean)
  const isReady = missing.length === 0
  // Out of quota only blocks a forced fresh plan: a saved (cached) plan can still be served.
  const outOfQuota = Boolean(quota && quota.remaining === 0 && fresh)

  const onGenerate = async () => {
    if (!isReady || loading) return
    setFailure(null)
    setStartedAt(Date.now())
    try {
      const result = await generateTrip({ destination: destination.label, days, budget, travelers, fresh })
      if (result.cached) toast('Loaded a ready-made plan. It didn’t use any of your daily plans.')
      else if (typeof result.remainingToday === 'number') toast(`Itinerary ready. ${result.remainingToday} AI ${result.remainingToday === 1 ? 'plan' : 'plans'} left today.`)
      navigate(`/view-trip/${result.tripId}`)
    } catch (err) {
      console.error(err)
      setStartedAt(null)
      setFailure({ code: err?.code, message: err?.message || 'Something went wrong.' })
      if (err?.code === 'daily_limit_reached') setQuota((q) => (q ? { ...q, remaining: 0 } : q))
    }
  }

  return (
    <div className='min-h-screen bg-white'>
      <div className='mx-auto grid max-w-5xl gap-12 px-5 pb-24 pt-10 md:px-10 lg:grid-cols-[1fr_280px] lg:pt-14'>
        <div>
          <p className='text-xs font-semibold uppercase tracking-[0.18em] text-brand'>New trip</p>
          <h1 className='mt-2 text-3xl md:text-4xl font-extrabold text-gray-900'>Where are you headed?</h1>
          <p className='mt-2 mb-10 max-w-lg text-gray-500'>Four quick choices. You'll get hotels and a day-by-day plan you can open in Maps.</p>

          <Step n={1} title='Destination' done={Boolean(destination)}>
            <PlacesAutocomplete onChange={setDestination} initialValue={preset} />
          </Step>

          <Step n={2} title='How long?' hint={`${MIN_DAYS} to ${MAX_DAYS} days. Longer trips work best split by city.`} done>
            <DayStepper value={days} onChange={setDays} />
          </Step>

          <Step n={3} title='Budget' hint='Sets the hotel class and the kind of places we suggest.' done={Boolean(budget)}>
            <div className='grid gap-3 sm:grid-cols-3' role='radiogroup' aria-label='Budget'>
              {BUDGET_OPTIONS.map((item) => {
                const c = BUDGET_COPY[item.id]
                const sel = budget === item.id
                return (
                  <button
                    key={item.id}
                    type='button'
                    role='radio'
                    aria-checked={sel}
                    onClick={() => setBudget(item.id)}
                    className={`rounded-xl border p-4 text-left transition-all ${sel ? 'border-ink ring-1 ring-ink' : 'border-gray-200 hover:border-gray-300'}`}
                  >
                    <span className='flex items-baseline justify-between'>
                      <span className='font-semibold text-gray-900'>{c.label}</span>
                      <span className='font-display text-sm font-bold tracking-wider text-gray-300'>
                        <span className={sel ? 'text-brand' : 'text-gray-500'}>{c.price}</span>
                        {'$$$'.slice(c.price.length)}
                      </span>
                    </span>
                    <span className='mt-1 block text-xs leading-relaxed text-gray-500'>{c.hint}</span>
                  </button>
                )
              })}
            </div>
          </Step>

          <Step n={4} title='Who’s going?' done={Boolean(travelers)}>
            <div className='flex flex-wrap gap-2' role='radiogroup' aria-label='Travelers'>
              {TRAVELER_OPTIONS.map((item) => {
                const sel = travelers === item.id
                return (
                  <button
                    key={item.id}
                    type='button'
                    role='radio'
                    aria-checked={sel}
                    onClick={() => setTravelers(item.id)}
                    className={`rounded-full border px-5 py-2.5 text-sm transition-all ${
                      sel ? 'border-ink bg-ink text-white' : 'border-gray-200 text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    <span className='font-semibold'>{item.title}</span>
                    <span className={`ml-2 ${sel ? 'text-white/60' : 'text-gray-400'}`}>{item.people}</span>
                  </button>
                )
              })}
            </div>
          </Step>

          <div className='md:pl-14 pl-12'>
            {loading ? (
              <GeneratingPanel destination={destination.label.split(',')[0]} startedAt={startedAt} />
            ) : (
              <>
                {failure && (
                  <div className='mb-5 flex gap-3 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700' role='alert'>
                    <FiAlertCircle className='mt-0.5 h-4 w-4 shrink-0' />
                    <div>
                      <p>{failure.message}</p>
                      {['ai_busy', 'ai_timeout', 'ai_failed', 'network_error', 'bad_model_output'].includes(failure.code) && (
                        <button type='button' onClick={onGenerate} className='mt-2 font-semibold underline underline-offset-2'>Try again</button>
                      )}
                    </div>
                  </div>
                )}
                <button
                  type='button'
                  disabled={!isReady || outOfQuota}
                  onClick={onGenerate}
                  className={`group inline-flex w-full items-center justify-center gap-2 rounded-xl px-6 py-4 font-semibold transition-all sm:w-auto ${
                    isReady && !outOfQuota ? 'bg-brand text-white hover:bg-brand-dark shadow-sm' : 'cursor-not-allowed bg-gray-100 text-gray-400'
                  }`}
                >
                  Build my itinerary
                  <FiArrowRight className='h-4 w-4 transition-transform group-enabled:group-hover:translate-x-0.5' />
                </button>
                {!isReady && <p className='mt-3 text-sm text-gray-400'>Still needed: {missing.join(', ')}.</p>}
                {isReady && outOfQuota && <p className='mt-3 text-sm text-amber-700'>You've used today's AI plans. Untick the box below to load a saved plan instead.</p>}
                <label className='mt-6 flex w-fit cursor-pointer select-none items-center gap-2.5 text-sm text-gray-500'>
                  <input type='checkbox' checked={fresh} onChange={(e) => setFresh(e.target.checked)} className='h-4 w-4 rounded border-gray-300 accent-ink' />
                  Always write a new plan (skips saved plans, uses 1 of your daily plans)
                </label>
              </>
            )}
          </div>
        </div>

        {/* Summary rail */}
        <aside className='hidden lg:block'>
          <div className='sticky top-24 rounded-2xl border border-gray-100 p-5'>
            <p className='text-xs font-semibold uppercase tracking-[0.16em] text-gray-400'>Your trip</p>
            <dl className='mt-4 space-y-3 text-sm'>
              {[
                ['Destination', destination?.label],
                ['Length', `${days} ${days === 1 ? 'day' : 'days'}`],
                ['Budget', budget && BUDGET_COPY[budget].label],
                ['Travelers', travelers && TRAVELER_OPTIONS.find((t) => t.id === travelers)?.title],
              ].map(([k, v]) => (
                <div key={k} className='flex justify-between gap-3'>
                  <dt className='text-gray-400'>{k}</dt>
                  <dd className={`text-right font-medium ${v ? 'text-gray-900' : 'text-gray-300'}`}>{v || 'Not set'}</dd>
                </div>
              ))}
            </dl>
            {quota && (
              <div className='mt-5 border-t border-gray-100 pt-4'>
                <div className='flex justify-between text-xs'>
                  <span className='text-gray-500'>AI plans today</span>
                  <span className='font-semibold tabular-nums text-gray-900'>{quota.remaining} / {quota.limit} left</span>
                </div>
                <div className='mt-2 h-1 rounded-full bg-gray-100'>
                  <div className='h-full rounded-full bg-ink' style={{ width: `${(quota.remaining / quota.limit) * 100}%` }} />
                </div>
                <p className='mt-2 text-[11px] leading-relaxed text-gray-400'>Saved plans for popular trips don't count. Resets at midnight UTC.</p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}

export default CreateTrip
