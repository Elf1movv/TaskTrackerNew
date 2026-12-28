import { PointerSortHandle, PointerSortList } from "@/shared/ui/pointer-sort-list"
import { useState, useEffect, useRef } from "react"
import { useSearchParams } from "react-router"
import { Plus, Pencil, Trash2, ChevronDown } from "lucide-react"
import { GoalTaskRow, goalTasks, ProgressRing, useGoals, type Goal } from "@/entities/goal"
import { AddToMatrixButton } from "@/entities/matrix"
import { GoalForm } from "@/features/goal-form"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { Input } from "@/shared/ui/input"
import { DueFilterNotice } from "@/shared/ui/due-filter-notice"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { useViewMode, ViewToggle } from "@/shared/ui/view-toggle"
import { GoalsProvider, useGoalsContext } from "../connectors"
import { DeleteGoal } from "./DeleteGoal"

function GoalCard({
  goal,
  compact,
  board,
  focused,
  edit,
  remove,
}: {
  goal: Goal
  compact: boolean
  board: boolean
  focused: boolean
  edit: () => void
  remove: () => void
}) {
  const { language, t } = useLanguage(),
    ru = language === "ru"
  const { addMilestone, reorderGoalItems } = useGoals(),
    offline = useIsOffline()
  const [all, more] = useState(false),
    [open, show] = useState(true),
    [name, set] = useState("")
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" })
  }, [focused, compact])
  const rows = goalTasks(goal)
  return (
    <section
      ref={ref}
      data-sort-row={!board ? goal.id : undefined}
      data-sort-title={goal.title}
      className={
        "min-w-0 overflow-hidden rounded-xl border border-card-border bg-card shadow-card " +
        (compact ? "flex-none w-[90%] snap-start last:snap-end only:w-full" : "")
      }
    >
      <header className="flex flex-wrap items-center gap-1 p-3">
        {!board && !offline && (
          <PointerSortHandle label={t("tasks.move") + " · " + goal.title} disabled={false} />
        )}
        <ProgressRing progress={goal.progress} color={goal.color} />
        <button
          className="min-w-24 flex-1 text-left"
          aria-expanded={board || open}
          disabled={board}
          onClick={() => show(!open)}
        >
          <span className="text-xs text-muted-foreground block truncate">
            {goal.category ?? t("tasks.noCategory")} {goal.targetDate}
          </span>
          <strong className="block [overflow-wrap:anywhere]">{goal.title}</strong>
          {!board && <ChevronDown className={open ? "rotate-180" : ""} size={16} />}
        </button>
        <AddToMatrixButton kind="goal" id={goal.id} completed={goal.progress >= 100} />
        <button
          disabled={offline}
          className="p-1.5"
          onClick={edit}
          aria-label={ru ? "Изменить цель" : "Edit goal"}
        >
          <Pencil size={16} />
        </button>
        <button
          disabled={offline}
          className="p-1.5"
          onClick={remove}
          aria-label={ru ? "Удалить цель" : "Delete goal"}
        >
          <Trash2 size={16} />
        </button>
      </header>
      {(open || board) && (
        <>
          {goal.description && (
            <p className="px-3 pb-3 text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {goal.description}
            </p>
          )}
          <PointerSortList onMove={(from, to) => reorderGoalItems(goal.id, from, to)}>
            {(compact && !all ? rows.slice(0, 3) : rows).map(row => (
              <GoalTaskRow key={row.id} goal={goal} row={row} offline={offline} />
            ))}
          </PointerSortList>
          {compact && rows.length > 3 && (
            <Button variant="ghost" onClick={() => more(!all)}>
              {all ? (ru ? "Свернуть" : "Less") : (ru ? "Ещё " : "More ") + (rows.length - 3)}
            </Button>
          )}
          <form
            className="flex gap-2 p-3"
            onSubmit={e => {
              e.preventDefault()
              if (name.trim()) {
                addMilestone(goal.id, name.trim())
                set("")
              }
            }}
          >
            <Input
              disabled={offline}
              aria-label={t("tasks.addTask")}
              placeholder={t("tasks.addTask")}
              value={name}
              onChange={e => set(e.target.value)}
            />
            <Button size="icon" aria-label={t("tasks.addTask")} disabled={offline || !name.trim()}>
              <Plus size={16} />
            </Button>
          </form>
        </>
      )}
    </section>
  )
}

