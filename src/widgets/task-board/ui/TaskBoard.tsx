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
import { TaskHistory, deadlineGroups, groupTaskDeadlines, isCompletedToday, useTasks, type Task } from "@/entities/task"
import { CategoryChips } from "@/features/category/manage-categories"
import { DeleteTaskButton } from "@/features/delete-task"
import { TaskForm } from "@/features/task-form"
import { useLocalDay } from "@/shared/lib/date"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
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
  completedPage,
  completedCount,
  category,
  categoryId,
  onSelectCategory,
  onCategoryDeleted,
  page,
  pageCount,
  onPageChange,
  status,
  catalogReady,
  offline,
  retrying,
  retry,
}: {
  selectedTasks: Task[]
  activeTasks: Task[]
  completedPage: Task[]
  completedCount: number
  category?: Category
  categoryId: string
  onSelectCategory: (id: string) => void
  onCategoryDeleted: (id: string) => void
  page: number
  pageCount: number
  onPageChange: (page: number) => void
  status: "loading" | "unavailable" | "ready"
  catalogReady: boolean
  offline: boolean
  retrying: boolean
  retry: () => void
}) {
  const { t, language } = useLanguage()
  const { categories } = useCategories()
  const { tasks, reorderTasks, omittedCount } = useTasks()
  const day = useLocalDay()
  const [surface, setSurface] = useState<Surface | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [previousCategory, setPreviousCategory] = useState(categoryId)
  if (previousCategory !== categoryId) {
    setPreviousCategory(categoryId)
    setSurface(null)
    setHistoryOpen(false)
  }
  const groups = groupTaskDeadlines(activeTasks, new Date(day + "T12:00:00"))
  const editing = surface?.kind === "task" ? tasks.find(task => task.id === surface.id) : undefined
  const counts = new Map<string, number>()
  let totalActive = 0
  for (const task of tasks) {
    if (task.completed) continue
    counts.set(task.category, (counts.get(task.category) ?? 0) + 1)
    totalActive++
  }
  const selected = category?.id ?? "all"
  const add = () => setSurface(surface?.kind === "new" ? null : { kind: "new" })
  const close = () => setSurface(null)
  const addButton = (empty = false) => (
    <Button
      type="button"
      data-task-add
      variant={empty ? "outline" : "default"}
      className={empty ? undefined : "h-11 shrink-0 gap-2 px-4 shadow-raised"}
      disabled={offline || status !== "ready" || !catalogReady}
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
        onClick={() => onSelectCategory(id)}
        className="flex min-h-9 min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-meta font-semibold hover:bg-fill aria-pressed:bg-primary-soft aria-pressed:text-primary"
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
    return (
      <TaskRow
        key={task.id}
        task={task}
        showCategory={!category}
        sortable={sortable}
        readOnly={offline}
        onOpen={() => setSurface({ kind: "task", id: task.id })}
      />
    )
  }

  return (
    <div data-desktop-tasks className="mx-auto max-w-6xl px-5 pt-4 pb-10 lg:px-8">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="[overflow-wrap:anywhere]">{category?.name ?? t("tasks.title")}</h1>
          {status === "ready" && (
            <p data-task-counts aria-live="polite" className="text-sm text-muted-foreground">
              {t("tasks.desktopCounts", {
                remaining: activeTasks.length,
                done: !completedCount ? 0 : selectedTasks.filter(task => task.completed && isCompletedToday(task)).length + (omittedCount?.(category?.name, day) ?? 0),
              })}
            </p>
          )}
        </div>
        {addButton()}
      </header>

      {status === "unavailable" ? (
        <div role="status" className={card + " grid justify-items-center gap-3 px-5 py-10 text-center"}>
          <WifiOff size={23} className="text-muted-foreground" aria-hidden />
          <h2 className="text-title font-bold">{t("tasks.unavailable")}</h2>
          {offline && <p className="text-sm text-muted-foreground">{t("tasks.offlineHint")}</p>}
          <Button type="button" variant="outline" onClick={retry} disabled={retrying}>
            {t(retrying ? "tasks.loading" : "offline.retry")}
          </Button>
        </div>
      ) : (
        <div className="grid items-start gap-4 grid-cols-[minmax(8.5rem,10rem)_minmax(0,1fr)] lg:grid-cols-[minmax(11.5rem,14rem)_minmax(0,1fr)]">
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
              <aside aria-labelledby="desktop-task-catalog" className={card + " grid gap-0.5 p-2.5"}>
                <div className="flex min-w-0 items-center justify-between gap-1 px-1 pb-1.5">
                  <h2 id="desktop-task-catalog" className="text-sm font-bold">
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
                    <TaskForm
                      key={category?.name ?? "new"}
                      lockedCategory={category?.name}
                      embedded
                      confirmedSave
                      readOnly={offline}
                      onDone={close}
                    />
                  </section>
                )}
                {editing && (
                  <section className={card + " space-y-3 p-4"} data-task-editor>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-title font-bold [overflow-wrap:anywhere]">
                        {offline ? editing.title : t("tasks.editTitle")}
                      </h2>
                      {offline ? (
                        <Button type="button" size="sm" variant="ghost" onClick={close}>
                          {t("tasks.closePanel")}
                        </Button>
                      ) : (
                        <DeleteTaskButton
                          taskId={editing.id}
                          taskTitle={editing.title}
                          className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-error-bg hover:text-destructive"
                        />
                      )}
                    </div>
                    {offline && editing.dueDate && (
                      <p className="text-sm text-muted-foreground">
                        {t("tasks.date.label")}
                        {": "}
                        {formatDay(editing.dueDate, language)}
                      </p>
                    )}
                    {offline && editing.description && (
                      <p className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">
                        {editing.description}
                      </p>
                    )}
                    <div hidden={offline}>
                      <TaskForm
                        key={editing.id}
                        task={editing}
                        embedded
                        confirmedSave
                        readOnly={offline}
                        onDone={close}
                      />
                    </div>
                  </section>
                )}

                {activeTasks.length === 0 && (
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
                    {!offline && surface?.kind !== "new" && addButton(true)}
                  </section>
                )}
                {deadlineGroups.map(group => {
                  if (!groups[group].length) return null
                  const Icon = groupIcon[group]
                  const sortable = group === "undated" && !offline
                  return (
                    <section key={group} data-task-deadline-group={group} className={card}>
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
                        {t(`tasks.group.${group}`)}
                        <span className="ml-auto tabular-nums">{groups[group].length}</span>
                      </h2>
                      {sortable ? (
                        <PointerSortList onMove={reorderTasks}>
                          {groups[group].map(task => renderRow(task, true))}
                        </PointerSortList>
                      ) : (
                        <div>{groups[group].map(task => renderRow(task))}</div>
                      )}
                    </section>
                  )
                })}
                {completedCount > 0 && (
                  <section className="space-y-2 pt-1">
                    <Button
                      type="button"
                      data-task-history
                      variant="ghost"
                      aria-expanded={historyOpen}
                      className="h-9 gap-1.5 px-1.5 text-sm font-bold text-muted-foreground"
                      onClick={() => setHistoryOpen(open => !open)}
                    >
                      <ChevronDown size={16} aria-hidden className={historyOpen ? "rotate-180" : undefined} />
                      {t("tasks.completedSection", { count: completedCount })}
                    </Button>
                    {historyOpen && (
                      <TaskHistory page={page} category={category?.name ?? null}>
                        <div className={card} data-task-history-list>
                          {completedPage.map(task => renderRow(task))}
                        </div>
                        <Pager
                          page={page}
                          pageCount={pageCount}
                          onPageChange={onPageChange}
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
