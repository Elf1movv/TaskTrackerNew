import { useState, type CSSProperties } from "react"
import { addDays, parseISO } from "date-fns"
import { Check, ChevronDown, FolderInput, Plus, Repeat, Pencil } from "lucide-react"
import { Link } from "react-router"
import { HabitIcon, toggleHabitWithFeedback, useHabits, type Habit } from "@/entities/habit"
import {
  getHabitGroupIcon,
  getHabitGroupTitle,
  useHabitGroups,
  type HabitGroup,
} from "@/entities/habit-group"
import { useHabitGroupDnd, useHabitRowDnd } from "@/features/habit/group-dnd"
import { HabitForm } from "@/features/habit-form"
import { HabitGroupForm } from "@/features/habit-group-form"
import { DeleteHabitButton } from "@/features/delete-habit"
import { DeleteHabitGroupButton } from "@/features/delete-habit-group"
import { formatDateKey } from "@/shared/lib/date"
import { useLanguage, formatDay } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/shared/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select"
import styles from "./TodayHabits.module.css"

type Action = { kind: "move" | "edit"; habit: Habit } | { kind: "create" | "group"; group?: HabitGroup }
type Day = { key: string; label: string; number: number; weekday: number }
type Props = { habits: Habit[]; today: string; spotlightHabitId?: string }
type Shared = { days: Day[]; offline: boolean; show: (action: Action) => void }
export function TodayHabits({ habits, today, spotlightHabitId }: Props) {
  const { t, language } = useLanguage(),
    ru = language === "ru"
  const { habitGroups } = useHabitGroups()
  const { moveHabitToGroup } = useHabits()
  const [action, show] = useState<Action | null>(null)
  const [destination, setDestination] = useState("")
  const offline = useIsOffline()
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(parseISO(today), i - 6)
    return {
      key: formatDateKey(d),
      label: d.toLocaleDateString(language, { weekday: "short" }),
      weekday: d.getDay(),
      number: d.getDate(),
    }
  })
  const close = () => show(null)
  const move = ru ? "Перенести привычку" : "Move habit"
  const title =
    action?.kind === "move"
      ? move
      : action?.kind === "edit"
        ? t("habits.editHabit")
        : action?.kind === "create"
          ? t("habits.addHabit")
          : action?.kind === "group" && action.group
            ? ru
              ? "Изменить блок"
              : "Edit group"
            : t("habits.group.addBlock")
  return (
    <section className={styles.panel} data-today-habits data-today-block="habits">
      <div className={styles.header}>
        <h2 className={styles.title}>
          <Repeat size={18} />
          {t("habits.sectionLabel")}
        </h2>
        <div className={styles.controls}>
          <small>
            {habits.filter(h => h.completedDates.includes(today)).length}/{habits.length}
          </small>
          <Button
            variant="outline"
            className={styles.minor}
            disabled={offline}
            onClick={() => show({ kind: "group" })}
          >
            <Plus size={15} />
            {ru ? "Блок" : "Group"}
          </Button>
        </div>
      </div>
      {habitGroups.map(group => (
        <Block
          key={group.id}
          group={group}
          habits={habits.filter(h => h.groupId === group.id)}
          days={days}
          offline={offline}
          spotlight={spotlightHabitId}
          show={a => {
            setDestination("")
            show(a)
          }}
        />
      ))}
      <Dialog
        open={!!action}
        onOpenChange={v => {
          if (!v) close()
        }}
      >
        {action && (
          <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
            </DialogHeader>
            {action.kind === "move" && (
              <>
                <div className="flex items-center gap-2 text-sm font-semibold [overflow-wrap:anywhere]">
                  <span style={{ color: action.habit.color }}>
                    <HabitIcon emoji={action.habit.icon} size={20} />
                  </span>
                  {action.habit.title}
                </div>
                {habitGroups.length > 1 ? (
                  <Select value={destination} onValueChange={setDestination}>
                    <SelectTrigger aria-label={ru ? "В какой блок" : "Destination group"}>
                      <SelectValue placeholder={ru ? "Выберите блок" : "Choose a group"} />
                    </SelectTrigger>
                    <SelectContent>
                      {habitGroups
                        .filter(g => g.id !== action.habit.groupId)
                        .map(g => (
                          <SelectItem value={g.id} key={g.id}>
                            <span className="flex items-center gap-2">
                              <HabitIcon emoji={getHabitGroupIcon(g)} size={16} />
                              {getHabitGroupTitle(g, t)}
                            </span>
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Button variant="outline" onClick={() => show({ kind: "group" })}>
                    <Plus size={15} />
                    {t("habits.group.addBlock")}
                  </Button>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => show({ kind: "edit", habit: action.habit })}
                  >
                    <Pencil size={14} />
                    {t("habits.editHabit")}
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <Link to={"/habits/" + action.habit.id}>{t("habits.details")}</Link>
                  </Button>
                  <DeleteHabitButton habitId={action.habit.id} />
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={close}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    disabled={
                      offline || !habitGroups.some(g => g.id === destination && g.id !== action.habit.groupId)
                    }
                    onClick={() => {
                      moveHabitToGroup(action.habit.id, destination)
                      close()
                    }}
                  >
                    <FolderInput size={16} />
                    {ru ? "Перенести" : "Move"}
                  </Button>
                </DialogFooter>
              </>
            )}
            {action.kind === "group" && (
              <>
                <HabitGroupForm group={action.group} onDone={close} />
                {action.group && !action.group.isGeneral && <DeleteHabitGroupButton group={action.group} />}
              </>
            )}
            {action.kind === "create" && <HabitForm lockedGroupId={action.group?.id} onDone={close} />}
            {action.kind === "edit" && <HabitForm habit={action.habit} onDone={close} />}
          </DialogContent>
        )}
      </Dialog>
    </section>
  )
}
function Block({
  group,
  habits,
  days,
  offline,
  show,
  spotlight,
}: Shared & { group: HabitGroup; habits: Habit[]; spotlight?: string }) {
  const { t, language } = useLanguage(),
    ru = language === "ru"
  const { ref, isOver, dropHabitOn } = useHabitGroupDnd(group)
  const [collapsed, fold] = useState(false)
  const open = !collapsed || habits.some(h => h.id === spotlight)
  const title = getHabitGroupTitle(group, t)
  return (
    <div
      className={styles.group}
      data-habit-block={group.id}
      style={{ borderColor: isOver ? "var(--primary)" : undefined }}
    >
      <div className={styles.header}>
        <div ref={ref} className="group flex min-w-0 flex-1 items-center gap-1">
          <button className={styles.groupTitle} aria-expanded={open} onClick={() => fold(open)}>
            <HabitIcon emoji={getHabitGroupIcon(group)} size={18} />
            {title}
            <small>
              {habits.filter(h => h.completedDates.includes(days[6].key)).length}/{habits.length}
            </small>
            <ChevronDown size={14} className={open ? "" : "-rotate-90"} />
          </button>
          <Button
            size="icon"
            variant="ghost"
            disabled={offline}
            aria-label={(ru ? "Изменить блок " : "Edit group ") + title}
            className="size-7 text-muted-foreground [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            onClick={() => show({ kind: "group", group })}
          >
            <Pencil size={13} />
          </Button>
        </div>
        <Button
          className={styles.minor}
          variant="outline"
          disabled={offline}
          onClick={() => {
            fold(false)
            show({ kind: "create", group })
          }}
        >
          <Plus size={15} />
          {ru ? "Привычка" : "Habit"}
        </Button>
      </div>
      {open &&
        (habits.length ? (
          <>
            <div className={styles.dates} aria-hidden>
              <span />
              {days.map(d => (
                <span key={d.key}>
                  {d.label} {d.number}
                </span>
              ))}
            </div>
            {habits.map(h => (
              <WeekRow key={h.id} habit={h} days={days} offline={offline} show={show} drop={dropHabitOn} />
            ))}
          </>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">{t("habits.group.noneToday")}</p>
        ))}
    </div>
  )
}
function WeekRow({
  habit,
  days,
  offline,
  show,
  drop,
}: Shared & { habit: Habit; drop: (from: string, to: string) => void }) {
  const { t, language } = useLanguage(),
    { toggleHabit } = useHabits()
  const { handleRef, rowRef, isDragging, isOver } = useHabitRowDnd(habit.id, offline ? undefined : drop)
  const move = language === "ru" ? "Перенести привычку" : "Move habit"
  function press(button: HTMLButtonElement, key: string) {
    toggleHabitWithFeedback(button, !habit.completedDates.includes(key), habit.color, true, () =>
      toggleHabit(habit.id, key),
    )
  }
  return (
    <div
      ref={rowRef}
      className={styles.row}
      data-onboarding-habit={habit.id}
      data-today-habit={habit.id}
      style={
        {
          "--habit": habit.color,
          opacity: isDragging ? 0.5 : 1,
          outline: isOver ? "1px solid var(--primary)" : undefined,
        } as CSSProperties
      }
    >
      <button
        ref={offline ? undefined : handleRef}
        className={styles.name}
        aria-pressed={habit.completedDates.includes(days[6].key)}
        onClick={e => press(e.currentTarget, days[6].key)}
      >
        <span data-habit-icon>
          <HabitIcon emoji={habit.icon} size={22} />
        </span>
        {habit.title}
      </button>
      {days.map((d, i) => {
        const done = habit.completedDates.includes(d.key),
          active = habit.activeDays.includes(d.weekday)
        const label = t("habits.markDay", { title: habit.title, date: formatDay(d.key, language) })
        return (
          <button
            key={d.key}
            title={label}
            aria-label={label}
            aria-pressed={done}
            data-week-cell={d.key}
            data-habit-check={i === 6 || undefined}
            disabled={!active && !done}
            className={styles.cell}
            onClick={e => press(e.currentTarget, d.key)}
          >
            <small>{d.label}</small>
            <span className="grid h-4 place-items-center">
              {done ? <Check size={15} strokeWidth={2.6} /> : active ? "" : "–"}
            </span>
          </button>
        )
      })}
      <Button
        type="button"
        className={styles.move}
        size="icon"
        variant="outline"
        aria-label={move + " · " + habit.title}
        title={move}
        disabled={offline}
        onClick={() => show({ kind: "move", habit })}
      >
        <FolderInput />
      </Button>
    </div>
  )
}
