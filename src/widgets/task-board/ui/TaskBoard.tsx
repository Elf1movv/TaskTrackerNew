import { generateId } from "@/shared/lib/id"
import { useSearchParams } from "react-router"
import { useGoals, goalTasks, nextGoalItemOrder, taskKey, GoalTaskRow } from "@/entities/goal"
import { useViewMode, ViewToggle } from "@/shared/ui/view-toggle"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { isDueSoonOrOverdue, formatDateKey } from "@/shared/lib/date"
import { addDays } from "date-fns"
import { useState } from "react"
import {
  CalendarCheck,
  CalendarDays,
  CheckSquare2,
  ChevronDown,
  Clock,
  List,
  Plus,
  Settings2,
  TriangleAlert,
  WifiOff,
} from "lucide-react"
import { useCategories, type Category } from "@/entities/category"
import {
  TaskHistory,
  deadlineGroups,
  groupTaskDeadlines,
  isCompletedToday,
  useTasks,
  type Task,
} from "@/entities/task"
import { CategoryChips } from "@/features/category/manage-categories"
import { DeleteTaskButton } from "@/features/delete-task"
import { TaskForm } from "@/features/task-form"
import { useLocalDay } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"
import { OfflineInfo } from "@/shared/ui/offline-info"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { Pager } from "@/shared/ui/pager"
import { PointerSortList } from "@/shared/ui/pointer-sort-list"
import { TaskRow } from "./components"

const groupIcon = {
  overdue: TriangleAlert,
  today: CalendarCheck,
  upcoming: CalendarDays,
  later: Clock,
  undated: List,
}
const card = "min-w-0 rounded-xl border border-card-border bg-card shadow-card"
type Surface = { kind: "new" | "categories" } | { kind: "task"; id: string }

