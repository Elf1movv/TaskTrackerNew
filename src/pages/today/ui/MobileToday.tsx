import { HabitGroupForm } from "@/features/habit-group-form"
import { useDayMode } from "../lib/useDayMode"
import { DayModes, DayTasks, Schedule } from "./components/DayModes"
import { MatrixSummary } from "@/widgets/matrix-summary"
import { useId, useState, type ReactNode } from "react"
import {
  Bell,
  ChevronDown,
  LayoutGrid,
  Moon,
  Plus,
  Repeat,
  Smile,
  StickyNote,
  Target,
  type LucideIcon,
} from "lucide-react"
import { useMood } from "@/entities/mood"
import { TodayMood } from "./components/TodayMood"
import { useSleep } from "@/entities/sleep"
import { TodaySleep } from "./components/TodaySleep"
import { HabitForm } from "@/features/habit-form"
import { AddIconButton } from "@/shared/ui/add-icon-button"
import { NoteForm } from "@/features/note-form"
import { GoalForm } from "@/features/goal-form"
import { ReminderForm } from "@/features/reminder-form"
import { useHabits, hasCompletion, selectHabitsOnDay } from "@/entities/habit"
import { summarizeReminders } from "@/entities/reminder"
import { GoalProgressSummary } from "@/widgets/goal-progress-summary"
import { HabitTrackerGrid } from "@/widgets/habit-tracker-grid"
import { ReminderSummary } from "@/widgets/reminder-summary"
import { NotesCard, NoteSavedStatus, useNoteConfirmation } from "@/widgets/notes-card"
import { useLocalDay } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/shared/ui/sheet"
import { useTodayContext } from "../connectors"
import {
  readMobileTodayLayout,
  saveMobileTodayLayout,
  type MobileTodayLayout,
  todayBlocks,
  type TodayBlock,
  type TodayFocusMode,
} from "../lib/mobileTodayLayout"
import { MobileTodayHabits } from "./components/MobileTodayHabits"
import { formatHeroDate } from "../lib/formatHeroDate"

const addLabels = {
  note: "notes.add",
  habit: "habits.addHabit",
  group: "habits.group.addBlock",
  goal: "goals.addGoal",
  reminder: "reminders.addReminder",
} as const
type AddKind = keyof typeof addLabels
type Panel = { kind: AddKind | "manage"; groupId?: string } | { kind: "editHabit"; id: string }

function MobileTodayBlock({
  block,
  title,
  badge,
  savedNoteId,
  onAdd,
  icon: Icon,
  open,
  onToggle,
  children,
}: {
  block: TodayBlock
  title: string
  badge?: string
  savedNoteId?: string | null
  onAdd?: () => void
  icon: LucideIcon
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const { t } = useLanguage()
  const panelId = useId()
  return (
    <section
      data-today-block={block}
      className={" min-w-0 rounded-xl border border-card-border bg-card shadow-card"}
    >
      <div className="flex min-h-12 items-center gap-1 pl-3 pr-1">
        <Icon size={16} className="shrink-0 text-primary" aria-hidden="true" />
        <h2 className="min-w-0 flex-1 py-1 text-sm font-bold [overflow-wrap:anywhere]">{title}</h2>
        {block === "notes" && <NoteSavedStatus noteId={savedNoteId ?? null} />}
        {onAdd && (
          <AddIconButton
            label={t(block === "notes" ? "notes.add" : "reminders.addReminder")}
            onClick={onAdd}
          />
        )}
        {badge && <span className="text-meta text-muted-foreground">{badge}</span>}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0"
          data-today-collapse
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t(open ? "today.closeBlock" : "today.openBlock", { title })}
          onClick={onToggle}
        >
          <ChevronDown size={16} className={open ? "rotate-180" : undefined} />
        </Button>
      </div>
      <div id={panelId} hidden={!open} className="min-w-0 border-t border-border">
        {children}
      </div>
    </section>
  )
}

