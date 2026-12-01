import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { GripVertical } from "lucide-react"

type Gesture = {
  id: string
  title: string
  pointer: number
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  target: string | null
}

export function GoalSortList({
  children,
  className,
  onMove,
}: {
  children: ReactNode
  className?: string
  onMove: (source: string, target: string) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const frame = useRef(0)
  const highlighted = useRef<HTMLElement | null>(null)
  const source = useRef<HTMLElement | null>(null)
  const [preview, setPreview] = useState("")

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  function getRows(list: HTMLElement) {
    return [...list.querySelectorAll<HTMLElement>("[data-goal-sort-row]")].filter(
      row => row.closest("[data-goal-sort-list]") === list,
    )
  }

  function ownRow(element: Element, list: HTMLElement) {
    let row = element.closest<HTMLElement>("[data-goal-sort-row]")
    while (row && row.closest("[data-goal-sort-list]") !== list) {
      row = row.parentElement?.closest<HTMLElement>("[data-goal-sort-row]") ?? null
    }
    return row
  }

  function updateTarget(drag: Gesture, allowScroll: boolean) {
    const list = listRef.current
    if (!list) return
    const bounds = list.getBoundingClientRect()
    if (allowScroll && drag.x >= bounds.left - 20 && drag.x <= bounds.right + 20) {
      const scroller = list.closest("main")
      const screen = scroller?.getBoundingClientRect()
      if (scroller && screen) {
        if (drag.y > screen.bottom - 115 && drag.y < screen.bottom) scroller.scrollTop += 8
        if (drag.y < screen.top + 95 && drag.y >= screen.top) scroller.scrollTop -= 8
      }
    }
    const element = document.elementFromPoint(drag.x, drag.y)
    const row = element && ownRow(element, list)
    const target = row?.dataset.goalSortRow ?? null
    if (highlighted.current !== row) {
      highlighted.current?.removeAttribute("data-goal-insert")
      highlighted.current = row
    }
    drag.target = target === drag.id ? null : target
    if (row && drag.target) {
      const followsSource = Boolean(
        (source.current?.compareDocumentPosition(row) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
      )
      row.dataset.goalInsert = followsSource ? "after" : "before"
    }
    if (previewRef.current) {
      const left = Math.min(drag.x + 12, Math.max(4, window.innerWidth - previewRef.current.offsetWidth - 8))
      previewRef.current.style.transform =
        "translate3d(" + Math.max(4, left) + "px," + Math.max(4, drag.y - 46) + "px,0)"
    }
  }

  function tick() {
    const drag = gesture.current
    if (!drag?.active) return
    updateTarget(drag, true)
    frame.current = requestAnimationFrame(tick)
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || gesture.current) return
    const handle = (event.target as Element).closest("button[data-goal-sort-handle]:not(:disabled)")
    const row = handle?.closest<HTMLElement>("[data-goal-sort-row]")
    if (!row?.dataset.goalSortRow || row.closest("[data-goal-sort-list]") !== event.currentTarget) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    source.current = row
    gesture.current = {
      id: row.dataset.goalSortRow,
      title: row.dataset.goalSortTitle ?? "",
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
      target: null,
    }
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const drag = gesture.current
    if (!drag || drag.pointer !== event.pointerId) return
    drag.x = event.clientX
    drag.y = event.clientY
    if (drag.active || Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 6) return
    drag.active = true
    source.current?.setAttribute("data-goal-drag-active", "")
    setPreview(drag.title)
    frame.current = requestAnimationFrame(tick)
  }

  function finish(event: PointerEvent<HTMLDivElement>, drop: boolean) {
    const drag = gesture.current
    if (!drag || drag.pointer !== event.pointerId) return
    gesture.current = null
    cancelAnimationFrame(frame.current)
    if (drag.active && drop) {
      drag.x = event.clientX
      drag.y = event.clientY
      updateTarget(drag, false)
    }
    highlighted.current?.removeAttribute("data-goal-insert")
    highlighted.current = null
    source.current?.removeAttribute("data-goal-drag-active")
    source.current = null
    setPreview("")
    if (drop && drag.active && drag.target) onMove(drag.id, drag.target)
  }

  function moveWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
    const target = event.target as HTMLElement
    if (!target.matches("button[data-goal-sort-handle]")) return
    const rows = getRows(event.currentTarget)
    const row = target.closest<HTMLElement>("[data-goal-sort-row]")
    const from = row ? rows.indexOf(row) : -1
    if (from < 0) return
    event.preventDefault()
    const to = rows[from + (event.key === "ArrowUp" ? -1 : 1)]?.dataset.goalSortRow
    if (row?.dataset.goalSortRow && to) onMove(row.dataset.goalSortRow, to)
  }

  return (
    <div
      ref={listRef}
      className={className}
      data-goal-sort-list
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={event => finish(event, true)}
      onPointerCancel={event => finish(event, false)}
      onLostPointerCapture={event => finish(event, false)}
      onKeyDown={moveWithKeyboard}
    >
      {children}
      {preview &&
        createPortal(
          <div
            ref={previewRef}
            data-goal-drag-preview
            aria-hidden="true"
            className="pointer-events-none fixed left-0 top-0 z-[60] max-w-[min(60vw,240px)] select-none truncate rounded-md border border-primary bg-card px-3 py-2 text-sm text-foreground shadow-raised"
          >
            {preview}
          </div>,
          document.body,
        )}
    </div>
  )
}

export const goalSortRow =
  "relative data-[goal-drag-active]:opacity-45 data-[goal-insert=before]:before:absolute data-[goal-insert=before]:before:inset-x-1 data-[goal-insert=before]:before:top-0 data-[goal-insert=before]:before:z-10 data-[goal-insert=before]:before:h-0.5 data-[goal-insert=before]:before:bg-primary data-[goal-insert=after]:after:absolute data-[goal-insert=after]:after:inset-x-1 data-[goal-insert=after]:after:bottom-0 data-[goal-insert=after]:after:z-10 data-[goal-insert=after]:after:h-0.5 data-[goal-insert=after]:after:bg-primary"

export function GoalSortHandle({ label, disabled }: { label: string; disabled: boolean }) {
  return (
    <button
      type="button"
      data-goal-sort-handle
      aria-label={label}
      aria-keyshortcuts="ArrowUp ArrowDown"
      disabled={disabled}
      className="grid min-h-11 w-8 shrink-0 touch-none select-none place-items-center text-tertiary [-webkit-touch-callout:none] cursor-grab active:cursor-grabbing disabled:opacity-40"
    >
      <GripVertical size={17} aria-hidden="true" />
    </button>
  )
}
