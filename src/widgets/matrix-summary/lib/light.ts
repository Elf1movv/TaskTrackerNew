import type { PointerEvent } from "react"
export function trackLight(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget
  if (
    e.pointerType !== "mouse" ||
    e.buttons ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  ) {
    el.removeAttribute("data-light")
    return
  }
  const b = el.getBoundingClientRect()
  if (!b.width || !b.height) return
  const x = (e.clientX - b.left) / b.width - 0.5
  const y = (e.clientY - b.top) / b.height - 0.5
  el.style.setProperty("--angle", 112 + 36 * x - 40 * y + "deg")
  el.style.setProperty("--center", 50 + 68 * x + 20 * y + "%")
  el.dataset.light = "true"
}
export const light = {
  onPointerMove: trackLight,
  onPointerLeave: (e: PointerEvent<HTMLElement>) => e.currentTarget.removeAttribute("data-light"),
  onPointerDown: (e: PointerEvent<HTMLElement>) => e.currentTarget.removeAttribute("data-light"),
}
