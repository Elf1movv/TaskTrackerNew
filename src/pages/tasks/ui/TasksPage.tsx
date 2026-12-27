import { lazy, Suspense, useEffect, useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { useCategories, type Category } from "@/entities/category"
import { useTasks } from "@/entities/task"
import { TaskForm } from "@/features/task-form"
import { useLanguage } from "@/shared/lib/i18n"
import { checkConnection, useIsOffline } from "@/shared/lib/pwa"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { DueFilterNotice } from "@/shared/ui/due-filter-notice"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { TaskBoard } from "@/widgets/task-board"
import { TasksProvider, useTasksContext } from "../connectors"
import { MobileTasksPage } from "./MobileTasksPage"

function DesktopTaskList({
  category,
  categoryId,
  onSelectCategory,
  onCategoryDeleted,
}: {
  category?: Category
  categoryId: string
  onSelectCategory: (id: string) => void
  onCategoryDeleted: (id: string) => void
}) {
  const { hasSnapshot, loadFailed, refreshTasks } = useTasks()
  const { hasSnapshot: catalogReady, loadFailed: catalogFailed, refreshCategories } = useCategories()
  const { selectedTasks, activeTasks, completedPage, completedCount, page, pageCount, setPage } =
    useTasksContext()
  const offline = useIsOffline()
  const [retrying, setRetrying] = useState(false)
  const wasOffline = useRef(offline)

  useEffect(() => {
    const restored = wasOffline.current && !offline
    wasOffline.current = offline
    if (restored && !retrying) {
      if (loadFailed || !hasSnapshot) void refreshTasks().catch(() => undefined)
      if (catalogFailed || !catalogReady) void refreshCategories().catch(() => undefined)
    }
  }, [
    offline,
    loadFailed,
    hasSnapshot,
    refreshTasks,
    catalogFailed,
    catalogReady,
    refreshCategories,
    retrying,
  ])

  async function retry() {
    setRetrying(true)
    try {
      if (!offline || (await checkConnection())) {
        await Promise.allSettled([refreshTasks(), refreshCategories()])
      }
    } finally {
      setRetrying(false)
    }
  }

  const status =
    hasSnapshot && (catalogReady || offline || catalogFailed)
      ? "ready"
      : !hasSnapshot && (offline || loadFailed)
        ? "unavailable"
        : "loading"

  return (
    <TaskBoard
      selectedTasks={selectedTasks}
      activeTasks={activeTasks}
      completedPage={completedPage}
      completedCount={completedCount}
      category={category}
      categoryId={categoryId}
      onSelectCategory={onSelectCategory}
      onCategoryDeleted={onCategoryDeleted}
      page={page}
      pageCount={pageCount}
      onPageChange={setPage}
      status={status}
      catalogReady={catalogReady}
      offline={offline}
      retrying={retrying}
      retry={() => void retry()}
    />
  )
}

function DesktopTasksPage() {
  const { tasks } = useTasks()
  const { categories } = useCategories()
  const { t } = useLanguage()
  const [params, setParams] = useSearchParams()
  const [deletedCategory, setDeletedCategory] = useState<string>()
  const categoryId = params.get("category") ?? "all"
  const category = categories.find(item => item.id === categoryId)
  const focused = tasks.find(task => task.id === params.get("task"))
  const dueOnly = params.get("due") === "1"
  const creating = !focused && params.get("new") === "1"

  useEffect(() => {
    if (!deletedCategory || deletedCategory !== categoryId) return
    const next = new URLSearchParams(params)
    next.delete("category")
    setParams(next, { replace: true })
  }, [deletedCategory, categoryId, params, setParams])

  function selectCategory(id: string) {
    if (id === categoryId && !params.has("task")) return
    const next = new URLSearchParams(params)
    next.set("category", id)
    next.delete("task")
    setParams(next)
  }

  function closeFocused() {
    const next = new URLSearchParams(params)
    next.delete("task")
    next.delete("new")
    setParams(next, { replace: true })
  }

  return (
    <>
      <Dialog open={!!focused || creating} onOpenChange={open => !open && closeFocused()}>
        {(focused || creating) && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="[overflow-wrap:anywhere]">
                {focused ? t("tasks.editTitle") : t("tasks.addTask")}
              </DialogTitle>
            </DialogHeader>
            <div>
              <TaskForm
                key={focused?.id ?? "new"}
                task={focused}
                embedded
                confirmedSave
                onDone={closeFocused}
              />
            </div>
          </DialogContent>
        )}
      </Dialog>
      {dueOnly && (
        <div className="px-6 pt-3">
          <DueFilterNotice
            onClear={() => {
              const next = new URLSearchParams(params)
              next.delete("due")
              setParams(next, { replace: true })
            }}
          />
        </div>
      )}
      <TasksProvider categoryName={category?.name ?? null} dueOnly={dueOnly}>
        <DesktopTaskList
          category={category}
          categoryId={categoryId}
          onSelectCategory={selectCategory}
          onCategoryDeleted={setDeletedCategory}
        />
      </TasksProvider>
    </>
  )
}

const Preview =
  import.meta.env.MODE === "development" || import.meta.env.VITE_APP_ENV === "staging"
    ? lazy(() => import("./TasksPreview"))
    : null

const BoardPreview =
  import.meta.env.MODE === "development" || import.meta.env.VITE_APP_ENV === "staging"
    ? lazy(() => import("./BoardPreview"))
    : null

export function TasksPage() {
  const mobile = useIsMobile()
  const [params, setParams] = useSearchParams()
  if (BoardPreview && params.get("preview") === "30") {
    return (
      <Suspense fallback={<div role="status">…</div>}>
        <BoardPreview exit={() => setParams({}, { replace: true })} />
      </Suspense>
    )
  }
  if (Preview && params.get("preview") === "27") {
    return (
      <Suspense fallback={<div role="status">…</div>}>
        <Preview exit={() => setParams({}, { replace: true })} />
      </Suspense>
    )
  }
  return (
    <>
      {Preview && (
        <Link className="block px-4 py-2 text-sm text-primary hover:underline" to="?preview=30">
          Открыть макет 30 · Демо-данные
        </Link>
      )}
      {mobile ? <MobileTasksPage /> : <DesktopTasksPage />}
    </>
  )
}
