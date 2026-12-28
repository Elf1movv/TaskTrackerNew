import { useDayMode } from "../lib/useDayMode"
import { DayModes, DayTasks, Schedule } from "./components/DayModes"
import { MatrixSummary } from "@/widgets/matrix-summary"
import { useMemo, useState, type ReactNode } from "react"
import { useSleep } from "@/entities/sleep"
import { useMood } from "@/entities/mood"
import { TodayMood } from "./components/TodayMood"
import { useLocalDay } from "@/shared/lib/date"
import { TodaySleep } from "./components/TodaySleep"
import { Plus, Target } from "lucide-react"
import { GoalForm } from "@/features/goal-form"
import { useIsOffline } from "@/shared/lib/pwa"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { GoalProgressSummary } from "@/widgets/goal-progress-summary"
import { TodayHabits } from "./components/MobileTodayHabits"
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
  const [view, setView] = useDayMode()
  const [addingNote, setAddingNote] = useState(false)
  const [addingGoal, setAddingGoal] = useState(false)
  const day = useLocalDay()
  const sleep = useSleep(day)
  const mood = useMood(day)
  const order = useMemo(
    () =>
      desktopTodayBlocks.filter(b => (b !== "sleep" || sleep.showToday) && (b !== "mood" || mood.showToday)),
    [sleep.showToday, mood.showToday],
  )
  const descriptionOpen = layout.descriptionOpen
  const { boardRef, pageSize } = useNotebookCapacity(descriptionOpen, order)
  const titles = {
    matrix: t("nav.matrix"),
    mood: t("nav.mood"),
    sleep: t("nav.sleep"),
    notes: t("notes.title"),
    reminders: t("reminderSummary.title"),
    goals: t("goals.title"),
    habits: t("habits.sectionLabel"),
  }
  function save(next: DesktopTodayLayout) {
    setLayout(next)
    saveDesktopTodayLayout(storageKey, next)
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
            save({ ...layout, descriptionOpen: !layout.descriptionOpen })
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
            size="icon"
            className="size-8"
            variant="outline"
            disabled={offline}
            aria-label={t("goals.addGoal")}
            aria-expanded={addingGoal}
            onClick={() => setAddingGoal(value => !value)}
          >
            <Plus size={14} />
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
    habits: <TodayHabits habits={habits} today={day} />,
  }

  const card = (block: DesktopTodayBlock) => (
    <div className="min-w-0" key={block} data-block={block} data-slot={order.indexOf(block)}>
      {blocks[block]}
    </div>
  )
  return (
    <div
      className={styles.workspace + " min-w-0 mx-auto w-full max-w-[1550px] px-6 pt-6 pb-12"}
      data-desktop-today
    >
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="mb-1 text-meta font-semibold text-muted-foreground">{t("nav.today")}</p>
          <h1 className="text-[32px] leading-normal font-bold tracking-[-1px]">
            {formatHeroDate(new Date(), language)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={addingNote} onClick={addNote}>
            <Plus size={16} />
            {t("notes.add")}
          </Button>
        </div>
      </header>
      {children}
      <DayModes value={view} onChange={setView} />
      {view !== "overview" && (
        <div
          className={
            styles.modeGrid +
            " mb-4 grid min-w-0 items-start gap-4 @min-[700px]:grid-cols-[minmax(0,1fr)_min(36%,416px)]"
          }
        >
          {view === "focus" ? <DayTasks key={day} focus day={day} userId={userId} /> : <Schedule day={day} />}
          {view === "focus" ? (
            <div className="grid min-w-0 gap-4">
              {card("goals")}
              <Schedule day={day} />
            </div>
          ) : (
            <DayTasks key={day} day={day} userId={userId} focus={false} />
          )}
        </div>
      )}
      <div
        className={styles.board}
        ref={boardRef}
        data-today-board
        data-description-open="true"
        data-focus={view === "focus"}
      >
        {order.slice(0, view === "focus" ? 2 : 3).map(card)}
        <div className={styles.lower}>{order.slice(3).map(card)}</div>
      </div>
    </div>
  )
}
