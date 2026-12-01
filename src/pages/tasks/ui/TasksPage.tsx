import { useSearchParams } from "react-router"
import { useTasks } from "@/entities/task"
import { TaskForm } from "@/features/task-form"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { TaskBoard } from "@/widgets/task-board"
import { TasksProvider, useTasksContext } from "../connectors"
import { MobileTasksPage } from "./MobileTasksPage"

function TasksPageContent() {
  const { tasks } = useTasks()
  const { t } = useLanguage()
  const [params, setParams] = useSearchParams()
  const focused = tasks.find(task => task.id === params.get("task"))
  const close = () =>
    setParams(
      previous => {
        previous.delete("task")
        return previous
      },
      { replace: true },
    )
  const {
    allTasks,
    activeTasks,
    completedPage,
    completedCount,
    categoryFilter,
    setCategoryFilter,
    page,
    pageCount,
    setPage,
  } = useTasksContext()

  return (
    <div className="px-6 pt-3 pb-6 md:px-10 md:pt-0 md:pb-10 max-w-3xl mx-auto">
      <Dialog open={!!focused} onOpenChange={open => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("tasks.title")}</DialogTitle>
          </DialogHeader>
          {focused && <TaskForm key={focused.id} task={focused} embedded onDone={close} />}
        </DialogContent>
      </Dialog>
      <TaskBoard
        allTasks={allTasks}
        activeTasks={activeTasks}
        completedPage={completedPage}
        completedCount={completedCount}
        categoryFilter={categoryFilter}
        onCategoryFilterChange={setCategoryFilter}
        page={page}
        pageCount={pageCount}
        onPageChange={setPage}
      />
    </div>
  )
}

export function TasksPage() {
  const mobile = useIsMobile()
  if (mobile) return <MobileTasksPage />
  return (
    <TasksProvider>
      <TasksPageContent />
    </TasksProvider>
  )
}
