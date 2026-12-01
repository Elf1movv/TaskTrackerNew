import { useEffect, useLayoutEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useDragLayer } from "react-dnd"
import { GripVertical } from "lucide-react"
import type { CalendarEntry } from "@/entities/calendar-plan"
import { POINTER_DRAG_FEEDBACK, type PointerDragFeedback } from "../lib/pointerDragFeedback"

export function CalendarDragFeedback({ plans }: { plans: CalendarEntry[] }) {
  const [pointer, setPointer] = useState<PointerDragFeedback | null>(null)
  const listDrag = useDragLayer<PointerDragFeedback | null>(monitor => {
    if (!monitor.isDragging() || monitor.getItemType() !== "calendar-plan-move") return null
    const item = monitor.getItem<{ id: string }>()
    const position = monitor.getClientOffset()
    return item && position ? { id: item.id, ...position } : null
  })

  useEffect(() => {
    const onDrag = (event: Event) => setPointer((event as CustomEvent<PointerDragFeedback | null>).detail)
    window.addEventListener(POINTER_DRAG_FEEDBACK, onDrag)
    return () => window.removeEventListener(POINTER_DRAG_FEEDBACK, onDrag)
  }, [])

  const drag = pointer ?? listDrag
  const title = plans.find(plan => plan.id === drag?.id)?.title
  const x = drag?.x
  const y = drag?.y
  const isPointer = pointer !== null

  useLayoutEffect(() => {
    if (x === undefined || y === undefined) return
    // The preview ignores pointer events, so the real destination remains hittable.
    const target = document
      .elementFromPoint(x, y)
      ?.closest(
        isPointer
          ? "[data-plan-hold], [data-plan-day], [data-calendar-day]"
          : "[data-plan-hold], [data-plan-day]:not([data-calendar-return-target])",
      )
    target?.setAttribute("data-calendar-drop-active", "")
    return () => target?.removeAttribute("data-calendar-drop-active")
  }, [x, y, isPointer])

  if (!title || x === undefined || y === undefined) return null

  return createPortal(
    <div
      aria-hidden="true"
      data-calendar-drag-preview
      className="pointer-events-none fixed z-[70] flex max-w-[min(14rem,calc(100vw-16px))] -translate-x-1/2 -translate-y-full items-center gap-2 rounded-lg border border-primary bg-card px-2.5 py-2 text-sm font-semibold shadow-pop"
      style={{
        left: `clamp(min(7rem,50vw), ${x}px, max(50vw,calc(100vw - 7rem)))`,
        top: Math.max(50, y - 10),
      }}
    >
      <GripVertical size={16} className="shrink-0 text-primary" />
      <span className="truncate">{title}</span>
    </div>,
    document.body,
  )
}
