import { useEffect, useId, useRef, useState } from 'react'
import { FiMapPin, FiSearch, FiX } from 'react-icons/fi'
import { searchPlaces } from '@/lib/api'

// Destination search box. It asks OUR server (/api/places-autocomplete), which holds the Places key.
// `onChange` receives { label, placeId } after a suggestion is picked, and null while the user is typing.
// `initialValue` pre-selects a destination (used by the quick-start links on the landing page).
function PlacesAutocomplete({ onChange, initialValue = '' }) {
  const [query, setQuery] = useState(initialValue)
  const [suggestions, setSuggestions] = useState([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [error, setError] = useState('')
  const [searching, setSearching] = useState(false)
  const [chosen, setChosen] = useState(Boolean(initialValue))
  const [touched, setTouched] = useState(false)
  const justChose = useRef(Boolean(initialValue))
  const inputRef = useRef(null)
  const listId = useId()

  useEffect(() => {
    if (justChose.current) {
      justChose.current = false
      return undefined
    }
    const text = query.trim()
    if (text.length < 2) {
      setSuggestions([])
      setSearching(false)
      return undefined
    }
    const controller = new AbortController()
    setSearching(true)
    const timer = setTimeout(() => {
      searchPlaces(text, controller.signal)
        .then((data) => {
          setSuggestions(data.suggestions ?? [])
          setActive(-1)
          setOpen(true)
          setError('')
          setSearching(false)
        })
        .catch((err) => {
          if (err?.name === 'AbortError') return
          setError(err.message)
          setSearching(false)
        })
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query])

  const choose = (item) => {
    justChose.current = true
    setQuery(item.label)
    setSuggestions([])
    setOpen(false)
    setError('')
    setChosen(true)
    onChange({ label: item.label, placeId: item.id })
  }

  const clear = () => {
    setQuery('')
    setSuggestions([])
    setChosen(false)
    setTouched(false)
    setError('')
    onChange(null)
    inputRef.current?.focus()
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !chosen && suggestions.length > 0 && active < 0) {
      // Enter with nothing highlighted picks the top suggestion instead of doing nothing.
      e.preventDefault()
      choose(suggestions[0])
      return
    }
    if (!open || suggestions.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (i <= 0 ? suggestions.length - 1 : i - 1))
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault()
      choose(suggestions[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const typedButNotPicked = touched && !chosen && query.trim().length >= 2 && !searching && !open
  const noResults = open && !searching && query.trim().length >= 2 && suggestions.length === 0 && !error

  return (
    <div className='relative'>
      <div
        className={`flex items-center gap-3 rounded-xl border bg-white px-4 h-14 transition-colors focus-within:border-ink ${
          typedButNotPicked ? 'border-amber-400' : 'border-gray-200'
        }`}
      >
        {chosen ? <FiMapPin className='h-5 w-5 text-brand shrink-0' /> : <FiSearch className='h-5 w-5 text-gray-400 shrink-0' />}
        <input
          ref={inputRef}
          placeholder='Where to? Try "Lisbon" or "Kyoto"'
          value={query}
          role='combobox'
          aria-expanded={open && suggestions.length > 0}
          aria-controls={listId}
          aria-autocomplete='list'
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete='off'
          className='flex-1 min-w-0 bg-transparent text-base font-medium text-gray-900 placeholder:text-gray-400 placeholder:font-normal outline-none'
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setChosen(false)
            onChange(null)
          }}
          onKeyDown={onKeyDown}
          onBlur={() => {
            setOpen(false)
            setTouched(true)
          }}
        />
        {searching && (
          <span className='h-4 w-4 shrink-0 rounded-full border-2 border-gray-200 border-t-gray-600 animate-spin' role='status' aria-label='Searching' />
        )}
        {query && !searching && (
          <button
            type='button'
            onClick={clear}
            aria-label='Clear destination'
            className='shrink-0 rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700'
          >
            <FiX className='h-4 w-4' />
          </button>
        )}
      </div>

      {open && suggestions.length > 0 && (
        <ul
          id={listId}
          role='listbox'
          className='absolute z-20 mt-2 w-full max-h-72 overflow-auto rounded-xl border border-gray-100 bg-white py-1.5 shadow-xl'
        >
          {suggestions.map((item, index) => {
            const [main, ...rest] = item.label.split(',')
            return (
              <li
                key={item.id || item.label}
                id={`${listId}-${index}`}
                role='option'
                aria-selected={index === active}
                className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm ${index === active ? 'bg-gray-50' : 'hover:bg-gray-50'}`}
                onMouseDown={(e) => {
                  e.preventDefault()
                  choose(item)
                }}
                onMouseEnter={() => setActive(index)}
              >
                <FiMapPin className='h-4 w-4 shrink-0 text-gray-300' />
                <span className='truncate'>
                  <span className='font-medium text-gray-900'>{main}</span>
                  {rest.length > 0 && <span className='text-gray-400'>,{rest.join(',')}</span>}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {noResults && <p className='mt-2 text-xs text-gray-500'>No cities match “{query.trim()}”. Check the spelling or try a nearby city.</p>}
      {typedButNotPicked && !error && (
        <p className='mt-2 text-xs text-amber-700'>Pick a city from the list so we know exactly where you mean.</p>
      )}
      {error && <p className='mt-2 text-xs text-red-600'>{error}</p>}
    </div>
  )
}

export default PlacesAutocomplete
