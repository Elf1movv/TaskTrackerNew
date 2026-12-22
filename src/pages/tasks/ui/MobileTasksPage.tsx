import { useLayoutEffect, useRef, useState } from "react"
import { useLocation, useNavigate, useSearchParams } from "react-router"
import { DueFilterNotice } from "@/shared/ui/due-filter-notice"
import {
  CheckSquare2,
  ChevronDown,
  ChevronLeft,
  Ellipsis,
  FolderInput,
  Layers,
  Pencil,
  Plus,
  Settings,
  Trash2,
} from "lucide-react"
import { useCategories, type Category } from "@/entities/category"
import {
  deadlineGroups,
  groupTaskDeadlines,
  TaskHistory,
  isCompletedToday,
  PRIORITY_COLORS,
  useTasks,
  type Task,
} from "@/entities/task"
import { CategoryChips } from "@/features/category/manage-categories"
import { AddToMatrixButton } from "@/entities/matrix"
import { TaskForm } from "@/features/task-form"
import { TaskToggleCheckbox } from "@/features/toggle-task"
import { useLocalDay } from "@/shared/lib/date"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import { useCompletions, usePendingCreation, type DeleteTarget } from "@/shared/lib/storage"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import { Pager } from "@/shared/ui/pager"
import { PointerSortHandle, PointerSortList, sortRowClass } from "@/shared/ui/pointer-sort-list"
import { Sheet, SheetContent, SheetTitle } from "@/shared/ui/sheet"
import { TasksProvider, useTasksContext } from "../connectors"

const sheetClass =
  "mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] data-[state=open]:duration-200 data-[state=closed]:duration-150 motion-reduce:animate-none"
const confirmClass =
  "top-auto bottom-0 left-0 max-w-none sm:max-w-none translate-x-0 translate-y-0 rounded-t-2xl rounded-b-none pb-[max(1.25rem,env(safe-area-inset-bottom))] data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 [&_[data-slot=alert-dialog-header]]:text-left [&_[data-slot=alert-dialog-footer]]:grid [&_[data-slot=alert-dialog-footer]]:grid-cols-2"

type Surface = { kind: "new" | "categories" } | { kind: "view" | "menu" | "edit" | "changeCategory"; id: string } | { kind: "delete"; id: string; target: DeleteTarget }

