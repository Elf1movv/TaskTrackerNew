import { useSyncExternalStore } from "react"

// "Is the app without a network right now?" — one flag for the whole app
// (offline view 2026-11-18, made reliable 2026-11-19 after the owner's phone
// tests). It is on when:
// - the start-up login check could not reach the server and this device has a
//   saved copy of the last person's data (RootLayout) — `startedOffline`;
// - or the connection is gone mid-session — `connectionLost`. Phones rarely
//   report this themselves (the browser's `offline`/`online` events often
//   never come, e.g. after airplane mode in an app on the home screen), so it
//   is also switched on by any data request failing for lack of a network,
//   and by a quick check whenever the app comes back to the screen.
// While on, changes are refused (shared/lib/storage/usePersistedCollection),
// a strip says so (app/layouts/OfflineBanner), and the app asks the server
// itself whether it's reachable again — with growing pauses, so a server
// that is down isn't flooded by phones that do have a network.

let startedOffline = false
let connectionLost = typeof navigator !== "undefined" && navigator.onLine === false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach(l => l())

export function isOfflineMode(): boolean {
  return startedOffline || connectionLost
}

const CHECK_TIMEOUT_MS = 4000
// Pauses between checks while offline: 5 s, 10 s, 20 s, 30 s, then every minute.
export const CHECK_PAUSES_MS = [5000, 10000, 20000, 30000, 60000]
const VISIBLE_CHECK_EVERY_MS = 30000

let checkTimer: ReturnType<typeof setTimeout> | undefined
let attempt = 0
let checking: Promise<boolean> | undefined
let lastCheck = 0

// A failed request that means "no network" (fetch can't connect, or our own
// timeout fired) — not a server answer such as 409 or 500.
export function isNetworkError(err: unknown): boolean {
  if (err instanceof TypeError) return true
  const name = (err as { name?: string } | null)?.name
  return name === "AbortError" || name === "TimeoutError"
}

function scheduleCheck() {
  if (checkTimer !== undefined || typeof window === "undefined") return
  const pause = CHECK_PAUSES_MS[Math.min(attempt, CHECK_PAUSES_MS.length - 1)]
  checkTimer = setTimeout(() => {
    checkTimer = undefined
    attempt++
    void checkConnection().then(ok => {
      if (!ok && isOfflineMode()) scheduleCheck()
    })
  }, pause)
}

function stopChecking() {
  if (checkTimer !== undefined) clearTimeout(checkTimer)
  checkTimer = undefined
  attempt = 0
}

function goOffline() {
  if (connectionLost) return
  connectionLost = true
  scheduleCheck()
  notify()
}

// Back online. After an offline start the page reloads (the login check then
// runs for real); after a mid-session loss the strip just goes away.
function backOnline() {
  stopChecking()
  const wasOffline = isOfflineMode()
  connectionLost = false
  if (startedOffline) window.location.reload()
  else if (wasOffline) {
    notify()
    window.dispatchEvent(new Event("connection-restored"))
  }
}

// Asks the server once. Used by the timer, the strip's "Retry" button and the
// return-to-screen check.
export function checkConnection(): Promise<boolean> {
  checking ??= probeConnection().finally(() => { checking = undefined })
  return checking
}

async function probeConnection(): Promise<boolean> {
  lastCheck = Date.now()
  try {
    const res = await fetch("/api/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    })
    if (res.ok) {
      backOnline()
      return true
    }
    return false
  } catch {
    goOffline()
    return false
  }
}

// A data request failed for lack of a network (usePersistedCollection).
export function reportNetworkFailure(): void {
  goOffline()
}

export function markStartedOffline(): void {
  if (startedOffline) return
  startedOffline = true
  scheduleCheck()
  notify()
}

// The login check got through after all (it was only slow): normal mode.
export function markOnline(): void {
  if (!isOfflineMode()) return
  startedOffline = false
  connectionLost = false
  stopChecking()
  notify()
}

if (typeof window !== "undefined") {
  window.addEventListener("offline", goOffline)
  window.addEventListener("online", () => {
    if (isOfflineMode()) void checkConnection()
  })
  // Back in the app: when offline, check now; when online, check at most every
  // 30 s whether that's still true — that is how airplane mode switched on
  // while the app was in the background gets noticed.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return
    if (isOfflineMode() || Date.now() - lastCheck > VISIBLE_CHECK_EVERY_MS) void checkConnection()
  })
  if (connectionLost) scheduleCheck()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useIsOffline(): boolean {
  return useSyncExternalStore(subscribe, isOfflineMode, () => false)
}
