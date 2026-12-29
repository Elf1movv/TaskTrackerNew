import { toast } from "sonner"
import { useSyncRefresh } from "@/shared/lib/collectionSync"
import { generateId } from "@/shared/lib/id"
import { useSearchParams } from "react-router"
import { saveGoalItem, useGoals, goalTasks, nextGoalItemOrder, taskKey, GoalTaskRow } from "@/entities/goal"
import { useViewMode } from "@/shared/ui/use-view-mode"
import { ViewToggle } from "@/shared/ui/view-toggle"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { isDueSoonOrOverdue, formatDateKey } from "@/shared/lib/date"
import { addDays } from "date-fns"
import { useState, useEffect } from "react"
import { Search, ChevronDown, ChevronRight, CheckCheck, Plus, Settings2, WifiOff } from "lucide-react"
import { Input } from "@/shared/ui/input"
import { useCategories, type Category } from "@/entities/category"
import { TaskHistory, deadlineGroups, groupTaskDeadlines, useTasks, type Task } from "@/entities/task"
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
import { LinkTasks } from "./LinkTasks"
import { TaskRow } from "./components"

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
  const { tasks, reorderTasks, summary, requestPlanner, refreshTasks } = useTasks()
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
  const { goals: fullGoals, saveTree } = useGoals()
  const windowPage = requestPlanner ? summary?.planner : undefined
  const goals = windowPage?.goals ?? (requestPlanner && !offline ? [] : fullGoals)
  useSyncRefresh("goal", refreshTasks, !!requestPlanner)
  const persist: typeof saveGoalItem = async (...args) => {
    let ok = false
    try {
      ok = await saveGoalItem(...args)
      if (!ok) toast.error(t("tasks.saveFailed"))
      await refreshTasks()
    } catch {
      toast.error(t("tasks.saveFailed"))
    }
    return ok
  }
  const [selection, selectTasks] = useState<Task[]>([])
  const [linking, showLink] = useState(false)
  const picking = selection.length > 0
  function cancelLink() {
    showLink(false)
    selectTasks([])
  }
  function selectTask(task: Task) {
    if (selection.some(t => t.id === task.id)) {
      selectTasks(selection.filter(t => t.id !== task.id))
      return
    }
    if (selection.length >= 100) {
      toast.error(language === "ru" ? "За один раз можно выбрать до 100 задач" : "Select up to 100 tasks")
      return
    }
    if (!picking) showLink(true)
    selectTasks([...selection, task])
  }
  const [target, choose] = useState("")
  const destination = goals.find(g => g.id === target)
  const ru = language === "ru"
  const [query, search] = useState("")
  const [number, go] = useState(1),
    [archive, flip] = useState(1)
  const reference = new Date(day + "T12:00:00")
  const links = goals.flatMap(goal => goalTasks(goal).map(row => ({ goal, row, id: taskKey(goal, row) })))
  const byId = new Map(links.map(l => [l.id, l]))
  function clearFocus() {
    if (!params.has("linked")) return
    const next = new URLSearchParams(params)
    next.delete("linked")
    next.delete("child")
    setParams(next, { replace: true })
  }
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
  const targetId = params.get("linked")
  const through = params.get("due") === "1" ? formatDateKey(addDays(reference, 1)) : null
  const selectedCategory = category?.name ?? null
  const [term, setTerm] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 220)
    return () => clearTimeout(timer)
  }, [query])
  useEffect(() => {
    if (!requestPlanner || offline) return
    requestPlanner({
      page: number,
      category: selectedCategory,
      dates,
      search: term,
      through,
      target: targetId,
    })
  }, [requestPlanner, offline, number, selectedCategory, dates, term, through, targetId])
  const focus = targetId
    ? (linked.find(task => task.id === targetId) ?? selectedTasks.find(task => task.id === targetId))
    : undefined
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
  const total = windowPage?.total ?? active.length
  const archived = windowPage?.completed ?? done.length + completedCount
  const pages = Math.max(1, Math.ceil(total / 8))
  const archivePages = Math.max(1, Math.ceil(archived / 10)),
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
  const targetIndex = focus ? ordered.findIndex(task => task.id === focus.id) : -1
  const current =
    windowPage?.page ?? (targetIndex < 0 ? Math.min(number, pages) : Math.floor(targetIndex / 8) + 1)
  const activeById = new Map(active.map(r => [r.id, r]))
  const visible = windowPage
    ? windowPage.activeIds.flatMap(id => activeById.get(id) ?? [])
    : ordered.slice((current - 1) * 8, current * 8)
  const groups = groupTaskDeadlines(dates ? visible : [], reference)
  const tomorrow = formatDateKey(addDays(reference, 1))
  groups.later = [...groups.upcoming.filter(r => r.dueDate !== tomorrow), ...groups.later]
  groups.upcoming = groups.upcoming.filter(r => r.dueDate === tomorrow)
  if (!dates) groups.undated = visible
  const editing = surface?.kind === "task" ? tasks.find(task => task.id === surface.id) : undefined
  const selected = category?.id ?? "all"
  const add = () => {
    choose("")
    setSurface(surface?.kind === "new" ? null : { kind: "new" })
  }
  const close = () => setSurface(null)
  const addButton = () => (
    <Button
      type="button"
      data-task-add

      disabled={status !== "ready" || !catalogReady}
      onClick={add}
    >
      <Plus size={17} aria-hidden />
      {t("tasks.addTask")}
    </Button>
  )

  function categoryButton(id: string, name: string) {
    return (
      <button
        key={id}
        type="button"
        data-task-category={id}
        aria-pressed={selected === id}
        onClick={e => {
          go(1)
          flip(1)
          onSelectCategory(id)
          e.currentTarget.scrollIntoView?.({ inline: "nearest", block: "nearest" })
        }}
      >
        {name}
      </button>
    )
  }
  function renderRow(task: Task, sortable = false) {
    const link = byId.get(task.id)
    if (link)
      return (
        <GoalTaskRow
          key={JSON.stringify([task.id, focus?.id === task.id ? params.get("child") : null])}
          focus={focus?.id === task.id}
          focusChild={focus?.id === task.id ? (params.get("child") ?? undefined) : undefined}
          onDismiss={
            focus?.id === task.id
              ? () => {
                  go(current)
                  clearFocus()
                }
              : undefined
          }
          persist={requestPlanner ? persist : undefined}
          goal={link.goal}
          row={link.row}
          list
          color={categories.find(c => c.name === link.goal.category)?.color}
          dates={dates}
          offline={offline || picking}
        />
      )
    return (
      <TaskRow
        focus={focus?.id === task.id}
        dates={dates}
        key={task.id}
        task={task}
        onSelect={requestPlanner ? () => selectTask(task) : undefined}
        selecting={picking}
        selected={selection.some(t => t.id === task.id)}

        sortable={sortable && !task.dueDate}
        readOnly={offline}
        onOpen={() => setSurface({ kind: "task", id: task.id })}
        onChangeCategory={() => setMovingId(task.id)}
      />
    )
  }

  return (
    <div data-desktop-tasks className="planner30">
      <div className="frame28">
        <div className={dates ? "t1 dated30" : "t1 plain30"}>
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
          <div className="head28">
            <h1>
              {t("tasks.title")} <small>{total}</small>
            </h1>
            <ViewToggle
              active={dates}
              toggle={() => {
                clearFocus()
                toggle()
                go(1)
              }}
              label={ru ? "Дата" : "Date"}
            />
            {addButton()}
          </div>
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
            <div className="min-w-0">
              {status === "loading" ? (
                <>
                  <div aria-hidden className={card + " grid gap-4 p-4"}>
                    {[80, 65, 75, 58, 68].map(width => (
                      <span
                        key={width}
                        className="h-2.5 rounded-full bg-fill"
                        style={{ width: width + "%" }}
                      />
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
                  <div className="filter28">
                    <div className="tabs28">
                      {categoryButton("all", ru ? "Все" : "All")}
                      {categories.map(c => categoryButton(c.id, c.name))}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8 shrink-0"
                        aria-label={t("tasks.manageCategories")}
                        aria-expanded={surface?.kind === "categories" && !offline}
                        disabled={offline || !catalogReady}
                        onClick={() =>
                          setSurface(surface?.kind === "categories" ? null : { kind: "categories" })
                        }
                      >
                        <Settings2 size={16} aria-hidden />
                      </Button>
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
                    </div>
                    <div className="search28">
                      <Search />
                      <Input
                        type="search"
                        aria-label={ru ? "Поиск" : "Search"}
                        placeholder={ru ? "Поиск задач" : "Search tasks"}
                        value={query}
                        onChange={e => {
                          clearFocus()
                          search(e.target.value)
                          go(1)
                        }}
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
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
                                  if (requestPlanner) {
                                    const id = generateId()
                                    return persist(
                                      destination,
                                      id,
                                      { id, title, description, dueDate, priority, completed: false },
                                      true,
                                    )
                                  }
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

                    {focus?.completed && !historyOpen && (
                      <div className="panel28 mb-3">{renderRow(focus)}</div>
                    )}
                    {linking && picking && (
                      <LinkTasks
                        tasks={selection}
                        goals={goals}
                        close={cancelLink}
                        pickMore={() => showLink(false)}
                      />
                    )}
                    {picking && (
                      <div className="batch28">
                        <span>
                          {ru ? "Выбрано задач" : "Selected tasks"} · {selection.length}
                        </span>
                        <Button disabled={offline} onClick={() => showLink(true)}>
                          {ru ? "Связать с целью" : "Link to goal"}
                        </Button>
                        <Button variant="ghost" onClick={cancelLink}>
                          {t("common.cancel")}
                        </Button>
                      </div>
                    )}
                    <div className="panel28">
                      <div className="tr28 cols28">
                        <span />
                        <span>{ru ? "Задача" : "Task"}</span>
                        <span>{ru ? "Категория" : "Category"}</span>
                        <span>{ru ? "Цель" : "Goal"}</span>
                        {dates && <span>{ru ? "Дата" : "Date"}</span>}
                      </div>
                      {!visible.length && (
                        <p className="empty29">
                          {query ? (ru ? "Задач не найдено" : "No matches") : t("tasks.noActiveTasks")}
                        </p>
                      )}
                      {deadlineGroups.map(group => {
                        if (!groups[group].length) return null
                        const sortable = group === "undated"
                        return (
                          <section
                            key={group}
                            data-task-deadline-group={group}
                            className={dates ? "dategroup29" : undefined}
                          >
                            {dates && (
                              <h3>
                                {group === "upcoming"
                                  ? ru
                                    ? "Завтра"
                                    : "Tomorrow"
                                  : group === "later" && ru
                                    ? "Далее"
                                    : t(`tasks.group.${group}`)}
                              </h3>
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
                    </div>
                    {pages > 1 && (
                      <Pager
                        page={current}
                        pageCount={pages}
                        onPageChange={p => {
                          clearFocus()
                          go(p)
                        }}
                        label={t("tasks.title")}
                      />
                    )}
                    {archived > 0 && (
                      <section className="space-y-2 pt-1">
                        <button
                          className="archive28"
                          data-task-history
                          aria-expanded={historyOpen}
                          onClick={() => {
                            flip(1)
                            clearFocus()
                            setHistoryOpen(!historyOpen)
                          }}
                        >
                          <CheckCheck />
                          {ru ? "Выполненные" : "Completed"} ({archived})
                          {historyOpen ? <ChevronDown /> : <ChevronRight />}
                        </button>
                        {historyOpen && (
                          <TaskHistory
                            linked
                            revision={requestPlanner ? undefined : goals.map(g => g.updatedAt).join(",")}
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
      </div>
    </div>
  )
}