export function MobileToday({
  userId,
  spotlightHabitId,
  children,
}: {
  userId?: string
  spotlightHabitId?: string
  children?: ReactNode
}) {
  const { language, t } = useLanguage()
  const storageKey = "mytracker:today-layout:" + (userId ?? "local")
  const [layout, setLayout] = useState(() => readMobileTodayLayout(storageKey))
  const { goals, reminders, remindersLoaded } = useTodayContext()
  const { habits: allHabits } = useHabits()
  const today = useLocalDay()
  const sleep = useSleep(today)
  const mood = useMood(today)
  const [view, setView] = useDayMode()
  const visible = todayBlocks.filter(
    block => (block !== "sleep" || sleep.showToday) && (block !== "mood" || mood.showToday),
  )
  const reference = new Date(today + "T12:00:00")
  const habits = selectHabitsOnDay(allHabits, reference)
  const offline = useIsOffline()
  const [panel, setPanel] = useState<Panel | null>(null)
  const [savingGoal, setSavingGoal] = useState(false)
  const [savingNote, setSavingNote] = useState(false)
  const [savedNoteId, confirmNote] = useNoteConfirmation()
  const reminderCount = summarizeReminders(reminders).total
  const [defaultMode, setDefaultMode] = useState<TodayFocusMode>()
  if (!defaultMode && remindersLoaded && reminderCount > 0) setDefaultMode("reminders")
  const mode = layout.focusMode ?? defaultMode ?? "goals"
  const firstOpen = visible.find(
    block => block !== "sleep" && block !== "mood" && block !== "matrix" && isOpen(block),
  )
  const addKind =
    firstOpen === "notes"
      ? "note"
      : firstOpen === "habits"
        ? "habit"
        : firstOpen === "focus"
          ? mode === "goals"
            ? "goal"
            : "reminder"
          : undefined
  const editingHabit =
    panel?.kind === "editHabit" ? allHabits.find(habit => habit.id === panel.id) : undefined
  const preferencesEditor = panel?.kind === "manage"
  const panelTitle =
    panel?.kind === "manage"
      ? t("today.manageHabits")
      : panel?.kind === "editHabit"
        ? t("habits.detail.edit")
        : panel
          ? t(addLabels[panel.kind])
          : ""

  function isOpen(block: TodayBlock) {
    return !layout.collapsed.includes(block) || (block === "habits" && !!spotlightHabitId)
  }

  function changeLayout(next: MobileTodayLayout) {
    setLayout(next)
    saveMobileTodayLayout(storageKey, next)
  }

  function toggleBlock(block: TodayBlock) {
    const collapsed = layout.collapsed.includes(block)
      ? layout.collapsed.filter(value => value !== block)
      : [...layout.collapsed, block]
    changeLayout({ ...layout, collapsed })
  }

  function closePanel() {
    setPanel(null)
  }

  function renderFocus() {
    const modes: TodayFocusMode[] = ["goals", "reminders"]
    return (
      <>
        <div className="grid grid-cols-2 gap-1 px-2 pt-2">
          {modes.map(value => (
            <Button
              key={value}
              type="button"
              data-today-focus-mode={value}
              aria-pressed={mode === value}
              variant={mode === value ? "secondary" : "ghost"}
              className="min-h-11 min-w-0 gap-1 px-1 text-xs"
              onClick={() => changeLayout({ ...layout, focusMode: value })}
            >
              {value === "goals" ? <Target size={15} /> : <Bell size={15} />}
              {t(value === "goals" ? "nav.goals" : "reminderSummary.title")}
              {value === "reminders" && reminderCount > 0 && (
                <span className="tabular-nums">{reminderCount}</span>
              )}
            </Button>
          ))}
        </div>
        {mode === "goals" ? (
          <GoalProgressSummary goals={goals} embedded />
        ) : (
          <ReminderSummary reminders={reminders} isLoaded={remindersLoaded} embedded />
        )}
      </>
    )
  }

  const done = habits.filter(habit => hasCompletion(habit, today)).length
  const titles = {
    matrix: t("nav.matrix"),
    mood: t("nav.mood"),
    sleep: t("nav.sleep"),
    notes: t("notes.title"),
    focus:
      !isOpen("focus") && mode === "goals"
        ? `${t("nav.goals")} / ${t("reminderSummary.title")}`
        : t(mode === "goals" ? "goalProgress.title" : "reminderSummary.title"),
    habits: t("habits.sectionLabel"),
  }
  const icons = {
    notes: StickyNote,
    focus: mode === "goals" ? Target : Bell,
    habits: Repeat,
    sleep: Moon,
    matrix: LayoutGrid,
    mood: Smile,
  }
  return (
    <div data-mobile-today className="mx-auto max-w-lg space-y-3 px-3 py-3">
      <div className="grid gap-3">
        <h1 className="text-page-sm">{formatHeroDate(reference, language)}</h1>
        {addKind ? (
          <Button
            type="button"
            data-today-add={addKind}
            disabled={offline && addKind !== "note" && addKind !== "reminder"}
            className="min-h-11 w-full"
            onClick={() => setPanel({ kind: addKind })}
          >
            <Plus size={18} />
            {t(addLabels[addKind])}
          </Button>
        ) : visible.some(isOpen) ? null : (
          <p
            data-today-empty-action
            className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground"
          >
            {t("today.openToStart")}
          </p>
        )}
      </div>
      {children}
      <DayModes value={view} onChange={setView} />
      <div className="space-y-3">
        {view === "focus" && <DayTasks key={today} focus day={today} userId={userId} />}
        {view !== "overview" && <Schedule day={today} />}
        {view === "timeline" && <DayTasks key={today} focus={false} day={today} userId={userId} />}

        {visible.map(block => (
          <MobileTodayBlock
            key={block}
            block={block}
            title={titles[block]}
            savedNoteId={block === "notes" ? savedNoteId : undefined}
            icon={icons[block]}
            open={isOpen(block)}
            badge={
              block === "habits" && habits.length
                ? t("habits.doneToday", { done, total: habits.length })
                : undefined
            }
            onAdd={
              block === "notes" || (block === "focus" && mode === "reminders")
                ? () => {
                    if (!isOpen(block)) toggleBlock(block)
                    setPanel({ kind: block === "notes" ? "note" : "reminder" })
                  }
                : undefined
            }
            onToggle={() => toggleBlock(block)}
          >
            {block === "matrix" ? (
              isOpen(block) && <MatrixSummary />
            ) : block === "mood" ? (
              <TodayMood mood={mood} />
            ) : block === "sleep" ? (
              <TodaySleep sleep={sleep} />
            ) : block === "notes" ? (
              <NotesCard embedded createdNoteId={savedNoteId} />
            ) : block === "focus" ? (
              renderFocus()
            ) : (
              <MobileTodayHabits
                habits={habits}
                today={today}
                view={layout.habitView ?? "grid"}
                offline={offline}
                onEdit={id => setPanel({ kind: "editHabit", id })}
                onAdd={groupId => setPanel({ kind: "habit", groupId })}
                onAddGroup={() => setPanel({ kind: "group" })}
                onManage={() => setPanel({ kind: "manage" })}
              />
            )}
          </MobileTodayBlock>
        ))}
      </div>
      <Sheet
        open={panel !== null}
        onOpenChange={open => {
          if (!open && !savingGoal && !savingNote) closePanel()
        }}
      >
        {panel && (
          <SheetContent
            side="center"
            aria-describedby={undefined}
            className="mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] data-[state=open]:duration-200 data-[state=closed]:duration-150 motion-reduce:animate-none"
          >
            <SheetTitle className="pr-7 text-lg [overflow-wrap:anywhere]">{panelTitle}</SheetTitle>
            {panel.kind === "note" && (
              <NoteForm onDone={closePanel} onCreated={confirmNote} onSavingChange={setSavingNote} />
            )}
            {panel.kind === "goal" && <GoalForm mobile onDone={closePanel} onSavingChange={setSavingGoal} />}
            {panel.kind === "reminder" && <ReminderForm embedded onDone={closePanel} />}
            {panel.kind === "group" && <HabitGroupForm onDone={closePanel} />}
            {panel.kind === "habit" && <HabitForm lockedGroupId={panel.groupId} onDone={closePanel} />}
            {editingHabit && <HabitForm habit={editingHabit} onDone={closePanel} />}
            {preferencesEditor && (
              <HabitTrackerGrid
                habits={habits}
                todayView={{
                  mode: layout.habitView ?? "grid",
                  onChange: habitView => changeLayout({ ...layout, habitView }),
                }}
              />
            )}
          </SheetContent>
        )}
      </Sheet>
    </div>
  )
}
