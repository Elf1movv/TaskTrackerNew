import { useEffect, useMemo, useRef, useState } from "react"
import { format, isToday } from "date-fns"
import { GripVertical } from "lucide-react"
import { REMINDER_BORDER_COLORS, ReminderPriorityIcon, type Reminder } from "@/entities/reminder"
import { PLAN_COLOR, type CalendarEntry as Task } from "@/entities/calendar-plan"
import { PlanToggleCheckbox } from "@/features/toggle-plan"
import { formatDateKey } from "@/shared/lib/date"
import {
  DEFAULT_BLOCK_MINUTES,
  HOUR_HEIGHT_PX,
  minutesFromMidnight,
  timeToOffsetPx,
} from "@/shared/lib/timeOffset"
import { computeLanes, type LaneAssignment } from "../lib/computeLanes"
import { useCreateDrag } from "../lib/useCreateDrag"
import { useMoveDrag, type MoveDragPreview } from "../lib/useMoveDrag"
import { useResizeDrag } from "../lib/useResizeDrag"

const HOURS = Array.from({ length: 24 }, (_, h) => h)
const GRID_HEIGHT_PX = 24 * HOUR_HEIGHT_PX

// Side-by-side positioning for overlapping same-time blocks — see
// computeLanes.ts. `laneCount<=1` reproduces the exact 4px/4px gutter the
// single-item case always had (no visual change for the overwhelmingly
// common non-overlapping case); for laneCount>1 the track between those
// same two 4px outer gutters is split into laneCount equal cells with a
// small 4px gap between adjacent lanes.
const BLOCK_GUTTER_PX = 4
const LANE_GAP_PX = 2

function laneStyle(laneIndex: number, laneCount: number): { left: string; width: string } {
  if (laneCount <= 1) {
    return { left: `${BLOCK_GUTTER_PX}px`, width: `calc(100% - ${BLOCK_GUTTER_PX * 2}px)` }
  }
  const track = `(100% - ${BLOCK_GUTTER_PX * 2}px)`
  return {
    left: `calc(${BLOCK_GUTTER_PX}px + ${track} * ${laneIndex} / ${laneCount} + ${laneIndex * LANE_GAP_PX}px)`,
    width: `calc(${track} / ${laneCount} - ${LANE_GAP_PX}px)`,
  }
}

export interface HourGridColumn {
  day: Date
  // Only items that have a time — the caller (CalendarDayView/WeekView)
  // filters each day's tasks/reminders down to this; an untimed one isn't
  // shown anywhere in Day/Week at all (no all-day strip exists to hold it
  // — see CalendarDayView's comment), same split CalendarDayCell already
  // does for reminders/tasks in Month.
  tasks: Task[]
  reminders: Reminder[]
}

