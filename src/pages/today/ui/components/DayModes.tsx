import { CalendarWarning, MeetingRow, onDay, useMeetings } from "@/entities/google-calendar"
import { parseISO } from "date-fns"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/shared/ui/dialog"
import { useState } from "react"
import { Link } from "react-router"
import { CalendarDays, Target, Layers, ChevronRight, ArrowUpRight } from "lucide-react"
import { usePlans } from "@/entities/calendar-plan"
import { useTasks } from "@/entities/task"
import { useGoals, goalTasks, splitTasks, toggleGoalRow } from "@/entities/goal"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { linkedHref } from "@/shared/lib/planner"
import { Checkbox } from "@/shared/ui/checkbox"
import { useTodayContext } from "../../connectors"

import type { DayMode } from "../../lib/useDayMode"
export function DayModes({ value, onChange }: { value: DayMode; onChange: (m: DayMode) => void }) {
  const ru = useLanguage().language === "ru"
  return (
    <div
      className="mb-4 inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-border bg-fill p-1"
      role="group"
      aria-label={ru ? "Вид дня" : "Day view"}
    >
      {(["overview", "focus", "timeline"] as const).map((m, i) => (
        <button
          key={m}
          aria-pressed={value === m}
          onClick={() => onChange(m)}
          className="min-h-9 rounded-md px-2.5 text-xs font-semibold text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-card sm:px-3.5 sm:text-[13px]"
        >
          {(ru ? ["Обзор", "Фокус дня", "Таймлайн"] : ["Overview", "Daily focus", "Timeline"])[i]}
        </button>
      ))}
    </div>
  )
}
const card = "min-w-0 rounded-xl border border-card-border bg-card p-4 shadow-card"
const heading = "flex items-center gap-2 text-lg font-bold mb-3"
export function Schedule({ day }: { day: string }) {
  const date = parseISO(day)
  const { events, source, stale } = useMeetings(date, date, true)
  const { plans, isLoaded } = usePlans()
  const { reminders, remindersLoaded } = useTodayContext()
  const ru = useLanguage().language === "ru"
  const entries = [
    ...events.map(e => onDay(e, date)).filter(e => e !== null).map(item => ({ ...item, meeting: true })),
    ...plans
      .filter(p => p.date === day && !p.onHold)
      .map(p => ({ ...p, kind: "plan", label: ru ? "План" : "Plan", end: p.endTime })),
    ...reminders
      .filter(r => r.date === day)
      .map(r => ({ ...r, kind: "reminder", label: ru ? "Напоминание" : "Reminder", end: null })),
  ].sort((a, b) => (a.time || "99").localeCompare(b.time || "99"))
  return (
    <section className={card}>
      <h2 className={heading}>
        <CalendarDays size={18} />
        {ru ? "План дня" : "Schedule"}
      </h2>
        {stale && <CalendarWarning />}
        {entries.map(e => "meeting" in e ? (source && <MeetingRow key={e.id} item={e} source={source} />) : (
        <Link
          className="flex items-center gap-3 border-t border-border py-3 hover:bg-fill"
          to="/calendar"
          key={e.kind + e.id}
        >
          <span className="w-16 shrink-0 text-sm font-bold tabular-nums">
            {e.time?.slice(0, 5) || (ru ? "Весь день" : "All day")}
            {e.end && <small className="block font-normal text-muted-foreground">{e.end.slice(0, 5)}</small>}
          </span>
          <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">
            <b className={e.completed ? "line-through" : ""}>{e.title}</b>
            <small className="block text-muted-foreground">{e.label}</small>
          </span>
          <ChevronRight size={15} />
        </Link>
      ))}
      {!isLoaded || !remindersLoaded ? (
        <p role="status">{ru ? "Загрузка…" : "Loading…"}</p>
      ) : (
        !entries.length && (
          <p className="text-sm text-muted-foreground">
            {ru ? "На сегодня нет планов и напоминаний" : "No plans or reminders today"}
          </p>
        )
      )}
    </section>
  )
}

