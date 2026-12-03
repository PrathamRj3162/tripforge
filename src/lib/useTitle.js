import { useEffect } from 'react'

// Sets the browser tab title for a page ("Lisbon · TripForge"), restoring the default on leave.
export function useTitle(title) {
  useEffect(() => {
    const previous = document.title
    if (title) document.title = `${title} · TripForge`
    return () => { document.title = previous }
  }, [title])
}