function MobileTasksContent({
  category,
  inside,
  onOpen,
  onBack,
  focusedId,
  startNew,
  onCloseFocused,
}: {
  category?: Category
  inside: boolean
  onOpen: (id: string) => void
  onBack: () => void
  focusedId: string | null
  startNew: boolean
  onCloseFocused: () => void
}) {
  const { t, language } = useLanguage()
  const { categories } = useCategories()
  const { isLoaded, reorderTasks, toggleTask, deleteTask, omittedCount } = useTasks()
  const { allTasks, selectedTasks, activeTasks, completedPage, completedCount, page, pageCount, setPage } =
    useTasksContext()
  const day = useLocalDay()
  const groupOf = groupTaskDeadlines(activeTasks, new Date(day + "T12:00:00"))
  const offline = useIsOffline()
  const [surface, setSurface] = useState<Surface | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const focused = allTasks.find(task => task.id === focusedId)
  const current =
    surface ??
    (focused
      ? ({ kind: "edit", id: focused.id } as const)
      : startNew
        ? ({ kind: "new" } as const)
        : null)
  const currentTask = current && "id" in current ? allTasks.find(task => task.id === current.id) : undefined
  const queue = useCompletions()
  const pending = usePendingCreation(currentTask?.id)
  const dialogTitle = useRef<HTMLHeadingElement>(null)
  const dialogOpen = Boolean(
    current &&
    (current.kind === "new" || current.kind === "categories" || (currentTask && current.kind !== "delete")),
  )

  function close() {
    setSurface(null)
    if (focusedId || startNew) onCloseFocused()
  }

  function renderMetadata(task: Task) {
    const tag = categories.find(item => item.name === task.category)
    return (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-meta text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span
            className="size-1.5 shrink-0 rounded-full bg-muted-foreground"
            style={tag ? { background: tag.color } : undefined}
            aria-hidden="true"
          />
          {task.category || t("tasks.noCategory")}
        </span>
        {task.completed ? (
          <span>
            {t("tasks.doneOn", { date: formatDay(new Date(task.completedAt ?? task.updatedAt), language) })}
          </span>
        ) : (
          <>
            <span className={task.dueDate && task.dueDate < day ? "text-destructive" : undefined}>
              {task.dueDate === day
                ? t("tasks.group.today")
                : task.dueDate
                  ? formatDay(task.dueDate, language)
                  : t("tasks.group.undated")}
            </span>
            <span className="font-semibold" style={{ color: PRIORITY_COLORS[task.priority] }}>
              {t(`taskForm.${task.priority}`)}
            </span>
          </>
        )}
      </span>
    )
  }

  function renderTask(task: Task, sortable: boolean) {
    const blocked = !!queue?.rows.some(row => row.kind === "task" && row.id === task.id)
    return (
      <div
        key={task.id}
        data-task-id={task.id}
        data-sort-row={sortable && !blocked ? task.id : undefined}
        data-sort-title={sortable ? task.title : undefined}
        className={
          sortRowClass + " flex min-h-14 min-w-0 items-center border-b border-border last:border-b-0"
        }
      >
        {sortable && <PointerSortHandle label={t("tasks.move") + " · " + task.title} disabled={blocked} />}
        <TaskToggleCheckbox
          taskId={task.id}
          completed={task.completed}
          size={19}
          className="grid min-h-11 w-9 place-items-center"

        />
        <button
          type="button"
          className="grid min-h-11 min-w-0 flex-1 gap-0.5 py-2.5 pr-1 text-left"
          onClick={() => setSurface({ kind: "view", id: task.id })}
        >
          <span
            className={
              "text-sm font-bold leading-snug [overflow-wrap:anywhere] " +
              (task.completed ? "text-tertiary line-through" : "")
            }
          >
            {task.title}
          </span>
          {renderMetadata(task)}
        </button>
        <Button
          type="button"
          variant="ghost"
          className="size-11 shrink-0 px-0"
          aria-label={t("tasks.actions") + " · " + task.title}
          onClick={() => setSurface({ kind: "menu", id: task.id })}
        >
          <Ellipsis size={17} />
        </Button>
      </div>
    )
  }

  function renderTile(tag?: Category) {
    const id = tag?.id ?? "all"
    const tasks = (tag ? allTasks.filter(task => task.category === tag.name) : allTasks).filter(
      task => !task.completed,
    )
    const overdue = tasks.filter(task => task.dueDate && task.dueDate < day).length
    return (
      <button
        key={id}
        type="button"
        data-task-category={id}
        onClick={() => onOpen(id)}
        className={
          "grid min-w-0 gap-2 rounded-xl border border-border bg-card p-3 text-left " +
          (tag ? "min-h-24" : "col-span-2 min-h-20")
        }
      >
        <span className="flex items-start justify-between gap-2">
          <span className="font-bold [overflow-wrap:anywhere]">{tag?.name ?? t("tasks.allTasks")}</span>
          {tag ? (
            <span
              className="mt-1 size-2 shrink-0 rounded-full"
              aria-hidden="true"
              style={{ backgroundColor: tag.color }}
            />
          ) : (
            <Layers size={17} className="shrink-0 text-muted-foreground" />
          )}
        </span>
        <span className="flex flex-wrap gap-x-2 gap-y-1 text-meta text-muted-foreground">
          <span>{t("tasks.categoryActive", { count: tasks.length })}</span>
          {overdue > 0 && (
            <span className="text-destructive">{t("tasks.categoryOverdue", { count: overdue })}</span>
          )}
        </span>
      </button>
    )
  }

  const addButton = (
    <Button
      type="button"
      data-task-add
      aria-label={t("tasks.addTask")}
      className="min-h-11 shrink-0"
      onClick={() => setSurface({ kind: "new" })}
    >
      <Plus size={17} />
      {t("tasks.shortAdd")}
    </Button>
  )
  return (
    <div
      data-mobile-tasks={inside ? "category" : "directory"}
      className="mx-auto max-w-lg space-y-3 px-3 py-3"
    >
      {inside && (
        <Button
          type="button"
          data-tasks-back
          variant="ghost"
          className="min-h-11 px-1 text-muted-foreground"
          onClick={onBack}
        >
          <ChevronLeft size={17} />
          {t("tasks.categoryDirectory")}
        </Button>
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h1 className="flex items-center gap-2 text-page-sm [overflow-wrap:anywhere]">
            {inside ? (category?.name ?? t("tasks.allTasks")) : t("tasks.title")}
            {inside && category && (
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ background: category.color }}
                aria-hidden="true"
              />
            )}
          </h1>
          <p className="text-meta text-muted-foreground">
            {t("tasks.remainingDone", {
              remaining: selectedTasks.filter(task => !task.completed).length,
              done: !completedCount ? 0 : selectedTasks.filter(task => task.completed && isCompletedToday(task)).length + (omittedCount?.(category?.name, day) ?? 0),
            })}
          </p>
        </div>
        {addButton}
      </div>
      {!isLoaded && !offline ? (
        <div
          role="status"
          className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground"
        >
          {t("tasks.loading")}
        </div>
      ) : !inside ? (
        <div className="grid grid-cols-2 gap-2">
          {renderTile()}
          {categories.map(renderTile)}
          <Button
            type="button"
            variant="outline"
            className="min-h-16 whitespace-normal text-left"
            disabled={offline}
            onClick={() => setSurface({ kind: "categories" })}
          >
            <Settings size={16} />
            {t("tasks.manageCategories")}
          </Button>
        </div>
      ) : (
        <>
          {activeTasks.length === 0 && (
            <div className="grid justify-items-center gap-3 rounded-xl border border-border bg-card p-6 text-center">
              <CheckSquare2 size={22} className="text-primary" />
              <p className="font-bold">{t("tasks.noActiveTasks")}</p>
              {addButton}
            </div>
          )}
          {deadlineGroups.map(group => {
            const tasks = groupOf[group]
            if (!tasks.length) return null
            const container = "rounded-xl border border-border bg-card"
            const sortable = group === "undated"
            return (
              <section
                key={group}
                data-task-deadline-group={group}
                className={
                  "space-y-1.5 border-l-2 pl-2 " +
                  (group === "overdue"
                    ? "border-destructive"
                    : group === "today"
                      ? "border-primary"
                      : "border-border")
                }
              >
                <h2 className="flex items-center justify-between text-meta font-bold text-muted-foreground">
                  {t(`tasks.group.${group}`)}
                  <span className="tabular-nums">{tasks.length}</span>
                </h2>
                {sortable ? (
                  <PointerSortList className={container} onMove={(from, to) => reorderTasks(from, to, category?.name)}>
                    {tasks.map(task => renderTask(task, true))}
                  </PointerSortList>
                ) : (
                  <div className={container}>{tasks.map(task => renderTask(task, false))}</div>
                )}
              </section>
            )
          })}
          {completedCount > 0 && (
            <div className="space-y-2">
              <Button
                type="button"
                variant="outline"
                data-task-history
                aria-expanded={showHistory}
                className="min-h-11 w-full justify-between"
                onClick={() => setShowHistory(open => !open)}
              >
                {t("tasks.completedSection", { count: completedCount })}
                <ChevronDown size={16} className={showHistory ? "rotate-180" : undefined} />
              </Button>
              {showHistory && (
                <TaskHistory page={page} category={category?.name ?? null}>
                  <div className="rounded-xl border border-border bg-card">
                    {completedPage.map(task => renderTask(task, false))}
                  </div>
                  <Pager
                    page={page}
                    pageCount={pageCount}
                    onPageChange={setPage}
                    label={t("tasks.status.done")}
                  />
                </TaskHistory>
              )}
            </div>
          )}
        </>
      )}
      <Sheet
        open={dialogOpen}
        onOpenChange={open => {
          if (!open) close()
        }}
      >
        {dialogOpen && current && (
          <SheetContent
            side="center"
            aria-describedby={undefined}
            className={sheetClass}
            onOpenAutoFocus={event => {
              if (current.kind === "new" || current.kind === "edit") return
              event.preventDefault()
              dialogTitle.current?.focus()
            }}
          >
            <SheetTitle tabIndex={-1} ref={dialogTitle} className="pr-7 text-lg [overflow-wrap:anywhere]">
              {current.kind === "new"
                ? t("tasks.newTitle")
                : current.kind === "categories"
                  ? t("tasks.manageCategories")
                  : current.kind === "edit"
                    ? t("tasks.editTitle")
                    : current.kind === "changeCategory"
                      ? t("tasks.changeCategory")
                      : currentTask?.title}
            </SheetTitle>
            {current.kind === "categories" ? (
              <CategoryChips value="all" onChange={() => undefined} manageOnly />
            ) : current.kind === "new" || current.kind === "edit" || current.kind === "changeCategory" ? (
              <TaskForm
                key={currentTask?.id ?? "new:" + (category?.name ?? "")}
                task={currentTask}
                categoryOnly={current.kind === "changeCategory"}
                lockedCategory={category?.name}
                embedded
                confirmedSave
                onDone={close}
              />
            ) : (
              currentTask && (
                <div className="grid gap-2">
                  {current.kind === "view" && (
                    <>
                      {renderMetadata(currentTask)}
                      {currentTask.description && (
                        <p className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">
                          {currentTask.description}
                        </p>
                      )}
                    </>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setSurface({ kind: "edit", id: currentTask.id })}
                  >
                    <Pencil size={15} />
                    {t("tasks.edit")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setSurface({ kind: "changeCategory", id: currentTask.id })}
                  >
                    <FolderInput size={15} />
                    {t("tasks.changeCategory")}
                  </Button>
                  <AddToMatrixButton
                    kind="task"
                    id={currentTask.id}
                    completed={currentTask.completed}
                    mobile
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={offline}
                    onClick={() => {
                      toggleTask(currentTask.id)
                      close()
                    }}
                  >
                    {t(currentTask.completed ? "tasks.reopen" : "tasks.complete")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive"
                    disabled={pending}
                    onClick={() => setSurface({ kind: "delete", id: currentTask.id, target: currentTask })}
                  >
                    <Trash2 size={15} />
                    {t("tasks.delete")}
                  </Button>
                </div>
              )
            )}
          </SheetContent>
        )}
      </Sheet>
      {current?.kind === "delete" && currentTask && (
        <ConfirmAction
          open
          onOpenChange={open => {
            if (!open) close()
          }}
          title={t("delete.taskTitle")}
          description={t("delete.taskBody", { title: current.target.title })}
          contentClassName={confirmClass}
          onConfirm={() => {
            if (queue) void queue.deleteQueued("task", current.target)
            else void deleteTask(currentTask.id)
          }}
        />
      )}
    </div>
  )
}

export function MobileTasksPage() {
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { categories } = useCategories()
  const root = useRef<HTMLDivElement>(null)
  const directoryOffset = useRef(0)
  const categoryId = params.get("category")
  const dueOnly = params.get("due") === "1"
  const category = categories.find(item => item.id === categoryId)
  const inside = categoryId === "all" || !!category

  useLayoutEffect(() => {
    const scroll = root.current?.closest("main")
    if (scroll) scroll.scrollTop = inside ? 0 : directoryOffset.current
  }, [inside, categoryId])

  function openCategory(id: string) {
    directoryOffset.current = root.current?.closest("main")?.scrollTop ?? 0
    setParams({ category: id }, { state: { fromTaskDirectory: true } })
  }

  function backToCategories() {
    if (location.state?.fromTaskDirectory === true) void navigate(-1)
    else setParams({}, { replace: true })
  }

  function closeFocused() {
    const next = new URLSearchParams(params)
    next.delete("task")
    next.delete("new")
    setParams(next, { replace: true, state: location.state })
  }

  return (
    <div ref={root}>
      {dueOnly && (
        <div className="mx-auto max-w-lg px-3 pt-3">
          <DueFilterNotice
            onClear={() => {
              const next = new URLSearchParams(params)
              next.delete("due")
              setParams(next, { replace: true, state: location.state })
            }}
          />
        </div>
      )}
      <TasksProvider categoryName={category?.name ?? null} dueOnly={dueOnly}>
        <MobileTasksContent
          key={inside ? categoryId : "directory"}
          category={category}
          inside={inside}
          onOpen={openCategory}
          onBack={backToCategories}
          focusedId={params.get("task")}
          startNew={params.get("new") === "1"}
          onCloseFocused={closeFocused}
        />
      </TasksProvider>
    </div>
  )
}
