import { useState, type CSSProperties } from "react"
import { addDays, parseISO } from "date-fns"
import { Check, ChevronDown, FolderInput, Plus, Repeat, Pencil } from "lucide-react"
import { Link } from "react-router"
import {
  getYearMap,
  getStreak,
  HabitIcon,
  toggleHabitWithFeedback,
  useHabits,
  type Habit,
} from "@/entities/habit"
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
import { DeleteHabitGroupButton } from "@/features/habit/group-actions"
import { formatDateKey } from "@/shared/lib/date"
import { useLanguage, formatDay } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/shared/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select"
import { getHabitHistorySummary } from "../lib/habitHistorySummary"
import { getPeriodDays, getYearMonths, type HabitHistoryPeriod } from "../lib/periodColumns"
import { MonthCell } from "./MonthCell"
import { MonthRows, YearRows, PeriodBars } from "./mobile/PeriodRows"
import { YearHeatmap } from "@/shared/ui/year-heatmap"
import styles from "./HabitPanel.module.css"

type Action = { kind: "move" | "edit"; habit: Habit } | { kind: "create" | "group"; group?: HabitGroup }
type Day = { key: string; label: string; number: number; weekday: number }
type HistoryView = {
  period: HabitHistoryPeriod
  anchor: Date
  filtered: boolean
  onPickMonth: (month: Date) => void
  mobile?: { collapsed: Record<string, boolean>; toggle: (id: string) => void }
}
type Props = { view?: HistoryView; habits: Habit[]; today: string; spotlightHabitId?: string }
type Shared = {
  view?: HistoryView
  today: string
  focus: string
  days: Day[]
  offline: boolean
  show: (action: Action) => void
}
export function HabitPanel({ view, habits, today, spotlightHabitId }: Props) {
  const { t, language } = useLanguage(),
    ru = language === "ru"
  const { habitGroups } = useHabitGroups()
  const { moveHabitToGroup } = useHabits()
  const [action, show] = useState<Action | null>(null)
  const [destination, setDestination] = useState("")
  const offline = useIsOffline()
  const now = parseISO(today)
  const focus = view?.period === "day" ? formatDateKey(view.anchor) : today
  const dates = !view
    ? Array.from({ length: 7 }, (_, i) => addDays(now, i - 6))
    : view.period === "day"
      ? [view.anchor]
      : view.period === "year"
        ? getYearMonths(view.anchor)
        : getPeriodDays(view.period, view.anchor)
  const days = dates.map(d => {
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
    <section
      className={styles.panel}
      data-period={view?.period}
      data-today-habits={!view || undefined}
      data-today-block={view ? undefined : "habits"}
    >
      <div className={styles.header}>
        <h2 className={styles.title}>
          <Repeat size={18} />
          {t("habits.sectionLabel")}
        </h2>
        <div className={styles.controls}>
          <small>{count(habits, today, view)}</small>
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
      {habitGroups
        .filter(g => !view?.filtered || habits.some(h => h.groupId === g.id))
        .map(group => (
          <Block
            key={group.id}
            group={group}
            habits={habits.filter(
              h =>
                h.groupId === group.id &&
                (view?.period !== "day" || h.activeDays.includes(view.anchor.getDay())),
            )}
            days={days}
            view={view}
            focus={focus}
            today={today}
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
function count(habits: Habit[], today: string, view?: HistoryView) {
  if (!view) return habits.filter(h => h.completedDates.includes(today)).length + " / " + habits.length
  const { completed, total } = getHabitHistorySummary(habits, view.period, view.anchor, parseISO(today))
  return completed + " / " + total
}
function Block({
  view,
  focus,
  today,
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
  const [localFold, setLocalFold] = useState(false)
  const collapsed = view?.mobile ? !!view.mobile.collapsed[group.id] : localFold
  function fold(next: boolean) {
    if (view?.mobile) {
      if (next !== collapsed) view.mobile.toggle(group.id)
    } else setLocalFold(next)
  }
  const calendar = view?.period === "year" || view?.period === "month"
  const summary =
    view?.mobile && !collapsed && (view.period === "week" || view.period === "year")
      ? getHabitHistorySummary(habits, view.period, view.anchor, parseISO(today))
      : null
  const row = (h: Habit, compact = false) => (
    <HabitRow
      key={h.id}
      habit={h}
      days={days}
      offline={offline}
      show={show}
      drop={dropHabitOn}
      view={view}
      focus={focus}
      today={today}
      compact={compact}
    />
  )
  const open = !collapsed || habits.some(h => h.id === spotlight)
  const title = getHabitGroupTitle(group, t)
  const year = view?.anchor.getFullYear() ?? parseISO(today).getFullYear()
  const map =
    view?.mobile && view.period === "year" && !open && habits.length
      ? getYearMap(habits, year, parseISO(today))
      : null
  return (
    <div
      className={styles.group}
      data-habit-block={group.id}
      data-habit-period={view?.period}
      style={{ borderColor: isOver ? "var(--primary)" : undefined }}
    >
      <div className={styles.header}>
        <div ref={ref} className="group flex min-w-0 flex-1 items-center gap-1">
          <button
            data-habit-heading
            className={styles.groupTitle}
            aria-expanded={open}
            onClick={() => fold(open)}
          >
            <HabitIcon emoji={getHabitGroupIcon(group)} size={18} />
            {title}
            <small data-habit-block-summary>{count(habits, today, view)}</small>
            <ChevronDown size={14} className={open ? "" : "-rotate-90"} />
          </button>
          <Button
            size="icon"
            variant="ghost"
            disabled={offline}
            aria-label={(ru ? "Изменить блок " : "Edit group ") + title}
            className="size-7 text-muted-foreground [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            data-edit-group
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
      {map && (
        <YearHeatmap
          grid={map.grid}
          values={map.values}
          color="var(--primary)"
          todayIndex={map.todayIndex}
          monthLabels={Array.from({ length: 12 }, (_, i) =>
            new Date(year, i, 1).toLocaleString(language, { month: "short" }),
          )}
          label={title + " · " + year}
        />
      )}
      {open &&
        (habits.length ? (
          calendar && view.mobile ? (
            view.period === "month" ? (
              <MonthRows
                habits={habits}
                today={parseISO(today)}
                anchor={view.anchor}
                renderName={h => row(h, true)}
              />
            ) : (
              <YearRows
                habits={habits}
                today={parseISO(today)}
                anchor={view.anchor}
                renderName={h => row(h, true)}
                onPickMonth={view.onPickMonth}
              />
            )
          ) : (
            <div
              role={calendar ? "region" : undefined}
              aria-label={calendar ? title : undefined}
              className={calendar ? styles.calendar : undefined}
              style={calendar ? ({ "--columns": days.length } as CSSProperties) : undefined}
            >
              <div className={styles.dates} data-habit-grid-dates aria-hidden>
                <span />
                {days.map(d => (
                  <span key={d.key} data-current={d.key === focus}>
                    {view?.period === "year"
                      ? parseISO(d.key).toLocaleString(language, { month: "short" })
                      : view?.period === "month"
                        ? d.number
                        : d.label + " " + d.number}
                  </span>
                ))}
              </div>
              {habits.map(h => row(h))}
            </div>
          )
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">{t("habits.group.noneToday")}</p>
        ))}
      {summary && habits.length > 0 && (
        <PeriodBars
          values={summary.chartData.map(p => p.value)}
          max={view?.period === "week" ? habits.length : Math.max(1, ...summary.chartData.map(p => p.value))}
          color="var(--primary)"
        />
      )}
    </div>
  )
}
function HabitRow({
  habit,
  days,
  offline,
  show,
  drop,
  view,
  focus,
  today,
  compact,
}: Shared & { compact: boolean; habit: Habit; drop: (from: string, to: string) => void }) {
  const { t, language } = useLanguage(),
    { toggleHabit } = useHabits()
  const { handleRef, rowRef, isDragging, isOver } = useHabitRowDnd(habit.id, offline ? undefined : drop)
  const move = language === "ru" ? "Перенести привычку" : "Move habit"
  const canToggle =
    !view || (inRange() && focus <= today && habit.activeDays.includes(parseISO(focus).getDay()))
  function inRange() {
    return view?.period === "year"
      ? focus.slice(0, 4) === String(view.anchor.getFullYear())
      : days.some(d => d.key === focus)
  }
  const color = view ? "var(--primary)" : habit.color
  function press(button: HTMLButtonElement, key: string) {
    toggleHabitWithFeedback(button, !habit.completedDates.includes(key), color, true, () =>
      toggleHabit(habit.id, key),
    )
  }
  return (
    <div
      ref={rowRef}
      className={compact ? styles.compact : styles.row}
      data-onboarding-habit={habit.id}
      data-habit-matrix-row={view ? true : undefined}
      data-today-habit={view ? undefined : habit.id}
      style={
        {
          "--habit": color,
          opacity: isDragging ? 0.5 : 1,
          outline: isOver ? "1px solid var(--primary)" : undefined,
        } as CSSProperties
      }
    >
      <button
        ref={offline ? undefined : handleRef}
        data-habit-toggle
        className={styles.name}
        aria-disabled={!canToggle}
        aria-pressed={habit.completedDates.includes(focus)}
        onClick={e => {
          if (canToggle) press(e.currentTarget, focus)
        }}
      >
        <span data-habit-icon>
          <HabitIcon emoji={habit.icon} size={22} />
        </span>
        {view ? (
          <span className={styles.label}>
            {habit.title}
            {!compact && (
              <small data-habit-streak>
                {t("habits.streakShort", { count: getStreak(habit.completedDates, habit.activeDays) })}
              </small>
            )}
          </span>
        ) : (
          habit.title
        )}
        {canToggle && (compact || view?.period === "year") && (
          <span className={styles.indicator} data-habit-check aria-hidden>
            {habit.completedDates.includes(focus) && <Check size={13} />}
          </span>
        )}
      </button>
      {!compact &&
        days.map(d => {
          if (view?.period === "year")
            return (
              <div className={styles.ring} key={d.key}>
                <MonthCell
                  habit={habit}
                  month={parseISO(d.key)}
                  today={parseISO(today)}
                  onPickMonth={view.onPickMonth}
                />
              </div>
            )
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
              data-habit-check={d.key === focus || undefined}
              disabled={d.key > today || (!active && !done)}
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
      <div data-habit-actions className={styles.actions}>
        {view && (
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            disabled={offline}
            aria-label={t("habits.editHabit") + " · " + habit.title}
            onClick={() => show({ kind: "edit", habit })}
          >
            <Pencil size={15} />
          </Button>
        )}
        <Button
          type="button"
          data-habit-move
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
    </div>
  )
}
