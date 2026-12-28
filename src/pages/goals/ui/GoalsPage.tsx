import { RowActions } from "@/shared/ui/planner-row"
import { ProgressRing } from "@/shared/ui/progress-ring"
import { useCategories } from "@/entities/category"
import { PointerSortHandle, PointerSortList } from "@/shared/ui/pointer-sort-list"
import { useState, useEffect, useRef } from "react"
import { useSearchParams } from "react-router"
import { Plus, Pencil, Trash2, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react"
import { GoalTaskRow, goalTasks, useGoals, type Goal } from "@/entities/goal"
import { AddToMatrixButton } from "@/entities/matrix"
import { GoalForm } from "@/features/goal-form"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { Input } from "@/shared/ui/input"
import { DueFilterNotice } from "@/shared/ui/due-filter-notice"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { useViewMode } from "@/shared/ui/use-view-mode"
import { ViewToggle } from "@/shared/ui/view-toggle"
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

  const [adding, add] = useState(false)
  const { categories } = useCategories()
  const tone = categories.find(c => c.name === goal.category)?.color ?? goal.color
  const cat = (
    <span className="cat28">
      <i style={{ background: tone }} />
      {goal.category || t("tasks.noCategory")}
    </span>
  )
  const count = rows.filter(r => r.completed).length + (ru ? " из " : " of ") + rows.length
  const actions = (
    <RowActions label={goal.title + " · " + t("tasks.edit")}>
      <Button variant="ghost" disabled={offline} onClick={edit}>
        <Pencil />
        {ru ? "Изменить цель" : "Edit goal"}
      </Button>
      <AddToMatrixButton mobile kind="goal" id={goal.id} completed={goal.progress >= 100} />
      <Button variant="ghost" disabled={offline} onClick={remove}>
        <Trash2 />
        {ru ? "Удалить цель" : "Delete goal"}
      </Button>
    </RowActions>
  )
  const plus = adding ? (
    <form
      className="flex gap-2 p-3"
      onSubmit={e => {
        e.preventDefault()
        if (name.trim()) {
          addMilestone(goal.id, name.trim())
          set("")
          add(false)
          more(true)
        }
      }}
    >
      <Input
        autoFocus
        aria-label={t("tasks.addTask")}
        value={name}
        onChange={e => set(e.target.value)}
        onKeyDown={e => {
          if (e.key === "Escape") add(false)
        }}
      />
      <Button size="icon" aria-label={t("tasks.addTask")} disabled={!name.trim() || offline}>
        <Plus />
      </Button>
      <Button type="button" variant="ghost" onClick={() => add(false)}>
        {ru ? "Отмена" : "Cancel"}
      </Button>
    </form>
  ) : (
    <button className="add28" disabled={offline} onClick={() => add(true)}>
      <Plus />
      {t("tasks.addTask")}
    </button>
  )
  return (
    <article
      ref={ref}
      style={{ "--tone": tone } as React.CSSProperties}
      aria-label={goal.title}
      data-sort-row={!board ? goal.id : undefined}
      data-sort-title={goal.title}
    >
      {compact ? (
        <div className="boardTitle30">
          <div>
            {cat}
            <div className="title30">
              <h2>{goal.title}</h2>
              {actions}
            </div>
            <small>
              {ru ? "Выполнено " : "Done "}
              {count}
            </small>
          </div>
          <div className="ring30">
            <ProgressRing
              progress={goal.progress}
              color={tone}
              labelColor="var(--foreground)"
              trackColor="color-mix(in srgb,var(--tone) 17%,transparent)"
              animate
            />
          </div>
        </div>
      ) : (
        <div className="gh28">
          <div className="title30">
            {board ? (
              <h2>{goal.title}</h2>
            ) : (
              <button aria-expanded={open} onClick={() => show(!open)}>
                {open ? <ChevronDown /> : <ChevronRight />}
                {goal.title}
              </button>
            )}
            {!board && !offline && (
              <PointerSortHandle label={t("tasks.move") + " · " + goal.title} disabled={false} />
            )}
            {actions}
          </div>
          {cat}
          <small>{count}</small>
          <Meter goal={goal} color={tone} />
          <b>{goal.progress}%</b>
        </div>
      )}
      {(open || board) && (
        <div className="details28">
          {board && !compact && plus}
          <PointerSortList onMove={(from, to) => reorderGoalItems(goal.id, from, to)}>
            {(compact && !all ? rows.slice(0, 3) : rows).map(row => (
              <GoalTaskRow key={row.id} goal={goal} row={row} offline={offline} compact={compact} />
            ))}
          </PointerSortList>
          {compact && rows.length > 3 && (
            <button className="more29" aria-expanded={all} onClick={() => more(!all)}>
              {all ? (ru ? "Свернуть" : "Less") : (ru ? "Показать ещё " : "Show more ") + (rows.length - 3)}
            </button>
          )}
          {(!board || compact) && plus}
        </div>
      )}
    </article>
  )
}
function Meter({ goal, color }: { goal: Goal; color?: string }) {
  return (
    <div className="meter28">
      <div style={{ width: goal.progress + "%", background: color ?? goal.color }} />
    </div>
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

  const compact = board && mobile
  const [position, select] = useState("")
  const index = Math.max(
    0,
    goals.findIndex(g => g.id === position),
  )
  const rail = useRef<HTMLDivElement>(null)
  function destination(list: HTMLDivElement, card: Element) {
    return Math.max(0, Math.min((card as HTMLElement).offsetLeft, list.scrollWidth - list.clientWidth))
  }
  function moveTo(n: number) {
    const list = rail.current
    const card = list?.children[n]
    if (!list || !card) return
    list.scrollLeft = destination(list, card)
    if (goals[n]) select(goals[n].id)
  }
  function followSwipe(e: React.UIEvent<HTMLDivElement>) {
    const list = e.currentTarget
    const targets = Array.from(list.children, card => destination(list, card))
    const n = targets.reduce(
      (best, x, j) => (Math.abs(list.scrollLeft - x) < Math.abs(list.scrollLeft - targets[best]) ? j : best),
      0,
    )
    if (goals[n]) select(goals[n].id)
  }
  return (
    <div className="planner30">
      <div className="frame28">
        <div className={compact ? "g3" : nav ? "g2" : "g1"}>
          <div className="head28">
            <h1>
              {t("goals.title")} <small>{goals.length}</small>
            </h1>
            <ViewToggle label={ru ? "Доска" : "Board"} active={board} toggle={toggle} />
            <Button disabled={offline} onClick={() => edit("new")}>
              <Plus size={16} />
              {t("goals.addGoal")}
            </Button>
          </div>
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

          {compact && goals.length > 0 && (
            <div className="boardNav30">
              <Button
                variant="outline"
                size="icon"
                aria-label={ru ? "Предыдущая цель" : "Previous goal"}
                disabled={!index}
                onClick={() => moveTo(index - 1)}
              >
                <ChevronLeft />
              </Button>
              <span aria-live="polite">
                {ru ? "Цель " : "Goal "}
                {index + 1}
                {ru ? " из " : " of "}
                {goals.length}
              </span>
              <Button
                variant="outline"
                size="icon"
                aria-label={ru ? "Следующая цель" : "Next goal"}
                disabled={index >= goals.length - 1}
                onClick={() => moveTo(index + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          )}
          {board ? (
            <div
              className="goals28"
              ref={rail}
              onScroll={compact ? followSwipe : undefined}
              key={compact ? "mobile" : "desktop"}
            >
              {nav && goals.length > 0 && (
                <aside>
                  {goals.map(g => (
                    <button
                      key={g.id}
                      aria-pressed={g === selected}
                      onClick={() => {
                        const next = new URLSearchParams(params)
                        next.set("goal", g.id)
                        setParams(next)
                      }}
                    >
                      {g.title}
                      <small>{g.progress}%</small>
                      <Meter goal={g} />
                    </button>
                  ))}
                </aside>
              )}
              {goals.filter(g => !nav || g === selected).map(renderCard)}
            </div>
          ) : (
            <PointerSortList className="goals28" onMove={reorderGoals}>
              {goals.map(renderCard)}
            </PointerSortList>
          )}
        </div>
      </div>
    </div>
  )
  function renderCard(g: Goal) {
    return (
      <GoalCard
        key={g.id}
        goal={g}
        compact={compact}
        board={board}
        focused={params.get("goal") === g.id}
        edit={() => edit(g)}
        remove={() => remove(g)}
      />
    )
  }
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
