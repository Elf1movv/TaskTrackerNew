import { useCallback, useEffect, useState } from "react"
import { parseISO } from "date-fns"
import { ChevronDown, GripVertical, Plus } from "lucide-react"
import { usePlans, type CalendarEntry } from "@/entities/calendar-plan"
import { PlanForm } from "@/features/plan-form"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import { useDropTarget } from "@/shared/lib/dnd"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { useMoveDrag } from "../lib/useMoveDrag"
import { CalendarDragFeedback } from "./CalendarDragFeedback"

export function PlanShelf({
  days,
  anchorDate,
  onReschedule,
  compact = false,
}: {
  days: string[]
  anchorDate: string
  onReschedule: (id: string, day: Date, time: string | null) => void
  compact?: boolean
}) {
  const { plans, updatePlan } = usePlans()
  const { t, language } = useLanguage()
  const [editing, setEditing] = useState<CalendarEntry | "new" | null>(null)
  const [holdOpen, setHoldOpen] = useState(false)
  const hold = useCallback(
    (id: string) => updatePlan(id, { onHold: true, date: null, time: null, endTime: null }),
    [updatePlan],
  )
  const { ref, isOver } = useDropTarget<HTMLDivElement>({ type: "calendar-plan-move", onDrop: hold })
  useEffect(() => {
    const handle = (event: Event) => {
      const { id, day } = (event as CustomEvent<{ id: string; day?: string }>).detail
      if (day) onReschedule(id, parseISO(day), null)
      else hold(id)
    }
    window.addEventListener("calendar-plan-drop", handle)
    return () => window.removeEventListener("calendar-plan-drop", handle)
  }, [hold, onReschedule])
  const held = plans.filter(plan => plan.onHold)
  const untimed = plans.filter(plan => !plan.onHold && !plan.time && !!plan.date && days.includes(plan.date))
  return (
    <div className={compact ? "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2" : "space-y-3 mb-4"}>
      <div className="flex justify-end">
        <Button
          size="sm"
          className={compact ? "min-h-11" : undefined}
          onClick={() => setEditing("new")}
          title={t("plans.newHint")}
        >
          <Plus size={15} />
          {t("plans.new")}
        </Button>
      </div>
      <div
        ref={ref}
        data-plan-hold
        className={`rounded-xl border border-dashed data-[calendar-drop-active]:border-primary data-[calendar-drop-active]:bg-primary-soft data-[calendar-drop-active]:ring-2 data-[calendar-drop-active]:ring-primary ${compact ? "col-start-1 row-start-1 min-w-0" : "p-3 min-h-16"} ${isOver ? "border-primary bg-primary-soft" : "border-border-strong bg-card"}`}
      >
        {compact ? (
          <button
            type="button"
            className="flex min-h-11 w-full items-center justify-between gap-1 px-2 text-sm font-semibold"
            aria-expanded={holdOpen}
            onClick={() => setHoldOpen(open => !open)}
          >
            <span>
              {t("plans.hold")} · {held.length}
            </span>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={holdOpen ? "rotate-180 shrink-0" : "shrink-0"}
            />
          </button>
        ) : (
          <h2 className="font-semibold text-sm mb-2">
            {t("plans.hold")} {held.length ? `· ${held.length}` : ""}
          </h2>
        )}
        {(!compact || holdOpen) &&
          (held.length ? (
            <div
              className={`flex gap-2 flex-wrap ${compact ? "max-h-[26vh] overflow-y-auto px-2 pb-2" : ""}`}
            >
              {held.map(plan => (
                <ShelfItem
                  key={plan.id}
                  plan={plan}
                  compact={compact}
                  onReschedule={onReschedule}
                  onEdit={() => setEditing(plan)}
                />
              ))}
            </div>
          ) : (
            <p className={`text-xs text-muted-foreground ${compact ? "px-2 pb-2" : ""}`}>
              {t("plans.holdHint")}
            </p>
          ))}
      </div>
      {compact && holdOpen && held.length > 0 && (
        <div
          data-plan-day={anchorDate}
          data-calendar-return-target
          className="col-span-2 rounded-lg border border-dashed border-border-strong bg-card px-3 py-2 text-sm text-muted-foreground data-[calendar-drop-active]:border-primary data-[calendar-drop-active]:bg-primary-soft data-[calendar-drop-active]:text-foreground data-[calendar-drop-active]:ring-2 data-[calendar-drop-active]:ring-primary"
        >
          {t("plans.returnDrop", { date: formatDay(parseISO(anchorDate), language) })}
        </div>
      )}
      {!!untimed.length && (
        <div className="rounded-xl border border-card-border bg-card p-3">
          <h2 className="font-semibold text-sm mb-2">{t("plans.untimed")}</h2>
          <div className="flex gap-2 flex-wrap">
            {untimed.map(plan => (
              <ShelfItem
                key={plan.id}
                plan={plan}
                onReschedule={onReschedule}
                onEdit={() => setEditing(plan)}
              />
            ))}
          </div>
        </div>
      )}
      <Dialog open={!!editing} onOpenChange={open => !open && setEditing(null)}>
        <DialogContent
          className={
            compact
              ? "duration-150 data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 motion-reduce:animate-none"
              : undefined
          }
        >
          <DialogHeader>
            <DialogTitle>{t("plans.title")}</DialogTitle>
          </DialogHeader>
          {editing && (
            <PlanForm
              key={editing === "new" ? "new" : editing.id}
              embedded
              plan={editing === "new" ? undefined : editing}
              defaultDate={anchorDate}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      {compact && <CalendarDragFeedback plans={plans} />}
    </div>
  )
}
function ShelfItem({
  plan,
  onReschedule,
  onEdit,
  compact = false,
}: {
  plan: CalendarEntry
  onReschedule: (id: string, day: Date, time: string | null) => void
  onEdit: () => void
  compact?: boolean
}) {
  const { onPointerDown, wasDraggedRef, isDragging } = useMoveDrag({
    taskId: plan.id,
    durationMinutes: plan.durationMinutes,
    onReschedulePlan: onReschedule,
    onPreviewChange: () => {},
  })
  return (
    <button
      onPointerDown={compact ? undefined : onPointerDown}
      onContextMenu={compact ? event => event.preventDefault() : undefined}
      onClick={() => {
        if (!wasDraggedRef.current) onEdit()
        wasDraggedRef.current = false
      }}
      className={`max-w-full rounded-lg border border-border select-none [-webkit-touch-callout:none] px-3 py-2 text-xs text-left bg-muted ${compact ? "" : "cursor-grab touch-none"} ${plan.completed ? "opacity-60" : ""}`}
      style={{ opacity: isDragging ? 0.4 : undefined }}
    >
      <span className="inline-flex max-w-full items-center gap-1">
        {compact && (
          <span
            data-held-plan-drag-handle={plan.id}
            className="-ml-2 flex size-7 shrink-0 cursor-grab touch-none items-center justify-center text-tertiary active:cursor-grabbing"
            onPointerDown={onPointerDown}
          >
            <GripVertical size={16} aria-hidden="true" />
          </span>
        )}
        <span className="min-w-0 [overflow-wrap:anywhere]">{plan.title}</span>
      </span>
      {plan.date && <span className="ml-2 text-muted-foreground">{plan.date}</span>}
    </button>
  )
}