export function TaskBoard({
  selectedTasks,
  activeTasks,
  completedCount,
  category,
  categoryId,
  onSelectCategory,
  onCategoryDeleted,
  status,
  catalogReady,
  offline,
  retrying,
  retry,
}: {
  selectedTasks: Task[]
  activeTasks: Task[]
  completedCount: number
  category?: Category
  categoryId: string
  onSelectCategory: (id: string) => void
  onCategoryDeleted: (id: string) => void
  status: "loading" | "unavailable" | "ready"
  catalogReady: boolean
  offline: boolean
  retrying: boolean
  retry: () => void
}) {
  const { t, language } = useLanguage()
  const { categories } = useCategories()
  const { tasks, reorderTasks, omittedCount, summary } = useTasks()
  const day = useLocalDay()
  const [movingId, setMovingId] = useState<string>()
  const moving = tasks.find(task => task.id === movingId)
  const [surface, setSurface] = useState<Surface | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [previousCategory, setPreviousCategory] = useState(categoryId)
  if (previousCategory !== categoryId) {
    setPreviousCategory(categoryId)
    setSurface(null)
    setHistoryOpen(false)
  }
  const mobile = useIsMobile()
  const [dates, toggle] = useViewMode("mytracker-dates-" + (mobile ? "mobile" : "desktop"))
  const [params, setParams] = useSearchParams()
  const { goals, saveTree } = useGoals()
  const [target, choose] = useState("")
  const destination = goals.find(g => g.id === target)
  const ru = language === "ru"
  const [query, search] = useState("")
  const [number, go] = useState(1),
    [archive, flip] = useState(1)
  const reference = new Date(day + "T12:00:00")
  const links = goals.flatMap(goal => goalTasks(goal).map(row => ({ goal, row, id: taskKey(goal, row) })))
  const byId = new Map(links.map(l => [l.id, l]))
  const focus = byId.get(params.get("linked") ?? "")
  const linked: Task[] = links.map(({ goal, row, id }) => ({
    ...row,
    id,
    category: goal.category ?? "",
    priority: row.priority ?? "medium",
    dueDate: row.dueDate ?? null,
    description: row.description ?? null,
    completedAt: row.completedAt ?? null,
    updatedAt: goal.updatedAt,
    createdAt: goal.updatedAt,
  }))
  const filtered = linked.filter(
    r =>
      (!category || category.name === r.category) &&
      (params.get("due") !== "1" || (!r.completed && isDueSoonOrOverdue(r.dueDate, reference))),
  )
  const done = filtered
    .filter(r => r.completed)
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
  const active = [...activeTasks, ...filtered.filter(r => !r.completed)].filter(r =>
    [r.title, r.description, byId.get(r.id)?.goal.title].some(v =>
      v?.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )
  const pages = Math.max(1, Math.ceil(active.length / 8)),
    current = Math.min(number, pages)
  const archivePages = Math.max(1, Math.ceil((done.length + completedCount) / 10)),
    archivePage = Math.min(archive, archivePages)
  const historyRows = [...selectedTasks.filter(r => r.completed), ...done]
  const rowMap = new Map(historyRows.map(r => [r.id, r]))
  const historyPage = summary
    ? summary.pageIds.flatMap(id => rowMap.get(id) ?? [])
    : historyRows
        .sort((a, b) => (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt))
        .slice((archivePage - 1) * 10, archivePage * 10)
  const ordered = dates
    ? [...active].sort((a, b) => (a.dueDate ?? "z").localeCompare(b.dueDate ?? "z"))
    : active
  const visible = ordered.slice((current - 1) * 8, current * 8)
  const groups = groupTaskDeadlines(dates ? visible : [], reference)
  const tomorrow = formatDateKey(addDays(reference, 1))
  groups.later = [...groups.upcoming.filter(r => r.dueDate !== tomorrow), ...groups.later]
  groups.upcoming = groups.upcoming.filter(r => r.dueDate === tomorrow)
  if (!dates) groups.undated = visible
  const editing = surface?.kind === "task" ? tasks.find(task => task.id === surface.id) : undefined
  const counts = new Map<string, number>()
  let totalActive = 0
  for (const task of [...tasks, ...linked]) {
    if (task.completed) continue
    counts.set(task.category, (counts.get(task.category) ?? 0) + 1)
    totalActive++
  }
  const selected = category?.id ?? "all"
  const add = () => {
    choose("")
    setSurface(surface?.kind === "new" ? null : { kind: "new" })
  }
  const close = () => setSurface(null)
  const addButton = (empty = false) => (
    <Button
      type="button"
      data-task-add
      variant={empty ? "outline" : "default"}
      className={empty ? undefined : "h-11 shrink-0 gap-2 px-4 shadow-raised"}
      disabled={status !== "ready" || !catalogReady}
      onClick={add}
    >
      <Plus size={17} aria-hidden />
      {t("tasks.addTask")}
    </Button>
  )

  function categoryButton(id: string, name: string, count: number, color?: string) {
    return (
      <button
        key={id}
        type="button"
        data-task-category={id}
        aria-pressed={selected === id}
        onClick={() => {
          go(1)
          flip(1)
          onSelectCategory(id)
        }}
        className="flex min-h-9 shrink-0 whitespace-nowrap md:whitespace-normal min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-meta font-semibold hover:bg-fill aria-pressed:bg-primary-soft aria-pressed:text-primary"
      >
        <span
          className="size-1.5 shrink-0 rounded-full bg-primary"
          style={{ backgroundColor: color }}
          aria-hidden
        />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{count}</span>
      </button>
    )
  }

  function renderRow(task: Task, sortable = false) {
    const link = byId.get(task.id)
    if (link)
      return (
        <GoalTaskRow key={task.id} goal={link.goal} row={link.row} list dates={dates} offline={offline} />
      )
    return (
      <TaskRow
        dates={dates}
        key={task.id}
        task={task}
        showCategory={!category}
        sortable={sortable}
        readOnly={offline}
        onOpen={() => setSurface({ kind: "task", id: task.id })}
        onChangeCategory={() => setMovingId(task.id)}
      />
    )
  }

  return (
    <div data-desktop-tasks className="mx-auto max-w-6xl px-3 pt-4 pb-10 lg:px-8">
      {moving && (
        <Dialog
          open
          onOpenChange={open => {
            if (!open) setMovingId(undefined)
          }}
        >
          <DialogContent aria-describedby={undefined}>
            <DialogHeader>
              <DialogTitle>{t("tasks.changeCategory")}</DialogTitle>
            </DialogHeader>
            <TaskForm
              key={moving.id}
              task={moving}
              embedded
              categoryOnly
              confirmedSave
              onDone={() => setMovingId(undefined)}
            />
          </DialogContent>
        </Dialog>
      )}
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="[overflow-wrap:anywhere]">{category?.name ?? t("tasks.title")}</h1>
          {status === "ready" && (
            <p data-task-counts aria-live="polite" className="text-sm text-muted-foreground">
              {t("tasks.desktopCounts", {
                remaining: active.length,
                done:
                  done.filter(r => r.completedAt && isCompletedToday(r)).length +
                  selectedTasks.filter(task => task.completed && isCompletedToday(task)).length +
                  (omittedCount?.(category?.name, day) ?? 0),
              })}
            </p>
          )}
        </div>
        <ViewToggle
          label={language === "ru" ? "Дата" : "Date"}
          active={dates}
          toggle={() => {
            toggle()
            go(1)
          }}
        />
        {addButton()}
      </header>

      {status === "unavailable" ? (
        <div role="status" className={card + " grid justify-items-center gap-3 px-5 py-10 text-center"}>
          <WifiOff size={23} className="text-muted-foreground" aria-hidden />
          <h2 className="text-title font-bold">{t("tasks.unavailable")}</h2>
          {offline && <OfflineInfo>{t("tasks.offlineHint")}</OfflineInfo>}
          <Button type="button" variant="outline" onClick={retry} disabled={retrying}>
            {t(retrying ? "tasks.loading" : "offline.retry")}
          </Button>
        </div>
      ) : (
        <div className="grid items-start gap-4 grid-cols-1">
          {status === "loading" ? (
            <>
              <div aria-hidden className={card + " grid gap-4 p-4"}>
                {[80, 65, 75, 58, 68].map(width => (
                  <span key={width} className="h-2.5 rounded-full bg-fill" style={{ width: width + "%" }} />
                ))}
              </div>
              <div role="status" className={card + " grid gap-4 p-4 text-sm text-muted-foreground"}>
                <span>{t("tasks.loading")}</span>
                {[60, 85, 50, 72].map(width => (
                  <span
                    key={width}
                    aria-hidden
                    className="h-2.5 rounded-full bg-fill"
                    style={{ width: width + "%" }}
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <aside
                aria-labelledby="desktop-task-catalog"
                className={"min-w-0 flex gap-2 overflow-x-auto justify-center-safe items-center pb-1"}
              >
                <div className="shrink-0 flex items-center gap-2">
                  <h2 id="desktop-task-catalog" className="sr-only">
                    {t("tasks.categoryDirectory")}
                  </h2>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 shrink-0"
                    aria-label={t("tasks.manageCategories")}
                    aria-expanded={surface?.kind === "categories" && !offline}
                    disabled={offline || !catalogReady}
                    onClick={() => setSurface(surface?.kind === "categories" ? null : { kind: "categories" })}
                  >
                    <Settings2 size={16} aria-hidden />
                  </Button>
                </div>
                {categoryButton("all", t("tasks.allTasks"), totalActive)}
                {categories.map(item =>
                  categoryButton(item.id, item.name, counts.get(item.name) ?? 0, item.color),
                )}
                {!offline && !catalogReady && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-1 whitespace-normal"
                    onClick={retry}
                    disabled={retrying}
                  >
                    {t("tasks.reloadCategories")}
                  </Button>
                )}
              </aside>

              <div className="@container min-w-0 space-y-3">
                {surface?.kind === "categories" && !offline && (
                  <section className={card + " space-y-3 p-4"}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-title font-bold">{t("tasks.manageCategories")}</h2>
                      <Button type="button" size="sm" variant="ghost" onClick={close}>
                        {t("tasks.closePanel")}
                      </Button>
                    </div>
                    <CategoryChips
                      value="all"
                      onChange={() => {}}
                      manageOnly
                      desktopManager
                      onDeleted={onCategoryDeleted}
                    />
                  </section>
                )}
                {surface?.kind === "new" && (
                  <section className={card + " space-y-3 p-4"}>
                    <h2 className="text-title font-bold">{t("tasks.newTitle")}</h2>
                    {goals.length > 0 && (
                      <label className="grid gap-1 text-sm">
                        {t("goals.title")}
                        <select
                          value={target}
                          onChange={e => choose(e.target.value)}
                          disabled={offline}
                          className="min-w-0 border bg-background p-2 rounded-md"
                        >
                          <option value="">{ru ? "Без цели" : "No goal"}</option>
                          {goals
                            .filter(g => !category || g.category === category.name)
                            .map(g => (
                              <option key={g.id} value={g.id}>
                                {g.title} · {g.category || t("tasks.noCategory")}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    <TaskForm
                      key={category?.name ?? "new"}
                      lockedCategory={destination ? (destination.category ?? "") : category?.name}
                      embedded
                      confirmedSave={!target}
                      onCreate={
                        target
                          ? async fields => {
                              if (!destination || !saveTree || offline) return false
                              const { title, description, dueDate, priority } = fields
                              const order = nextGoalItemOrder(destination)
                              return saveTree(
                                destination,
                                [
                                  ...destination.milestones,
                                  {
                                    id: generateId(),
                                    title,
                                    description,
                                    dueDate,
                                    priority,
                                    completed: false,
                                    order,
                                  },
                                ],
                                destination.subgoals,
                              )
                            }
                          : undefined
                      }
                      onDone={close}
                    />
                  </section>
                )}
                {editing && (
                  <section className={card + " space-y-3 p-4"} data-task-editor>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-title font-bold [overflow-wrap:anywhere]">
                        {t("tasks.editTitle")}
                      </h2>
                      <DeleteTaskButton
                        task={editing}
                        className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-error-bg hover:text-destructive"
                      />
                    </div>
                    <div>
                      <TaskForm key={editing.id} task={editing} embedded confirmedSave onDone={close} />
                    </div>
                  </section>
                )}

                {focus && (
                  <div className={card}>
                    <GoalTaskRow
                      key={focus.id}
                      goal={focus.goal}
                      row={focus.row}
                      offline={offline}
                      list
                      focus
                      onDismiss={() => {
                        const next = new URLSearchParams(params)
                        next.delete("linked")
                        setParams(next, { replace: true })
                      }}
                    />
                  </div>
                )}
                <input
                  type="search"
                  className="w-full border bg-card rounded-lg px-3 py-2 text-sm"
                  placeholder={language === "ru" ? "Поиск по задачам и целям" : "Search tasks and goals"}
                  value={query}
                  onChange={e => {
                    search(e.target.value)
                    go(1)
                  }}
                />
                {active.length === 0 && (
                  <section
                    className={
                      card +
                      " grid justify-items-center gap-3 border-dashed border-border-strong px-4 py-9 text-center"
                    }
                  >
                    <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
                      <CheckSquare2 size={21} aria-hidden />
                    </span>
                    <h2 className="text-title font-bold">{t("tasks.noActiveTasks")}</h2>
                    {surface?.kind !== "new" && addButton(true)}
                  </section>
                )}
                {deadlineGroups.map(group => {
                  if (!groups[group].length) return null
                  const Icon = groupIcon[group]
                  const sortable = group === "undated"
                  return (
                    <section key={group} data-task-deadline-group={group} className={card}>
                      {dates && (
                        <h2
                          className={`flex items-center gap-2 rounded-t-xl border-b border-border px-3 py-2 text-meta font-bold ${
                            group === "overdue"
                              ? "bg-error-bg text-[color:color-mix(in_srgb,var(--destructive)_88%,var(--foreground))]"
                              : group === "today"
                                ? "bg-warning-bg text-[color:color-mix(in_srgb,var(--warning)_75%,var(--foreground))]"
                                : "text-muted-foreground"
                          }`}
                        >
                          <Icon size={15} aria-hidden className="shrink-0" />
                          {group === "upcoming"
                            ? language === "ru"
                              ? "Завтра"
                              : "Tomorrow"
                            : t(`tasks.group.${group}`)}
                          <span className="ml-auto tabular-nums">{groups[group].length}</span>
                        </h2>
                      )}
                      {sortable ? (
                        <PointerSortList onMove={(from, to) => reorderTasks(from, to, category?.name)}>
                          {groups[group].map(task => renderRow(task, true))}
                        </PointerSortList>
                      ) : (
                        <div>{groups[group].map(task => renderRow(task))}</div>
                      )}
                    </section>
                  )
                })}
                {pages > 1 && (
                  <Pager page={current} pageCount={pages} onPageChange={go} label={t("tasks.title")} />
                )}
                {completedCount + done.length > 0 && (
                  <section className="space-y-2 pt-1">
                    <Button
                      type="button"
                      data-task-history
                      variant="ghost"
                      aria-expanded={historyOpen}
                      className="h-9 gap-1.5 px-1.5 text-sm font-bold text-muted-foreground"
                      onClick={() => {
                        flip(1)
                        setHistoryOpen(open => !open)
                      }}
                    >
                      <ChevronDown size={16} aria-hidden className={historyOpen ? "rotate-180" : undefined} />
                      {t("tasks.completedSection", { count: completedCount + done.length })}
                    </Button>
                    {historyOpen && (
                      <TaskHistory
                        linked
                        revision={goals.map(g => g.updatedAt).join(",")}
                        page={archivePage}
                        category={category?.name ?? null}
                      >
                        <div className={card} data-task-history-list>
                          {historyPage.map(r => renderRow(r))}
                        </div>
                        <Pager
                          page={archivePage}
                          pageCount={archivePages}
                          onPageChange={flip}
                          label={t("tasks.status.done")}
                        />
                      </TaskHistory>
                    )}
                  </section>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
