import { useEffect, useSyncExternalStore } from "react"

// The installable-app (PWA) side of the site, 2026-11-12: registers the
// service worker (public/sw.js), keeps Chrome's install prompt for the
// "Install the app" button in settings, and keeps the browser/OS bar color
// in step with the app's theme.

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let installedHere = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach(listener => listener())

// The visible part of the screen (what's left above a phone keyboard, and
// where it is after the browser scrolled for it) as CSS variables on <html>:
// dialogs centre themselves in it (shared/ui/dialog.tsx). Without
// visualViewport the dialog falls back to the whole screen.
function trackVisibleViewport() {
  const viewport = window.visualViewport
  if (!viewport) return
  const style = document.documentElement.style
  const update = () => {
    if (viewport.height <= 0) return
    style.setProperty("--vv-height", `${viewport.height}px`)
    style.setProperty("--vv-top", `${viewport.offsetTop}px`)
    style.setProperty("--vv-width", `${viewport.width || window.innerWidth}px`)
    style.setProperty("--vv-left", `${viewport.offsetLeft || 0}px`)
  }
  update()
  viewport.addEventListener("resize", update)
  viewport.addEventListener("scroll", update)
  // Mobile Safari can finish panning the page after the last viewport event.
  let settle = 0
  const afterFocus = () => {
    update()
    window.clearTimeout(settle)
    settle = window.setTimeout(update, 350)
  }
  document.addEventListener("focusin", afterFocus)
  document.addEventListener("focusout", afterFocus)
  window.addEventListener("pageshow", update)
}

// How far to scroll so `target` (a form box, in screen pixels) sits inside
// `visible` (the part of the screen above the keyboard and below the top
// bar): positive = scroll down. If the box is taller than the space, its top
// wins — the field being typed into is near the top of its form.
export function revealScrollDelta(
  target: { top: number; bottom: number },
  visible: { top: number; bottom: number },
  margin = 12,
): number {
  const room = visible.bottom - visible.top - 2 * margin
  if (target.bottom - target.top > room) return target.top - (visible.top + margin)
  if (target.bottom > visible.bottom - margin) return target.bottom - (visible.bottom - margin)
  if (target.top < visible.top + margin) return target.top - (visible.top + margin)
  return 0
}

const TOP_BAR_HEIGHT = 60 // app/layouts/TopBar on phones

// Phones: when the keyboard opens for a field, scroll the field's form above
// the keyboard (owner, 2026-11-18 — forms near the bottom of a screen were
// hidden under it). Dialogs already sit above the keyboard on their own
// (shared/ui/dialog.tsx); this covers the forms written into the page itself
// (habit, task, goal, note…). The "form" is the field's largest ancestor
// that still fits in the space left — so its Save button shows too.
function keepFocusedFieldVisible() {
  const viewport = window.visualViewport
  if (!viewport) return
  const reveal = () => {
    const field = document.activeElement
    if (!(field instanceof HTMLElement) || !field.matches("input, textarea, [contenteditable='true']")) return
    const dialog = field.closest("[role='dialog'], [role='alertdialog']")
    if (dialog) {
      // Only scroll inside the active layer, never the form behind a picker.
      for (let box = field.parentElement; box && dialog.contains(box); box = box.parentElement) {
        if (box.scrollHeight <= box.clientHeight || !/auto|scroll/.test(getComputedStyle(box).overflowY)) continue
        const rect = box.getBoundingClientRect()
        const delta = revealScrollDelta(field.getBoundingClientRect(), {
          top: Math.max(rect.top, viewport.offsetTop),
          bottom: Math.min(rect.bottom, viewport.offsetTop + viewport.height),
        })
        if (delta) box.scrollTop += delta
      }
      return
    }
    const visible = { top: viewport.offsetTop + TOP_BAR_HEIGHT, bottom: viewport.offsetTop + viewport.height }
    const room = visible.bottom - visible.top - 24
    let box: HTMLElement = field
    for (let node = field.parentElement; node && node !== document.body; node = node.parentElement) {
      if (node.tagName === "MAIN" || node.getBoundingClientRect().height > room) break
      box = node
    }
    const rect = box.getBoundingClientRect()
    const delta = revealScrollDelta(rect, visible)
    if (delta === 0) return
    const scroller = field.closest("main") ?? document.scrollingElement
    scroller?.scrollBy({ top: delta, behavior: "smooth" })
  }
  let timer = 0
  const schedule = () => {
    window.clearTimeout(timer)
    // Wait for the keyboard animation to settle.
    timer = window.setTimeout(reveal, 250)
  }
  viewport.addEventListener("resize", schedule)
  viewport.addEventListener("scroll", schedule)
  document.addEventListener("focusin", schedule)
}

