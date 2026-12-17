import { useCallback, useEffect, useState, type ReactNode } from "react"
import { parseISO } from "date-fns"
import { ChevronDown, GripVertical, Inbox, Plus } from "lucide-react"
import { usePlans, type CalendarEntry } from "@/entities/calendar-plan"
import { CalendarEntryDialog, PlanForm } from "@/features/plan-form"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import { useDropTarget } from "@/shared/lib/dnd"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { useMoveDrag } from "../lib/useMoveDrag"
import { CalendarDragFeedback } from "./CalendarDragFeedback"

export function PlanShelf({
  anchorDate,
  onReschedule,
  compact = false,
  renderHeader,
  readOnly = false,
  showHold = true,
}: {
  anchorDate: string
  onReschedule: (id: string, day: Date, time: string | null) => void
  compact?: boolean
  renderHeader?: (newPlan: ReactNode) => ReactNode
  readOnly?: boolean
  showHold?: boolean
}) {
  const { plans, updatePlan } = usePlans()
  const { t, language } = useLanguage()
  const [editing, setEditing] = useState<CalendarEntry | "new" | null>(null)
  const [holdOpen, setHoldOpen] = useState(false)
  const hold = useCallback(
    (id: string) => {
      if (readOnly) return
      updatePlan(id, { onHold: true, date: null, time: null, endTime: null })
    },
    [readOnly, updatePlan],
  )
  const { ref, isOver } = useDropTarget<HTMLDivElement>({ type: "calendar-plan-move", onDrop: hold })
  useEffect(() => {
    const handle = (event: Event) => {
      const { id, day } = (event as CustomEvent<{ id: string; day?: string }>).detail
      if (readOnly) return
      if (day) onReschedule(id, parseISO(day), null)
      else hold(id)
    }
    window.addEventListener("calendar-plan-drop", handle)
    return () => window.removeEventListener("calendar-plan-drop", handle)
  }, [hold, onReschedule, readOnly])
  const held = plans.filter(plan => plan.onHold)
  const newPlan = !readOnly && (
    <Button
      size="sm"
      className={compact ? "min-h-11" : undefined}
      onClick={() => setEditing("new")}
      title={t("plans.newHint")}
    >
      <Plus size={15} />
      {t("plans.new")}
    </Button>
  )
  return (
    <div className={compact ? "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2" : "space-y-3 mb-3"}>
      {renderHeader ? renderHeader(newPlan) : <div className="flex justify-end">{newPlan}</div>}
      {showHold && (
        <div
          ref={ref}
          data-plan-hold
          className={`rounded-xl border border-dashed data-[calendar-drop-active]:border-primary data-[calendar-drop-active]:bg-primary-soft data-[calendar-drop-active]:ring-2 data-[calendar-drop-active]:ring-primary ${compact ? "col-start-1 row-start-1 min-w-0" : "px-2 py-1"} ${isOver ? "border-primary bg-primary-soft" : compact ? "border-border-strong bg-card" : "border-border"}`}
        >
          <button
            type="button"
            className={`flex w-full items-center rounded-md px-2 text-sm font-semibold ${compact ? "min-h-11 justify-between gap-1" : "min-h-8 gap-2 hover:bg-fill"}`}
            aria-expanded={holdOpen}
            onClick={() => setHoldOpen(open => !open)}
          >
            {!compact && <Inbox size={16} aria-hidden="true" />}
            <span>
              {t("plans.hold")} · {held.length}
            </span>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={holdOpen ? "rotate-180 shrink-0" : "shrink-0"}
            />
          </button>
          {holdOpen &&
            (held.length ? (
              <div className="flex max-h-[26vh] flex-wrap gap-2 overflow-y-auto px-2 pb-2">
                {held.map(plan => (
                  <ShelfItem
                    key={plan.id}
                    plan={plan}
                    compact={compact}
                    readOnly={readOnly}
                    onReschedule={onReschedule}
                    onEdit={() => setEditing(plan)}
                  />
                ))}
              </div>
            ) : (
              <p className="px-2 pb-2 text-xs text-muted-foreground">{t("plans.holdHint")}</p>
            ))}
        </div>
      )}
      {compact && holdOpen && held.length > 0 && (
        <div
          data-plan-day={anchorDate}
          data-calendar-return-target
          className="col-span-2 rounded-lg border border-dashed border-border-strong bg-card px-3 py-2 text-sm text-muted-foreground data-[calendar-drop-active]:border-primary data-[calendar-drop-active]:bg-primary-soft data-[calendar-drop-active]:text-foreground data-[calendar-drop-active]:ring-2 data-[calendar-drop-active]:ring-primary"
        >
          {t("plans.returnDrop", { date: formatDay(parseISO(anchorDate), language) })}
        </div>
      )}
      {editing && (!compact || editing === "new") && (
        <CalendarEntryDialog
          date={anchorDate}
          entry={editing === "new" ? undefined : { kind: "plan", record: editing }}
          onClose={() => setEditing(null)}
        />
      )}
      <Dialog open={compact && !!editing && editing !== "new"} onOpenChange={open => !open && setEditing(null)}>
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
          {editing && editing !== "new" && (
            <PlanForm
              key={editing.id}
              embedded
              confirmedSave={!compact}
              plan={editing}
              defaultDate={anchorDate}
              onDone={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
      <CalendarDragFeedback plans={plans} />
    </div>
  )
}
export function ShelfItem({
  plan,
  onReschedule,
  onEdit,
  compact = false,
  inStrip = false,
  readOnly = false,
}: {
  plan: CalendarEntry
  onReschedule: (id: string, day: Date, time: string | null) => void
  onEdit: () => void
  compact?: boolean
  inStrip?: boolean
  readOnly?: boolean
}) {
  const { onPointerDown, wasDraggedRef, isDragging } = useMoveDrag({
    taskId: plan.id,
    durationMinutes: plan.durationMinutes,
    onReschedulePlan: onReschedule,
    onPreviewChange: () => {},
  })
  return (
    <button
      type="button"
      title={inStrip ? plan.title : undefined}
      onPointerDown={compact || readOnly ? undefined : onPointerDown}
      onContextMenu={compact ? event => event.preventDefault() : undefined}
      onClick={() => {
        if (!wasDraggedRef.current) onEdit()
        wasDraggedRef.current = false
      }}
      className={`max-w-full select-none bg-muted text-left [-webkit-touch-callout:none] ${inStrip ? "w-full truncate rounded-md border-l-2 border-primary/65 px-1.5 py-0.5 text-caption font-semibold leading-tight" : "rounded-lg border border-border px-3 py-2 text-xs"} ${compact || readOnly ? "" : "cursor-grab touch-none"} ${plan.completed ? "opacity-60" : ""}`}
      style={{ opacity: isDragging ? 0.4 : undefined }}
    >
      {inStrip ? (
        plan.title
      ) : (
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
      )}
    </button>
  )
}
