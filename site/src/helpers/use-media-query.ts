import { useEffect, useState } from 'react'

/** Whether `query` matches; `undefined` until it's known (on the server and the first client render). */
export function useMediaQueryOrUnknown(query: string): boolean | undefined {
  const [matches, setMatches] = useState<boolean | undefined>(undefined)

  useEffect(() => {
    const mql = window.matchMedia(query)
    const update = () => setMatches(mql.matches)
    update()
    mql.addEventListener('change', update)
    return () => mql.removeEventListener('change', update)
  }, [query])

  return matches
}

export function useMediaQuery(query: string): boolean {
  return useMediaQueryOrUnknown(query) ?? false
}