// 24 fixed-height hour rows with tasks/reminders positioned by absolute
// pixel offset from minutesFromMidnight (not a 96-row CSS grid — see
// shared/lib/timeOffset/index.ts) — generic over N day columns so Day (1) and Week (7)
// share this exact component. Only Tasks are draggable-by-time/resizable
// here: a Goal's deadline has day precision everywhere in this app (see
// isGoalDueOnDay), so it never appears in the hour grid at all; Reminders
// keep a single point in time, no resize handle.
//
// `onCreateDraft`/`onResizePlan` are optional — click/drag-to-create and
// resize are Day-view-only this round (see CalendarWeekView, which simply
// doesn't pass them): when absent, the column attaches no pointerdown
// listener at all and no resize handle is rendered, so Week keeps its
// existing whole-block-move-only behavior unchanged.
//
// `compact` — Week on a phone (owner, 2026-11-15): all 7 days fit the screen
// width instead of 120px+ columns scrolling sideways. Narrow hour labels
// ("09"), and blocks show only their title (the full plan opens on tap).
export function HourGrid({
  columns,
  compact = false,
  wide = false,
  readOnly = false,
  onEditPlan,
  onEditReminder,
  onReschedulePlan,
  onResizePlan,
  onCreateDraft,
}: {
  columns: HourGridColumn[]
  compact?: boolean
  wide?: boolean
  readOnly?: boolean
  onEditPlan: (taskId: string, anchorRect: DOMRect) => void
  onEditReminder: (reminderId: string, anchorRect: DOMRect) => void
  onReschedulePlan: (taskId: string, day: Date, time: string) => void
  onResizePlan?: (taskId: string, endTime: string) => void
  onCreateDraft?: (day: Date, startTime: string, endTime: string, anchorRect: DOMRect) => void
}) {
  const [now, setNow] = useState(new Date())
  const scrollRef = useRef<HTMLDivElement>(null)
  const hasScrolledToNow = useRef(false)
  // Lifted up here, not owned by one TimelineDayColumn — a move-drag's
  // live preview can land in a DIFFERENT day column than the one it
  // started in (dragging across days in Week view), so whichever column
  // it currently belongs to is decided by comparing `movePreview.day`
  // against each column's own day when rendering, not by which column's
  // own gesture produced it.
  const [movePreview, setMovePreview] = useState<MoveDragPreview | null>(null)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

  // Land on roughly the current time instead of midnight, once, on mount —
  // a fresh page always opening scrolled to 00:00 would hide the one part
  // of the day someone actually cares about.
  useEffect(() => {
    if (hasScrolledToNow.current || !scrollRef.current) return
    hasScrolledToNow.current = true
    const container = scrollRef.current
    container.scrollTop = Math.max(0, timeToOffsetPx(format(now, "HH:mm")) - container.clientHeight / 2)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const nowTop = timeToOffsetPx(format(now, "HH:mm"))

  return (
    <div
      ref={scrollRef}
      className={`flex max-h-[65vh] overflow-auto bg-card ${wide ? "[scrollbar-gutter:stable]" : "rounded-xl border border-card-border shadow-card"}`}
    >
      <div
        className={`shrink-0 border-r border-border ${compact ? "w-7" : "w-12"}`}
        style={{ height: GRID_HEIGHT_PX }}
      >
        {HOURS.map(hour => (
          <div key={hour} className="relative" style={{ height: HOUR_HEIGHT_PX }}>
            <span
              className={`tabular-nums absolute -top-[7px] text-caption font-bold text-tertiary bg-card px-0.5 ${
                compact ? "right-0.5" : "right-1.5"
              }`}
            >
              {String(hour).padStart(2, "0")}
              {compact ? "" : ":00"}
            </span>
          </div>
        ))}
      </div>

      <div className="flex-1 flex min-w-0">
        {columns.map(column => (
          <TimelineDayColumn
            key={column.day.toISOString()}
            column={column}
            compact={compact}
            wide={wide}
            readOnly={readOnly}
            nowTop={isToday(column.day) ? nowTop : null}
            movePreview={movePreview?.day === formatDateKey(column.day) ? movePreview : null}
            onMovePreviewChange={setMovePreview}
            onEditPlan={onEditPlan}
            onEditReminder={onEditReminder}
            onReschedulePlan={onReschedulePlan}
            onResizePlan={onResizePlan}
            onCreateDraft={onCreateDraft}
          />
        ))}
      </div>
    </div>
  )
}

function TimelineDayColumn({
  column,
  compact,
  wide,
  readOnly,
  nowTop,
  movePreview,
  onMovePreviewChange,
  onEditPlan,
  onEditReminder,
  onReschedulePlan,
  onResizePlan,
  onCreateDraft,
}: {
  column: HourGridColumn
  compact: boolean
  wide: boolean
  readOnly: boolean
  nowTop: number | null
  // Already filtered to this column by HourGrid (movePreview.day matched
  // against this column's own day) — null here just means "no move-drag
  // is currently over ME", not "no move-drag is happening at all".
  movePreview: MoveDragPreview | null
  onMovePreviewChange: (preview: MoveDragPreview | null) => void
  onEditPlan: (taskId: string, anchorRect: DOMRect) => void
  onEditReminder: (reminderId: string, anchorRect: DOMRect) => void
  onReschedulePlan: (taskId: string, day: Date, time: string) => void
  onResizePlan?: (taskId: string, endTime: string) => void
  onCreateDraft?: (day: Date, startTime: string, endTime: string, anchorRect: DOMRect) => void
}) {
  const columnEl = useRef<HTMLDivElement | null>(null)

  const { onPointerDown: onCreatePointerDown, preview } = useCreateDrag({
    columnRef: columnEl,
    onCreateDraft: (startTime, endTime, anchorRect) => {
      onCreateDraft?.(column.day, startTime, endTime, anchorRect)
    },
  })

  // Tasks and reminders share one combined lane computation (not one per
  // entity type) — the reported bug was specifically a task overlapping a
  // reminder, so they must compete for lanes together. Id-prefixed so a
  // task and a reminder can never collide even if their raw ids happened
  // to match (they're different collections/tables).
  const laneById = useMemo(() => {
    const items = [
      ...column.tasks.map(t => {
        const start = minutesFromMidnight(t.time!)
        return {
          id: `task:${t.id}`,
          startMinutes: start,
          endMinutes: t.endTime ? minutesFromMidnight(t.endTime) : start + DEFAULT_BLOCK_MINUTES,
        }
      }),
      ...column.reminders.map(r => {
        const start = minutesFromMidnight(r.time!)
        return { id: `reminder:${r.id}`, startMinutes: start, endMinutes: start + DEFAULT_BLOCK_MINUTES }
      }),
    ]
    return new Map(computeLanes(items).map(a => [a.id, a]))
  }, [column.tasks, column.reminders])

  return (
    <div
      ref={columnEl}
      // Read by useMoveDrag (via document.elementFromPoint + .closest) to
      // find which column the pointer is over mid-drag, without needing a
      // column ref threaded down from HourGrid — see that hook's comment.
      data-calendar-day={formatDateKey(column.day)}
      onPointerDown={onCreateDraft && !readOnly ? onCreatePointerDown : undefined}
      className={`relative flex-1 border-r ${compact || wide ? "min-w-0" : "min-w-[120px]"} border-border last:border-r-0 data-[calendar-drop-active]:bg-primary-soft data-[calendar-drop-active]:ring-2 data-[calendar-drop-active]:ring-inset data-[calendar-drop-active]:ring-primary ${
        movePreview ? "bg-primary/5" : ""
      } ${onCreateDraft && !readOnly ? "cursor-crosshair" : ""}`}
      style={{ height: GRID_HEIGHT_PX }}
    >
      {HOURS.slice(1).map(hour => (
        <div
          key={hour}
          className="absolute inset-x-0 border-t border-border/50"
          style={{ top: hour * HOUR_HEIGHT_PX }}
        />
      ))}

      {nowTop !== null && (
        <div className="absolute inset-x-0 z-20 pointer-events-none" style={{ top: nowTop }}>
          <div className="relative">
            <div className="absolute -left-[3px] -top-[3px] size-[7px] rounded-full bg-destructive" />
            <div className="h-px bg-destructive" />
          </div>
        </div>
      )}

      {preview && <TimePreviewBlock startTime={preview.startTime} endTime={preview.endTime} />}
      {movePreview && <TimePreviewBlock startTime={movePreview.startTime} endTime={movePreview.endTime} />}

      {column.tasks.map(task => (
        <TimedPlanBlock
          key={task.id}
          task={task}
          compact={compact}
          wide={wide}
          readOnly={readOnly}
          categoryColor={PLAN_COLOR}
          lane={laneById.get(`task:${task.id}`) ?? { id: "", laneIndex: 0, laneCount: 1 }}
          columnRef={columnEl}
          onEdit={rect => onEditPlan(task.id, rect)}
          onResizePlan={onResizePlan && !readOnly ? endTime => onResizePlan(task.id, endTime) : undefined}
          onReschedulePlan={onReschedulePlan}
          onMovePreviewChange={onMovePreviewChange}
        />
      ))}
      {column.reminders.map(reminder => (
        <TimedReminderBlock
          key={reminder.id}
          reminder={reminder}
          compact={compact}
          lane={laneById.get(`reminder:${reminder.id}`) ?? { id: "", laneIndex: 0, laneCount: 1 }}
          onEdit={rect => onEditReminder(reminder.id, rect)}
        />
      ))}
    </div>
  )
}

// Dashed "this is where it'll land" outline, shared by create-drag and
// whole-block move — same visual language for both since they answer the
// same question (where does this snap to right now).
function TimePreviewBlock({ startTime, endTime }: { startTime: string; endTime: string }) {
  return (
    <div
      className="absolute left-1 right-1 z-30 rounded-md border-2 border-dashed pointer-events-none"
      style={{
        top: timeToOffsetPx(startTime),
        height: Math.max(4, timeToOffsetPx(endTime) - timeToOffsetPx(startTime)),
        borderColor: "var(--primary)",
        backgroundColor: "var(--primary)",
        opacity: 0.1,
      }}
    />
  )
}

// Fallback height for a task with no endTime yet (pre-migration data, or
// one created before this feature existed) — unchanged from before this
// round. MIN_BLOCK_HEIGHT_PX floors a real but very short duration so it
// stays legible/clickable rather than collapsing to a sliver.
const FALLBACK_BLOCK_HEIGHT_PX = 22
const MIN_BLOCK_HEIGHT_PX = 18

function blockHeightPx(task: Task): number {
  if (!task.endTime || !task.time) return (task.durationMinutes * HOUR_HEIGHT_PX) / 60
  const raw = timeToOffsetPx(task.endTime) - timeToOffsetPx(task.time)
  return raw > 0 ? Math.max(MIN_BLOCK_HEIGHT_PX, raw) : FALLBACK_BLOCK_HEIGHT_PX
}

// Same duration a dragged task keeps, used to size the whole-block move's
// live preview (see TimelineDayColumn's movePreview) — mirrors
// blockHeightPx's own fallback for an endTime-less/malformed task.
function taskDurationMinutes(task: Task): number {
  if (!task.endTime || !task.time) return task.durationMinutes
  const raw = minutesFromMidnight(task.endTime) - minutesFromMidnight(task.time)
  return raw > 0 ? raw : DEFAULT_BLOCK_MINUTES
}

function TimedPlanBlock({
  task,
  compact,
  wide,
  readOnly,
  categoryColor,
  lane,
  columnRef,
  onEdit,
  onResizePlan,
  onReschedulePlan,
  onMovePreviewChange,
}: {
  task: Task
  compact: boolean
  wide: boolean
  readOnly: boolean
  categoryColor: string
  lane: LaneAssignment
  columnRef: React.RefObject<HTMLDivElement | null>
  onEdit: (anchorRect: DOMRect) => void
  onResizePlan?: (endTime: string) => void
  onReschedulePlan: (taskId: string, day: Date, time: string) => void
  onMovePreviewChange: (preview: MoveDragPreview | null) => void
}) {
  const {
    onPointerDown: onMovePointerDown,
    isDragging,
    wasDraggedRef,
  } = useMoveDrag({
    taskId: task.id,
    durationMinutes: taskDurationMinutes(task),
    onReschedulePlan,
    onPreviewChange: onMovePreviewChange,
  })
  const { onPointerDown: onResizePointerDown, draftEndTime } = useResizeDrag({
    startTime: task.time ?? "00:00",
    columnRef,
    onResizePlan: onResizePlan ?? (() => {}),
  })

  const height = draftEndTime
    ? Math.max(MIN_BLOCK_HEIGHT_PX, timeToOffsetPx(draftEndTime) - timeToOffsetPx(task.time!))
    : blockHeightPx(task)
  const stacked = wide && height >= 36
  const clockLabel =
    wide && (draftEndTime || task.endTime) ? `${task.time}–${draftEndTime ?? task.endTime}` : task.time

  return (
    // A resize-handle child needs its own pointer handlers, which is
    // invalid nested inside a native <button> (and risks event
    // bubbling/synthetic-click oddities) — role="button" + tabIndex give
    // the same keyboard/a11y affordances instead.
    <div
      role="button"
      tabIndex={0}
      // Stops the column's create-drag (an ancestor listener) from also
      // starting when the gesture begins on this existing block, then
      // hands off to the whole-block move gesture (useMoveDrag).
      onPointerDown={e => {
        e.stopPropagation()
        if (!readOnly) onMovePointerDown(e)
      }}
      // The browser fires `click` right after `pointerup` regardless of
      // whether the pointer moved — a plain tap needs this to open the
      // edit popover (useMoveDrag never calls onEdit itself), but a real
      // drag-then-release would ALSO fire one, which must NOT also open
      // the popover right after a successful move. wasDraggedRef is set
      // by useMoveDrag for exactly this check.
      onClick={e => {
        if (wasDraggedRef.current) return
        onEdit(e.currentTarget.getBoundingClientRect())
      }}
      onKeyDown={e => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onEdit(e.currentTarget.getBoundingClientRect())
        }
      }}
      style={{
        top: timeToOffsetPx(task.time!),
        height,
        ...laneStyle(lane.laneIndex, lane.laneCount),
        opacity: isDragging ? 0.4 : 1,
        backgroundColor: task.completed
          ? "var(--fill)"
          : `color-mix(in srgb, ${categoryColor} 22%, var(--card))`,
        zIndex: draftEndTime ? 40 : 10,
      }}
      // select-none + touch-callout:none — without these, a press-and-hold
      // to start a move-drag on mobile (see useMoveDrag.ts) is exactly the
      // same gesture Safari/Chrome use for native text selection, which
      // wins by default and highlights the block's text instead of (or
      // alongside) dragging it. touch-none (touch-action: none) is the
      // other half of that same fix, not a nice-to-have — without it the
      // browser still owns deciding what a touch-drag on this element
      // means (pan the page vs. select vs. hand it to JS) and, once
      // selection was ruled out by select-none alone, started treating the
      // gesture as a page scroll instead — our own pointermove/pointerup
      // listeners (usePointerVerticalDrag) never reliably saw the drag at
      // all, so the block stopped moving. touch-action explicitly tells
      // the browser this element has no native touch behavior of its own;
      // JS gets the whole gesture. Direct user feedback, 2026-09-28 (twice
      // — once for the selection, once for this).
      className={`absolute flex gap-1 rounded-md text-left text-caption shadow-sm ${readOnly ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"} ${
        compact ? "items-start px-0.5 py-0.5 leading-tight" : "items-center px-1.5"
      } overflow-hidden select-none touch-none [-webkit-touch-callout:none] ${wide ? "border-l-2 border-primary/60" : ""}`}
      title={`${clockLabel} · ${task.title}`}
    >
      {/* Compact: a ~45px column has room for the title only — no checkbox,
          no time; tapping opens the plan with everything. */}
      {!compact && (
        <>
          <span
            data-plan-drag-handle={task.id}
            className="flex h-full w-5 shrink-0 items-center justify-center text-tertiary md:hidden"
          >
            <GripVertical size={14} aria-hidden="true" />
          </span>
          {!readOnly && (
            <div onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
              <PlanToggleCheckbox taskId={task.id} completed={task.completed} size={14} />
            </div>
          )}
          {!wide && <span className="tabular-nums shrink-0 text-muted-foreground">{task.time}</span>}
        </>
      )}
      <span
        className={`min-w-0 font-semibold ${compact ? "[overflow-wrap:anywhere]" : "truncate"} ${stacked ? "leading-tight" : ""} ${
          task.completed ? "text-tertiary" : ""
        }`}
      >
        {stacked && <span className="block truncate tabular-nums text-muted-foreground">{clockLabel}</span>}
        <span className={`${stacked ? "block truncate" : ""} ${task.completed ? "line-through" : ""}`}>
          {task.title}
        </span>
      </span>
      {onResizePlan && (
        <div
          onPointerDown={onResizePointerDown}
          // stopPropagation on pointerdown only stops THAT event from
          // bubbling — it does not suppress the separate `click` event
          // the browser still dispatches after mouseup on this same
          // element, which would otherwise bubble up and fire the
          // block's own onClick (opening the edit popover right after a
          // resize). Needs its own, independent stopPropagation. (Also
          // stops the block's own onPointerDown above from starting a
          // move-drag when the gesture begins on this handle instead —
          // both move and resize are plain Pointer Events now, so this
          // one stopPropagation is enough on its own.)
          onClick={e => e.stopPropagation()}
          draggable={false}
          className={`absolute inset-x-0 bottom-0 h-2 cursor-ns-resize ${wide ? "after:absolute after:bottom-0.5 after:left-1/2 after:h-0.5 after:w-4 after:-translate-x-1/2 after:rounded-full after:bg-primary/45" : ""}`}
        />
      )}
    </div>
  )
}