export function DayTasks({ day, userId, focus }: { day: string; userId?: string; focus: boolean }) {
  const { tasks, toggleTask, isLoaded } = useTasks()
  const { goals, saveTree } = useGoals()
  const ru = useLanguage().language === "ru",
    offline = useIsOffline()
  const key = "mytracker:focus:" + (userId ?? "local")
  const [choice, choose] = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null")
      return stored?.day === day ? String(stored.id) : ""
    } catch {
      return ""
    }
  })
  const [confirm, setConfirm] = useState<string | null>(null)
  const [open, setOpen] = useState<string[]>([])
  const rows = tasks.map(t => ({
    id: "t:" + t.id,
    title: t.title,
    meta: t.category,
    date: t.dueDate,
    done: t.completed,
    url: "/tasks?task=" + encodeURIComponent(t.id),
    kids: [] as { title: string; id: string; completed: boolean; dueDate?: string | null }[],
    toggle: (_child?: string) => toggleTask(t.id),
  }))
  for (const goal of goals) {
    const tree = goalTasks(goal)
    for (const row of tree) {
      const toggle = (child?: string) => {
        const next = splitTasks(tree.map(r => (r === row ? toggleGoalRow(row, child) : r)))
        void saveTree?.(goal, next.milestones, next.subgoals)
      }
      rows.push({
        id: "g:" + goal.id + ":" + row.id,
        title: row.title,
        meta: [goal.title, goal.category].filter(Boolean).join(" · "),
        date: row.dueDate ?? null,
        done: row.completed,
        url: linkedHref(goal.id, row.id),
        kids: row.children,
        toggle,
      })
    }
  }
  const due = rows.filter(r => r.date === day || r.kids.some(c => c.dueDate === day))
  const options = rows.filter(r => !r.done || (focus && r.id === choice))
  const selected = options.find(r => r.id === choice)
  function toggle(r: (typeof rows)[number]) {
    if (!r.done && r.kids.length) setConfirm(r.id)
    else r.toggle()
  }
  const visible = focus ? (selected ? [selected] : []) : due
  const Icon = focus ? Target : Layers
  return (
    <section className={card + (focus ? " border-primary p-6" : "")}>
      <h2 className={heading}>
        <Icon size={18} />
        {focus ? (ru ? "Фокус дня" : "Daily focus") : ru ? "На сегодня" : "Due today"}
        {!focus && (
          <small className="ml-auto text-sm text-muted-foreground">
            {due.filter(r => r.done).length}/{due.length}
          </small>
        )}
      </h2>
      {focus && (
        <div className="mb-3">
          <label className="mb-1.5 block text-sm text-muted-foreground" htmlFor="focus-task">
            {ru ? "Главная задача" : "Main task"}
          </label>
          <Select
            value={selected?.id ?? ""}
            onValueChange={value => {
              const id = value === "none" ? "" : value
              choose(id)
              try {
                localStorage.setItem(key, JSON.stringify({ day, id }))
              } catch {
                /* Session only */
              }
            }}
          >
            <SelectTrigger
              id="focus-task"
              className="min-w-0 max-w-full text-left [&>span]:truncate"
              aria-label={ru ? "Главная задача" : "Main task"}
            >
              <SelectValue placeholder={ru ? "Выберите главную задачу" : "Choose your main task"} />
            </SelectTrigger>
            <SelectContent position="popper" className="max-h-80 w-[var(--radix-select-trigger-width)]">
              <SelectItem value="none">{ru ? "Без фокуса" : "No focus"}</SelectItem>
              {options.map(r => (
                <SelectItem key={r.id} value={r.id} textValue={r.title}>
                  <span className="block [overflow-wrap:anywhere]">
                    {r.title}
                    {r.meta && <span className="text-muted-foreground"> · {r.meta}</span>}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {visible.map(r => {
        const expanded = focus ? !open.includes(r.id) : open.includes(r.id)
        return (
          <div key={r.id} className="border-t border-border py-3">
            <div className="flex items-center gap-3">
              {!focus && (
                <Checkbox
                  disabled={offline}
                  aria-label={r.title}
                  checked={r.done}
                  onCheckedChange={() => toggle(r)}
                />
              )}
              <Link to={r.url} className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <b className={r.done ? "line-through" : focus ? "text-xl" : "text-sm"}>{r.title}</b>
                <small className="block text-muted-foreground">{r.meta}</small>
              </Link>
            </div>
            {r.kids.length > 0 && (
              <>
                <button
                  className="ml-8 mt-2 inline-flex min-h-8 items-center gap-1 rounded-md border border-border px-2 text-xs font-semibold text-primary"
                  aria-expanded={expanded}
                  onClick={() =>
                    setOpen(open.includes(r.id) ? open.filter(i => i !== r.id) : [...open, r.id])
                  }
                >
                  <ChevronRight size={14} className={expanded ? "rotate-90" : ""} />
                  {ru ? "Подзадачи" : "Subtasks"} {r.kids.filter(c => c.completed).length}/{r.kids.length}
                </button>
                {expanded &&
                  r.kids.map(c => (
                    <div key={c.id} className="ml-8 mt-3 flex items-center gap-2 text-sm">
                      <Checkbox
                        disabled={offline}
                        aria-label={c.title}
                        checked={c.completed}
                        onCheckedChange={() => r.toggle(c.id)}
                      />
                      <Link
                        className="min-w-0 [overflow-wrap:anywhere]"
                        to={r.url + "&child=" + encodeURIComponent(c.id)}
                      >
                        {c.title}
                      </Link>
                    </div>
                  ))}
              </>
            )}
            {focus && (
              <button
                disabled={offline}
                className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                onClick={() => toggle(r)}
              >
                {r.done ? (ru ? "Вернуть задачу" : "Reopen task") : ru ? "Завершить задачу" : "Complete task"}
              </button>
            )}
          </div>
        )
      })}
      <Dialog
        open={confirm !== null}
        onOpenChange={v => {
          if (!v) setConfirm(null)
        }}
      >
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{ru ? "Завершить все подзадачи?" : "Complete all subtasks?"}</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>
              {ru ? "Отмена" : "Cancel"}
            </Button>
            <Button
              disabled={offline}
              onClick={() => {
                rows.find(r => r.id === confirm && !r.done)?.toggle()
                setConfirm(null)
              }}
            >
              {ru ? "Завершить" : "Complete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {!isLoaded ? (
        <p role="status">{ru ? "Загрузка…" : "Loading…"}</p>
      ) : !focus && !due.length ? (
        <p className="text-sm text-muted-foreground">
          {ru ? "Нет задач со сроком сегодня" : "No tasks due today"}
        </p>
      ) : null}
      <Link className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary" to="/tasks">
        <ArrowUpRight size={14} />
        {ru ? "К задачам" : "Go to tasks"}
      </Link>
    </section>
  )
}
