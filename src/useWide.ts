import { useEffect, useState } from 'react'

/** Whether the window is wide enough for the panels beside the note (else they float over it). */
export function useWide(query = '(min-width: 1280px)') {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const update = () => setWide(m.matches)
    m.addEventListener('change', update)
    return () => m.removeEventListener('change', update)
  }, [query])
  return wide
}
