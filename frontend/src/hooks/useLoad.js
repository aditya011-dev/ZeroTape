import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * useLoad(fn, deps) — standard data hook for every panel.
 * Returns { data, loading, error, reload }. error is an ApiError
 * (check error.isDenied for the 403 state, error.isOffline for backend-down).
 * `fn` must be stable-ish; pass deps that should trigger a reload (e.g. role).
 */
export function useLoad(fn, deps = []) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const seq = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++seq.current
    setLoading(true)
    try {
      const result = await fnRef.current()
      if (seq.current === mine) { setData(result); setError(null) }
      return result
    } catch (e) {
      if (seq.current === mine) setError(e)
      return null
    } finally {
      if (seq.current === mine) setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => { reload() }, [reload])
  return { data, loading, error, reload, setData }
}
