import { useEffect, useState } from "react"

export function useGoogleEnabled() {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch("/api/auth/providers", { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted) setEnabled(data?.google === true) })
      .catch(() => { /* Email access remains available offline. */ })
    return () => controller.abort()
  }, [])
  return enabled
}