function GoalsWorkspace() {
  const { goals } = useGoalsContext()
  const { loadFailed, refresh, reorderGoals } = useGoals()
  const [params, setParams] = useSearchParams()
  const { language, t } = useLanguage(),
    ru = language === "ru"
  const mobile = useIsMobile(),
    offline = useIsOffline()
  const [board, toggle] = useViewMode("mytracker-board-" + (mobile ? "mobile" : "desktop"))
  const [editing, edit] = useState<Goal | "new" | null>(null),
    [deleting, remove] = useState<Goal | null>(null)
  const selected = goals.find(g => g.id === params.get("goal")) ?? goals[0]
  const nav = board && !mobile
  return (
    <div className="mx-auto max-w-5xl min-w-0 px-3 md:px-8 pb-10">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1>{t("goals.title")}</h1>
        <ViewToggle label={ru ? "Доска" : "Board"} active={board} toggle={toggle} />
        <Button disabled={offline} onClick={() => edit("new")}>
          <Plus size={16} />
          {t("goals.addGoal")}
        </Button>
      </header>
      {loadFailed && <Button onClick={() => void refresh()}>{t("offline.retry")}</Button>}
      {editing && (
        <Dialog open onOpenChange={v => !v && edit(null)}>
          <DialogContent aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{editing === "new" ? t("goals.addGoal") : editing.title}</DialogTitle>
            </DialogHeader>
            <GoalForm
              goal={editing === "new" ? undefined : editing}
              mobile={mobile}
              onDone={() => edit(null)}
            />
          </DialogContent>
        </Dialog>
      )}
      {deleting && <DeleteGoal goal={deleting} close={() => remove(null)} />}
      <div className={nav ? "grid grid-cols-[14rem_minmax(0,1fr)] items-start gap-4" : ""}>
        {nav && goals.length > 0 && (
          <nav className="rounded-xl border bg-card p-2 grid gap-1">
            {goals.map(g => (
              <button
                key={g.id}
                aria-pressed={g === selected}
                className="text-left rounded-md p-2 aria-pressed:bg-primary-soft truncate"
                onClick={() => {
                  const next = new URLSearchParams(params)
                  next.set("goal", g.id)
                  setParams(next)
                }}
              >
                {g.progress}% · {g.title}
              </button>
            ))}
          </nav>
        )}
        <PointerSortList
          onMove={reorderGoals}
          className={
            board && mobile
              ? "flex gap-3 items-start overflow-x-auto snap-x snap-mandatory pb-3"
              : "grid min-w-0 gap-3"
          }
        >
          {goals
            .filter(g => !nav || g === selected)
            .map(g => (
              <GoalCard
                key={g.id}
                goal={g}
                compact={mobile && board}
                board={board}
                focused={params.get("goal") === g.id}
                edit={() => edit(g)}
                remove={() => remove(g)}
              />
            ))}
        </PointerSortList>
      </div>
    </div>
  )
}

export function GoalsPage() {
  const [params, setParams] = useSearchParams()
  const dueOnly = params.get("due") === "1"
  return (
    <GoalsProvider dueOnly={dueOnly}>
      {dueOnly && (
        <div className="mx-auto mb-2 max-w-3xl px-3 pt-3 md:px-10">
          <DueFilterNotice
            onClear={() => {
              const next = new URLSearchParams(params)
              next.delete("due")
              setParams(next, { replace: true })
            }}
          />
        </div>
      )}
      <GoalsWorkspace />
    </GoalsProvider>
  )
}
