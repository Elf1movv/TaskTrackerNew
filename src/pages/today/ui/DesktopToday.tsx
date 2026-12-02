import { useRef, useState, type ReactNode } from "react"
import { GripVertical, Plus, SlidersHorizontal, Target } from "lucide-react"
import { GoalForm } from "@/features/goal-form"
import { useIsOffline } from "@/shared/lib/pwa"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { GoalProgressSummary } from "@/widgets/goal-progress-summary"
import { HabitTrackerGrid } from "@/widgets/habit-tracker-grid"
import { NotesCard } from "@/widgets/notes-card"
import { ReminderSummary } from "@/widgets/reminder-summary"
import { useTodayContext } from "../connectors"
import {
  readDesktopTodayLayout,
  saveDesktopTodayLayout,
  type DesktopTodayBlock,
  type DesktopTodayLayout,
} from "../lib/desktopTodayLayout"
import { formatHeroDate } from "../lib/formatHeroDate"
import styles from "./DesktopToday.module.css"

export function DesktopToday({ userId, children }: { userId?: string; children?: ReactNode }) {
  const { t, language } = useLanguage()
  const { goals, goalsLoaded, habits, reminders, remindersLoaded } = useTodayContext()
  const offline = useIsOffline()
  const storageKey = "mytracker:desktop-today-layout:" + (userId ?? "local")
  const [layout, setLayout] = useState(() => readDesktopTodayLayout(storageKey))
  const [draftOrder, setDraftOrder] = useState<DesktopTodayBlock[] | null>(null)
  const [dropTarget, setDropTarget] = useState<DesktopTodayBlock | null>(null)
  const [addingNote, setAddingNote] = useState(false)
  const [addingGoal, setAddingGoal] = useState(false)
  const dragged = useRef<DesktopTodayBlock | null>(null)
  const order = draftOrder ?? layout.order
  const descriptionOpen = draftOrder !== null || layout.descriptionOpen
  const summaryOrder = order.filter(block => block !== "habits")
  const visibleOrder = descriptionOpen
    ? order
    : order[0] === "habits"
      ? (["habits", ...summaryOrder] as const)
      : ([...summaryOrder, "habits"] as const)

  const titles = {
    notes: t("notes.title"),
    reminders: t("reminderSummary.title"),
    goals: t("goals.title"),
    habits: t("habits.sectionLabel"),
  }
  const slots = [
    t("today.desktop.slotLeft"),
    t("today.desktop.slotTopRight"),
    t("today.desktop.slotBottomRight"),
    t("today.desktop.slotBottom"),
  ]

  function save(next: DesktopTodayLayout) {
    setLayout(next)
    saveDesktopTodayLayout(storageKey, next)
  }

  function move(block: DesktopTodayBlock, destination: number) {
    if (!draftOrder || destination < 0 || destination >= draftOrder.length) return
    const source = draftOrder.indexOf(block)
    if (source === destination) return
    const next = [...draftOrder]
    next[source] = draftOrder[destination]
    next[destination] = block
    setDraftOrder(next)
  }

  function clearDrag() {
    dragged.current = null
    setDropTarget(null)
  }

  function addNote() {
    if (offline) return
    if (!layout.descriptionOpen) save({ ...layout, descriptionOpen: true })
    setAddingNote(true)
  }

  const blocks = {
    notes: (
      <NotesCard
        notebook={{
          descriptionOpen,
          onToggleDescription: () => {
            if (!draftOrder) save({ ...layout, descriptionOpen: !layout.descriptionOpen })
          },
          adding: addingNote,
          onAdd: addNote,
          onCloseAdd: () => setAddingNote(false),
        }}
      />
    ),
    reminders: <ReminderSummary reminders={reminders} isLoaded={remindersLoaded} />,
    goals: (
      <section className="min-w-0 bg-card border border-card-border rounded-xl shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-0">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <Target size={18} className="text-primary" />
            {titles.goals}
          </h2>
          <Button
            size="sm"
            variant="outline"
            disabled={offline}
            aria-label={t("goals.addGoal")}
            aria-expanded={addingGoal}
            onClick={() => setAddingGoal(value => !value)}
          >
            <Plus size={14} />
            {t("today.desktop.add")}
          </Button>
        </div>
        {addingGoal && (
          <div className="px-3 pt-3">
            <GoalForm onDone={() => setAddingGoal(false)} />
          </div>
        )}
        {goalsLoaded ? (
          <GoalProgressSummary goals={goals} embedded />
        ) : (
          <p className="p-4 text-sm text-muted-foreground">{t("goals.loading")}</p>
        )}
      </section>
    ),
    habits: <HabitTrackerGrid habits={habits} />,
  }

  return (
    <div className={styles.workspace + " min-w-0 px-4 pt-3 pb-8 min-[1100px]:px-8"} data-desktop-today>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1 text-meta font-semibold text-muted-foreground">{t("nav.today")}</p>
          <h1 className="text-page-sm sm:text-page">{formatHeroDate(new Date(), language)}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={offline || addingNote} onClick={addNote}>
            <Plus size={16} />
            {t("notes.add")}
          </Button>
          <Button
            variant="outline"
            data-today-arrange
            aria-expanded={draftOrder !== null}
            onClick={() => {
              clearDrag()
              setDraftOrder(draftOrder ? null : layout.order)
            }}
          >
            <SlidersHorizontal size={16} />
            {t("today.desktop.arrange")}
          </Button>
        </div>
      </header>
      {children}
      {draftOrder && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-fill p-3 text-sm">
          <p>{t("today.desktop.arrangeHint")}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                save({ ...layout, order: draftOrder })
                clearDrag()
                setDraftOrder(null)
              }}
            >
              {t("today.desktop.done")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                clearDrag()
                setDraftOrder(null)
              }}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      )}
      <div
        className={styles.board}
        data-today-board
        data-description-open={descriptionOpen}
        data-leading={order[0]}
        data-note-column={summaryOrder.indexOf("notes")}
      >
        {visibleOrder.map(block => {
          const slot = order.indexOf(block)
          const draggingOver = dropTarget === block
          return (
            <div
              key={block}
              data-block={block}
              data-slot={slot}
              className={
                "min-w-0 " + (draggingOver ? "outline-2 outline-dashed outline-primary rounded-xl" : "")
              }
              onDragOver={
                draftOrder
                  ? event => {
                      if (!dragged.current || dragged.current === block) return
                      event.preventDefault()
                      event.dataTransfer.dropEffect = "move"
                      if (!draggingOver) setDropTarget(block)
                    }
                  : undefined
              }
              onDragLeave={
                draftOrder
                  ? event => {
                      if (
                        event.relatedTarget instanceof Node &&
                        event.currentTarget.contains(event.relatedTarget)
                      )
                        return
                      if (draggingOver) setDropTarget(null)
                    }
                  : undefined
              }
              onDrop={
                draftOrder
                  ? event => {
                      if (!dragged.current) return
                      event.preventDefault()
                      move(dragged.current, slot)
                      clearDrag()
                    }
                  : undefined
              }
            >
              {draftOrder && (
                <div className="mb-1 flex flex-wrap items-center justify-between gap-1 rounded-lg bg-fill px-2 py-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 cursor-grab"
                    draggable
                    aria-label={t("today.desktop.moveBlock", { title: titles[block] })}
                    onDragStart={event => {
                      dragged.current = block
                      event.dataTransfer.effectAllowed = "move"
                      event.dataTransfer.setData("text/plain", block)
                    }}
                    onDragEnd={clearDrag}
                  >
                    <GripVertical size={17} />
                  </Button>
                  <select
                    className="min-w-0 max-w-full rounded-md border border-border bg-card px-2 py-1 text-sm text-foreground"
                    aria-label={t("today.desktop.blockPosition", { title: titles[block] })}
                    value={slot}
                    onChange={event => move(block, Number(event.currentTarget.value))}
                  >
                    {slots.map((label, index) => (
                      <option key={label} value={index}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {blocks[block]}
            </div>
          )
        })}
      </div>
    </div>
  )
}
