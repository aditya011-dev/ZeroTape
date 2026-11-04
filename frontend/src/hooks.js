import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

// Fetch-on-mount + manual refresh helper. Returns { data, error, loading, refresh }.
// Pass intervalMs to poll.
export function useApi(path, { intervalMs = 0 } = {}) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const pathRef = useRef(path)
  pathRef.current = path

  const refresh = useCallback(async () => {
    try {
      const d = await api.get(pathRef.current)
      setData(d)
      setError(null)
    } catch (e) {
      setError(e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setLoading(true)
    refresh()
    if (!intervalMs) return undefined
    const t = setInterval(refresh, intervalMs)
    return () => clearInterval(t)
  }, [refresh, intervalMs, path])

  return { data, error, loading, refresh }
}
