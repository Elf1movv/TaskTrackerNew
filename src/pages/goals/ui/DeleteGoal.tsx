import { useState } from "react"
import { useGoals, goalTasks, type Goal } from "@/entities/goal"
import { useTasks } from "@/entities/task"
import { collectionOwner } from "@/shared/lib/storage"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog"

export function DeleteGoal({ goal, close }: { goal: Goal; close: () => void }) {
  const { language } = useLanguage(),
    ru = language === "ru"
  const { refresh } = useGoals(),
    { refreshTasks } = useTasks()
  const rows = goalTasks(goal).flatMap(r => [r, ...r.children])
  const [keep, set] = useState(rows.map(r => r.id))
  const [busy, wait] = useState(false),
    [error, fail] = useState(false)
  async function remove() {
    wait(true)
    try {
      const owner = collectionOwner()
      if (!owner) throw Error()
      const res = await fetch(import.meta.env.VITE_API_URL + "/goals/" + goal.id + "/detach", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-Collection-Owner": owner },
        body: JSON.stringify({ expectedUpdatedAt: goal.updatedAt, keep }),
        signal: AbortSignal.timeout(10000),
      })
      if (!res.ok) throw Error()
      await Promise.all([refresh(), refreshTasks()])
      close()
    } catch {
      fail(true)
      wait(false)
    }
  }
  return (
    <Dialog open onOpenChange={v => !busy && !v && close()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {ru ? "Удалить цель?" : "Delete goal?"} {goal.title}
          </DialogTitle>
        </DialogHeader>
        {rows.length > 0 && (
          <>
            <p>
              {ru
                ? "Отмеченные задачи и подзадачи останутся как отдельные задачи. Остальные будут удалены."
                : "Checked items will remain as standalone tasks. The rest will be deleted."}
            </p>
            <label>
              <input
                disabled={busy}
                type="checkbox"
                checked={!keep.length}
                onChange={e => set(e.target.checked ? [] : rows.map(r => r.id))}
              />{" "}
              {ru ? "Удалить все задачи вместе с целью" : "Delete all tasks with goal"}
            </label>
            <div className="grid gap-2 max-h-[35vh] overflow-auto">
              {rows.map(r => (
                <label key={r.id} className={"children" in r ? "" : "pl-5"}>
                  <input
                    disabled={busy}
                    type="checkbox"
                    checked={keep.includes(r.id)}
                    onChange={e => set(e.target.checked ? [...keep, r.id] : keep.filter(id => id !== r.id))}
                  />{" "}
                  {r.title}
                </label>
              ))}
            </div>
          </>
        )}
        {error && (
          <p role="alert">
            {ru ? "Проверьте соединение и обновите список." : "Check connection and reload."}
          </p>
        )}
        <Button disabled={busy} onClick={() => void remove()}>
          {ru ? "Удалить цель" : "Delete goal"}
        </Button>
      </DialogContent>
    </Dialog>
  )
}
