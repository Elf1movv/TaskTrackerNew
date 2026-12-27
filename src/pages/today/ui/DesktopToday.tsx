import { MatrixSummary } from "@/widgets/matrix-summary"
import { useMemo, useState, type ReactNode } from "react"
import { useSleep } from "@/entities/sleep"
import { useMood } from "@/entities/mood"
import { TodayMood } from "./components/TodayMood"
import { useLocalDay } from "@/shared/lib/date"
import { TodaySleep } from "./components/TodaySleep"
import { GripVertical, Plus, SlidersHorizontal, Target } from "lucide-react"
import { GoalForm } from "@/features/goal-form"
import { useDragItem, useDropTarget } from "@/shared/lib/dnd"
import { useIsOffline } from "@/shared/lib/pwa"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { cn } from "@/shared/ui/utils"
import { GoalProgressSummary } from "@/widgets/goal-progress-summary"
import { HabitTrackerGrid } from "@/widgets/habit-tracker-grid"
import { NotesCard } from "@/widgets/notes-card"
import { ReminderSummary } from "@/widgets/reminder-summary"
import { useTodayContext } from "../connectors"
import {
  desktopTodayBlocks,
  readDesktopTodayLayout,
  saveDesktopTodayLayout,
  type DesktopTodayBlock,
  type DesktopTodayLayout,
} from "../lib/desktopTodayLayout"
import { formatHeroDate } from "../lib/formatHeroDate"
import { useNotebookCapacity } from "../lib/useNotebookCapacity"
import styles from "./DesktopToday.module.css"

export function DesktopToday({ userId, children }: { userId?: string; children?: ReactNode }) {
  const { t, language } = useLanguage()
  const { goals, goalsLoaded, habits, reminders, remindersLoaded } = useTodayContext()
  const offline = useIsOffline()
  const storageKey = "mytracker:desktop-today-layout:" + (userId ?? "local")
  const [layout, setLayout] = useState(() => readDesktopTodayLayout(storageKey))
  const [draftOrder, setDraftOrder] = useState<DesktopTodayBlock[] | null>(null)
  const [addingNote, setAddingNote] = useState(false)
  const [addingGoal, setAddingGoal] = useState(false)
  const day = useLocalDay()
  const sleep = useSleep(day)
  const mood = useMood(day)
  const order = useMemo(
    () =>
      (draftOrder ?? layout.order).filter(
        b => (b !== "sleep" || sleep.showToday) && (b !== "mood" || mood.showToday),
      ),
    [draftOrder, layout.order, sleep.showToday, mood.showToday],
  )
  const descriptionOpen = draftOrder !== null || layout.descriptionOpen
  const { boardRef, pageSize } = useNotebookCapacity(descriptionOpen, order)
  const isTracker = (block: DesktopTodayBlock) => block === "habits" || block === "sleep" || block === "mood" || block === "matrix"
  const summaryOrder = order.filter(block => !isTracker(block))
  const trackers = order.filter(isTracker)
  const top = descriptionOpen ? order.slice(0, 3) : summaryOrder
  const leading = !descriptionOpen && isTracker(order[0]) ? trackers.slice(0, 1) : []
  const lower = descriptionOpen ? order.slice(3) : trackers.slice(leading.length)

  const titles = {
    matrix: t("nav.matrix"),
    mood: t("nav.mood"),
    sleep: t("nav.sleep"),
    notes: t("notes.title"),
    reminders: t("reminderSummary.title"),
    goals: t("goals.title"),
    habits: t("habits.sectionLabel"),
  }
  const slots = [
    t("today.desktop.slotLeft"),
    t("today.desktop.slotTopRight"),
    t("today.desktop.slotBottomRight"),
    ...order.slice(3).map((_, i) => t("today.desktop.slotBottom") + " · " + (i + 1)),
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

  function addNote() {
    if (!layout.descriptionOpen) save({ ...layout, descriptionOpen: true })
    setAddingNote(true)
  }

  const blocks = {
    matrix: <MatrixSummary desktop />,
    mood: <TodayMood mood={mood} desktop />,
    sleep: <TodaySleep sleep={sleep} desktop />,
    notes: (
      <NotesCard
        notebook={{
          pageSize,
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
    habits: <HabitTrackerGrid habits={habits} desktop />,
  }

  const card = (block: DesktopTodayBlock) => (
    <DesktopTodayCard
      key={block}
      block={block}
      title={titles[block]}
      slot={order.indexOf(block)}
      slots={slots}
      arranging={draftOrder !== null}
      onMove={move}
    >
      {blocks[block]}
    </DesktopTodayCard>
  )

  return (
    <div className={styles.workspace + " min-w-0 px-4 pt-3 pb-8 min-[1100px]:px-8"} data-desktop-today>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="mb-1 text-meta font-semibold text-muted-foreground">{t("nav.today")}</p>
          <h1 className="text-page-sm sm:text-page">{formatHeroDate(new Date(), language)}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={addingNote} onClick={addNote}>
            <Plus size={16} />
            {t("notes.add")}
          </Button>
          <Button
            variant="outline"
            data-today-arrange
            aria-expanded={draftOrder !== null}
            onClick={() => {
              setDraftOrder(draftOrder ? null : order)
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
                setDraftOrder(null)
              }}
            >
              {t("today.desktop.done")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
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
        ref={boardRef}
        data-today-board
        data-description-open={descriptionOpen}
        data-leading={order[0]}
        data-note-column={summaryOrder.indexOf("notes")}
      >
        {leading.length > 0 && <div className={styles.lower}>{leading.map(card)}</div>}
        {top.map(card)}
        {lower.length > 0 && <div className={styles.lower}>{lower.map(card)}</div>}
      </div>
    </div>
  )
}

const TODAY_BLOCK_DRAG = "desktop-today-block"

function DesktopTodayCard({
  block,
  title,
  slot,
  slots,
  arranging,
  onMove,
  children,
}: {
  block: DesktopTodayBlock
  title: string
  slot: number
  slots: string[]
  arranging: boolean
  onMove: (block: DesktopTodayBlock, slot: number) => void
  children: ReactNode
}) {
  const { t } = useLanguage()
  const { ref: dragRef } = useDragItem<HTMLButtonElement>({
    type: TODAY_BLOCK_DRAG,
    id: block,
    canDrag: arranging,
  })
  const {
    ref: dropRef,
    isOver,
    draggedItem,
  } = useDropTarget<HTMLDivElement>({
    type: TODAY_BLOCK_DRAG,
    onDrop: id => {
      const source = desktopTodayBlocks.find(key => key === id)
      if (arranging && source) onMove(source, slot)
    },
  })

  return (
    <div
      ref={arranging ? dropRef : undefined}
      data-block={block}
      data-slot={slot}
      className={cn(
        "min-w-0",
        isOver && draggedItem?.id !== block && "outline-2 outline-dashed outline-primary rounded-xl",
      )}
    >
      {arranging && (
        <div className="mb-1 flex flex-wrap items-center justify-between gap-1 rounded-lg bg-fill px-2 py-1">
          <Button
            ref={dragRef}
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 cursor-grab"
            data-today-drag-handle
            aria-label={t("today.desktop.moveBlock", { title })}
          >
            <GripVertical size={17} />
          </Button>
          <select
            className="min-w-0 max-w-full rounded-md border border-border bg-card px-2 py-1 text-sm text-foreground"
            aria-label={t("today.desktop.blockPosition", { title })}
            value={slot}
            onChange={event => onMove(block, Number(event.currentTarget.value))}
          >
            {slots.map((label, index) => (
              <option key={label} value={index}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}
      {children}
    </div>
  )
}
