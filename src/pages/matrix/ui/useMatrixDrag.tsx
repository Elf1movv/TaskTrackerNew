import { useEffect, useRef, useState, type PointerEvent } from "react"
import { createPortal } from "react-dom"
import type { Entry } from "@/entities/matrix"
import styles from "./matrix.module.css"

type Gesture = { entry: Entry; title: string; pointer: number; x: number; y: number; active: boolean }

export function useMatrixDrag(
  disabled: boolean,
  names: string[],
  move: (entry: Entry, zone: number) => void,
) {
  const current = useRef<Gesture | null>(null)
  const [title, show] = useState("")
  const [over, setOver] = useState<number>()
  const preview = useRef<HTMLDivElement>(null)
  const blockClick = useRef(0)
  function cancel() {
    if (current.current?.active) blockClick.current = Date.now() + 300
    current.current = null
    show("")
    setOver(undefined)
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") cancel()
    }
    window.addEventListener("blur", cancel)
    window.addEventListener("keydown", escape)
    return () => {
      window.removeEventListener("blur", cancel)
      window.removeEventListener("keydown", escape)
    }
  }, [])
  useEffect(() => {
    if (!disabled || !current.current) return
    const id = requestAnimationFrame(cancel)
    return () => cancelAnimationFrame(id)
  }, [disabled])
  function target(e: PointerEvent) {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-matrix-drop]")
    if (el) return Number(el.dataset.matrixDrop)
  }
  function bind(entry: Entry, title: string) {
    return {
      onPointerDown(e: PointerEvent<HTMLDivElement>) {
        light.onPointerDown(e)
        if (disabled || !e.isPrimary || e.button !== 0 || current.current) return
        const node = e.target as Element
        if (!node.closest("[data-handle]") && (e.pointerType !== "mouse" || !node.closest("[data-body]")))
          return
        e.currentTarget
          .querySelector<HTMLElement>(node.closest("[data-handle]") ? "[data-handle]" : "[data-body]")
          ?.setPointerCapture(e.pointerId)
        current.current = { entry, title, pointer: e.pointerId, x: e.clientX, y: e.clientY, active: false }
      },
      onPointerLeave: light.onPointerLeave,
      onPointerMove(e: PointerEvent<HTMLDivElement>) {
        trackLight(e)
        const g = current.current
        if (!g || g.pointer !== e.pointerId || disabled) return
        if (!g.active) {
          if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return

          g.active = true
          show(g.title)
        }
        if (preview.current)
          preview.current.style.transform = "translate3d(" + e.clientX + "px," + e.clientY + "px,0)"
        setOver(target(e))
      },
      onPointerUp(e: PointerEvent<HTMLDivElement>) {
        const g = current.current
        if (!g || g.pointer !== e.pointerId) return
        const zone = g.active ? target(e) : undefined
        cancel()
        if (!disabled && zone !== undefined && zone !== g.entry.zone) move(g.entry, zone)
      },
      onLostPointerCapture(e: PointerEvent<HTMLDivElement>) {
        if (current.current?.pointer === e.pointerId && e.currentTarget.contains(e.target as Node)) cancel()
      },
      onPointerCancel: cancel,
      onClickCapture(e: React.MouseEvent) {
        if (e.detail && Date.now() < blockClick.current) {
          e.preventDefault()
          e.stopPropagation()
        }
      },
    }
  }
  return {
    bind,
    over,
    overlay: createPortal(
      <>
        <div ref={preview} className={styles.preview} aria-hidden="true">
          {title && <span>{title}</span>}
        </div>
        {title && (
          <div className={styles.dock} aria-hidden="true">
            {names.map((name, i) => (
              <div
                key={i}
                data-zone={i}
                data-matrix-drop={i}
                data-over={over === i}
                className={styles.choice}
              >
                {name}
              </div>
            ))}
          </div>
        )}
      </>,
      document.body,
    ),
  }
}

function trackLight(e: PointerEvent<HTMLElement>) {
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
