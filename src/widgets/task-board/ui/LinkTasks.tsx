import { useState } from "react"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { GoalForm } from "@/features/goal-form"
import type { Goal } from "@/entities/goal"
import type { Task } from "@/entities/task"
import { collectionOwner, useCompletions } from "@/shared/lib/storage"
import { useLanguage } from "@/shared/lib/i18n"
import { Dialog, DialogContent, DialogTitle, DialogHeader } from "@/shared/ui/dialog"
import { Button } from "@/shared/ui/button"
import { useIsMobile } from "@/shared/ui/use-mobile"

export function LinkTasks({
  tasks,
  goals,
  close,
  pickMore,
}: {
  tasks: Task[]
  goals: Goal[]
  close: () => void
  pickMore: () => void
}) {
  const { language, t } = useLanguage(),
    ru = language === "ru"
  const [id, choose] = useState(goals[0]?.id ?? "")
  const goal = goals.find(g => g.id === id)
  const [busy, wait] = useState(false)
  const navigate = useNavigate()
  const mobile = useIsMobile()
  const queue = useCompletions()
  async function submit(destination: Partial<Goal>) {
    const owner = collectionOwner()
    if (!owner || busy) return false
    if (tasks.some(task => queue?.rows.some(row => row.kind === "task" && row.id === task.id))) {
      toast.error(ru ? "Дождитесь синхронизации задач" : "Wait for tasks to sync")
      return false
    }
    wait(true)
    try {
      const response = await fetch(import.meta.env.VITE_API_URL + "/goals/link", {
        method: "POST",
        headers: { "X-Collection-Owner": owner, "Content-Type": "application/json" },
        body: JSON.stringify({ destination, tasks: tasks.map(({ id, updatedAt }) => ({ id, updatedAt })) }),
        signal: AbortSignal.timeout(15000),
      })
      if (!response.ok) throw Error()
      const result = await response.json()
      close()
      void navigate("/goals?goal=" + encodeURIComponent(result.id))
      return true
    } catch {
      toast.error(
        ru
          ? "Не удалось связать задачи. Обновите список и проверьте выбор."
          : "Could not link tasks. Refresh and check your selection.",
      )
      return false
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog open onOpenChange={v => !v && !busy && close()}>
      <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {ru ? "Связать с целью" : "Link to goal"} ({tasks.length})
          </DialogTitle>
        </DialogHeader>
        <Button variant="outline" onClick={pickMore} disabled={busy}>
          {ru ? "Выбрать ещё задачи" : "Select more tasks"}
        </Button>
        <ul className="max-h-28 overflow-auto text-sm">
          {tasks.map(task => (
            <li key={task.id} className="break-words">
              {task.title} · {task.category}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">
          {ru
            ? "Задачи перейдут в выбранную цель и получат её категорию. Они останутся в общем списке."
            : "Tasks will inherit the goal category and remain in the task list."}
        </p>
        <select
          className="w-full rounded-md border bg-background p-2"
          aria-label={t("goals.title")}
          value={id}
          onChange={e => choose(e.target.value)}
          disabled={busy}
        >
          <option value="">{ru ? "Создать новую цель" : "Create new goal"}</option>
          {goals.map(g => (
            <option key={g.id} value={g.id}>
              {g.title} · {g.category || t("tasks.noCategory")}
            </option>
          ))}
        </select>
        {id ? (
          <Button
            disabled={!goal || busy}
            onClick={() => goal && void submit({ id: goal.id, updatedAt: goal.updatedAt })}
          >
            {ru ? "Связать" : "Link tasks"}
          </Button>
        ) : (
          <GoalForm mobile={mobile} onCreate={submit} onDone={close} />
        )}
      </DialogContent>
    </Dialog>
  )
}