function TimedReminderBlock({
  reminder,
  compact,
  lane,
  onEdit,
}: {
  reminder: Reminder
  compact: boolean
  lane: LaneAssignment
  onEdit: (anchorRect: DOMRect) => void
}) {
  return (
    <button
      onPointerDown={e => e.stopPropagation()}
      onClick={e => onEdit(e.currentTarget.getBoundingClientRect())}
      style={{
        top: timeToOffsetPx(reminder.time!),
        height: FALLBACK_BLOCK_HEIGHT_PX,
        ...laneStyle(lane.laneIndex, lane.laneCount),
        borderColor: REMINDER_BORDER_COLORS[reminder.priority],
      }}
      // Full border (not just a left stripe) + neutral fill — stays
      // distinguishable from a task's colored fill even when a category
      // color happens to be yellow/red-ish, per explicit user feedback.
      className={`absolute z-10 flex items-center gap-1 rounded-full border-2 bg-card text-left text-caption overflow-hidden ${
        compact ? "px-0.5" : "px-1.5"
      }`}
      title={`${reminder.time} · ${reminder.title}`}
    >
      <ReminderPriorityIcon
        priority={reminder.priority}
        size={9}
        colorOverride={REMINDER_BORDER_COLORS[reminder.priority]}
      />
      {!compact && (
        <span className="tabular-nums shrink-0 text-muted-foreground font-bold">{reminder.time}</span>
      )}
      <span className="truncate font-semibold">{reminder.title}</span>
    </button>
  )
}
