import { useEffect, useState } from 'react'
import { FiImage } from 'react-icons/fi'
import { loadPhoto } from '@/lib/photos'

// Shows a real photo of a place. The lookup goes through our server (no key in the browser).
// While it loads: a shimmer. If Places has no photo: a quiet tinted panel with the place name, not a stock image.
// Google requires the photo author to be credited whenever a photo is shown, so the credit is rendered too.
function PlacePhoto({ query, alt = '', className = '', showCredit = true }) {
  const [state, setState] = useState({ status: query ? 'loading' : 'empty', photo: null })
  const [imgLoaded, setImgLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    setImgLoaded(false)
    if (!query) {
      setState({ status: 'empty', photo: null })
      return undefined
    }
    setState({ status: 'loading', photo: null })
    loadPhoto(query).then((result) => {
      if (cancelled) return
      setState(result?.url ? { status: 'ready', photo: result } : { status: 'empty', photo: null })
    })
    return () => {
      cancelled = true
    }
  }, [query])

  const showShimmer = state.status === 'loading' || (state.status === 'ready' && !imgLoaded)

  return (
    <div className={`relative overflow-hidden bg-stone-100 ${className}`}>
      {state.status === 'ready' && (
        <img
          src={state.photo.url}
          alt={alt}
          loading='lazy'
          referrerPolicy='no-referrer'
          onLoad={() => setImgLoaded(true)}
          onError={() => setState({ status: 'empty', photo: null })}
          className={`h-full w-full object-cover transition-opacity duration-500 ${imgLoaded ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
      {showShimmer && <div className='skeleton absolute inset-0 !rounded-none' aria-hidden='true' />}
      {state.status === 'empty' && (
        <div className='absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-stone-100 to-stone-200 text-stone-400'>
          <FiImage className='h-5 w-5' aria-hidden='true' />
          {alt && <span className='px-3 text-center text-[11px] font-medium leading-tight line-clamp-2'>{alt}</span>}
        </div>
      )}
      {showCredit && imgLoaded && state.photo?.attribution && (
        <span className='absolute bottom-1.5 right-1.5 max-w-[70%] truncate rounded-full bg-black/35 px-2 py-0.5 text-[9px] text-white/85 backdrop-blur-sm' title={`Photo by ${state.photo.attribution} via Google`}>
          © {state.photo.attribution}
        </span>
      )}
    </div>
  )
}

export default PlacePhoto