// Called once from main.tsx before the app renders: Chrome fires
// `beforeinstallprompt` early, often before any React component exists.
export function initPwa() {
  trackVisibleViewport()
  if (window.matchMedia?.("(max-width: 767px), (pointer: coarse)").matches) keepFocusedFieldVisible()
  window.addEventListener("beforeinstallprompt", event => {
    // Keep the browser's own mini-bar from popping up at a random moment —
    // the install offer lives in settings.
    event.preventDefault()
    installedHere = false
    deferredPrompt = event as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener("appinstalled", () => {
    installedHere = true
    deferredPrompt = null
    notify()
  })
  // Only the built site: in `npm run dev` a service worker would keep serving
  // stale pages between code changes.
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(err => console.error(err))
    })
  }
}

// Already opened as an installed app (home-screen icon, own window).
export function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

// iPhone/iPad: no install prompt there — the person adds the site through
// the Share menu, so we show instructions instead. iPadOS reports itself as
// a Mac, hence the touch check.
function isIos(): boolean {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)
}

// Android browsers that can't install a site as an app: "Add to home screen"
// there makes a bookmark with the browser's own icon that opens a new tab
// (user report 2026-11-12: Yandex Browser on an Oppo). They never send
// `beforeinstallprompt`, so instead we offer to open the site in Chrome.
// HeyTap — the stock browser on Oppo/Realme/OnePlus; Miui — on Xiaomi.
const NO_INSTALL_BROWSERS = /YaBrowser|YaApp|HeyTapBrowser|MiuiBrowser/

function isAndroidWithoutInstall(): boolean {
  const ua = navigator.userAgent
  return /Android/.test(ua) && NO_INSTALL_BROWSERS.test(ua)
}

// An Android "intent" link: opens this site in Chrome; without Chrome — its
// Google Play page.
export function chromeIntentUrl(): string {
  const fallback = encodeURIComponent("https://play.google.com/store/apps/details?id=com.android.chrome")
  return `intent://${location.host}/today#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`
}

export type InstallMode = "prompt" | "ios" | "chrome" | "android" | "desktop" | null

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getMode(): InstallMode {
  if (installedHere || isStandalone()) return null
  if (deferredPrompt) return "prompt"
  if (isIos()) return "ios"
  if (isAndroidWithoutInstall()) return "chrome"
  return /Android/.test(navigator.userAgent) ? "android" : "desktop"
}

// A missing native prompt is not evidence that the site is installed.
export function usePwaInstall() {
  const mode = useSyncExternalStore(subscribe, getMode, () => null)
  async function promptInstall() {
    const event = deferredPrompt
    if (!event) return false
    // Consume this one-shot event before awaiting the browser. A new
    // offer may arrive while the first dialog is still open.
    deferredPrompt = null
    notify()
    try {
      await event.prompt()
      return true
    } catch {
      return false
    }
  }
  return { mode, promptInstall }
}

// The phone's status bar / the installed window's title bar takes this
// color — matching the page background makes it look like part of the app.
export function useThemeColorSync(theme: string | undefined) {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (!meta) return
    // Next frame: this effect runs before ThemeProvider's own effect puts the
    // theme class on <html>, so reading right away gave the other theme's
    // color.
    const frame = requestAnimationFrame(() => {
      const color = getComputedStyle(document.documentElement).getPropertyValue("--background").trim()
      meta.content = color || "#0b1117"
    })
    return () => cancelAnimationFrame(frame)
  }, [theme])
}

// The initial route calls this after its screen is ready. Keep the first-launch
// animation (or the brief repeat appearance) for the time set by splash.js.
export function hideSplash() {
  const splash = document.getElementById("splash")
  if (!splash || splash.dataset.hiding) return
  splash.dataset.hiding = "1"
  const minMs = Number(document.documentElement.dataset.splashMinMs || 0)
  // Counted from when the splash appeared (public/splash.js), 2026-11-19.
  const start = Number(document.documentElement.dataset.splashStart || 0)
  const wait = Math.max(0, minMs - (performance.now() - start))
  window.setTimeout(() => {
    // public/splash.js is about to reload into a new version — keep the
    // splash up until then (2026-11-18).
    if (splash.dataset.reloading) return
    splash.classList.add("splash-hide")
    window.setTimeout(() => splash.remove(), 180)
  }, wait)
}
