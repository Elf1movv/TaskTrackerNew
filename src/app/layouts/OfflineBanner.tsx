import { useState } from "react"
import { OfflineInfo } from "@/shared/ui/offline-info"
import { WifiOff } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { checkConnection, useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog"
import { useCompletions, type Schedule } from "@/shared/lib/storage"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import { useHabits } from "@/entities/habit"
import { useTasks } from "@/entities/task"

export function OfflineBanner({ partialTasks = false }: { partialTasks?: boolean }) {
  const { t } = useLanguage()
  const describeSchedule = (raw: Schedule) => [
    raw.onHold ? t("plans.hold") : raw.date,
    raw.time ? [raw.time, raw.endTime].filter(Boolean).join("–") : !raw.onHold && t("plans.untimed"),
    t("offline.planMinutes", { count: raw.durationMinutes }),
  ].filter(Boolean).join(" · ")
  const offline = useIsOffline()
  const [retry, setRetry] = useState<"checking" | "failed" | "online" | null>(null)
  const queue = useCompletions()
  const { tasks } = useTasks()
  const { habits } = useHabits()
  const rows = queue?.rows ?? []
  const issue = rows.find(row => row.issue)
  if (!offline && !rows.length && !queue?.unavailable) return null
  const changed = issue?.deletion?.current
  const orderNames = new Map(issue?.orderReview?.map(entry => [entry.id, entry.title]))
  const orderTitle = issue?.order && (issue.kind === "task"
    ? [t("offline.orderTask"), issue.order.category].filter(Boolean).join(" · ")
    : t(issue.order.archived ? "offline.orderArchive" : "offline.orderNote"))
  const field = issue?.review?.conflicts[0]
  const labels = {
    title: "offline.title", description: "offline.description", priority: "taskForm.priority",
    completed: "offline.done", schedule: "offline.planSchedule",
    category: "taskForm.category", dueDate: "tasks.date.label",
  } as const
  const item = issue && (issue.kind === "task" ? tasks : habits).find(item => item.id === issue.id)
  return (
    <div
      role="status"
      className="sticky top-[60px] z-20 flex flex-wrap items-center gap-1 border-b border-border bg-card px-2 py-0.5 text-meta font-semibold text-warning md:top-[68px] md:px-6"
    >
      {offline && <WifiOff size={15} aria-hidden className="shrink-0" />}
      <span className="flex-1 min-w-0">
        {retry === "failed" && offline ? t("offline.failed") : offline ? t("offline.short") : retry === "online" ? t("offline.online") : ""}{" "}
        {rows.length > 0 && <><span className={offline ? "sr-only md:not-sr-only" : ""}>{t("offline.pending")}</span> {offline ? `(${rows.length})` : rows.length} </>}
        {queue?.unavailable && t("offline.unavailable")}
        {queue?.sessionLost && t("offline.session")}
      </span>
      {offline && <OfflineInfo>
        {t("offline.marks")}. {t("offline.reminder")} {partialTasks && t("tasks.partial")}
        {rows.length > 0 && <p>{t("offline.pending")} {rows.length}</p>}
      </OfflineInfo>}
      <button
        type="button"
        disabled={retry === "checking"}
        onClick={async () => {
          setRetry("checking")
          const [connected] = await Promise.all([checkConnection(), new Promise(resolve => setTimeout(resolve, 500))])
          setRetry(connected ? "online" : "failed")
          if (connected) queue?.wake()
        }}
        className="-my-1 h-8 shrink-0 rounded-md px-2.5 text-meta font-bold underline-offset-2 hover:underline"
      >
        {t(retry === "checking" ? "offline.checking" : "offline.retry")}
      </button>
      {issue?.order && (
        <div className="w-full break-words">
          {orderTitle} · {issue.orderReview ? t("offline.orderConflict") : t(`offline.${issue.issue!}`)}
          {issue.orderReview ? (
            <Dialog key={issue.operationId}>
              <DialogTrigger asChild>
                <Button size="sm" className="mx-2">{t("offline.orderChoose")}</Button>
              </DialogTrigger>
              <DialogContent className="max-h-[85dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{orderTitle}</DialogTitle>
                  <DialogDescription>{t("offline.orderConflict")}</DialogDescription>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[true, false].map(mine => (
                    <div className="min-w-0 space-y-2" key={String(mine)}>
                      <ol className="max-h-48 list-decimal overflow-auto pl-6 text-sm [overflow-wrap:anywhere]">
                        {(mine ? issue.order!.local : [...orderNames.keys()]).filter(id => orderNames.has(id))
                          .map(id => <li key={id}>{orderNames.get(id)}</li>)}
                      </ol>
                      <Button size="sm" variant="outline" onClick={() => void queue?.resolveOrder(issue, mine)}>
                        {t(mine ? "offline.orderMine" : "offline.orderServer")}
                      </Button>
                    </div>
                  ))}
                </div>
              </DialogContent>
            </Dialog>
          ) : (
            <ConfirmAction title={t("offline.discard")} description={t("offline.discardBody")}
              confirmLabel={t("offline.discard")} onConfirm={() => void queue?.resolveOrder(issue, false)}>
              <button type="button" className="mx-2 underline">{t("offline.discard")}</button>
            </ConfirmAction>
          )}
        </div>
      )}
      {issue && !issue.order && (
        <div className="w-full break-words">
          {t("offline.review")} · {changed ? t("offline.deleteChanged") : t(`offline.${issue.issue!}`)} · {issue.deletion?.title ?? issue.edit?.local.title ?? issue.creation?.title ?? item?.title ?? issue.id} {issue.day}
          {!issue.deletion && !issue.edit && !issue.creation && t(issue.completed ? "offline.done" : "offline.undone")}
          {issue.creation && "description" in issue.creation && issue.creation.description && <p className="max-h-24 overflow-auto whitespace-pre-wrap">{issue.creation.description}</p>}
          {issue.edit && field && issue.review && (
            <Dialog key={issue.operationId}>
              <DialogTrigger asChild>
                <Button size="sm" className="mx-2">{t("offline.choose")}</Button>
              </DialogTrigger>
              <DialogContent className="max-h-[85dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{t(labels[field])}</DialogTitle>
                  <DialogDescription>{t("offline.conflict")}</DialogDescription>
                </DialogHeader>
                {(["local", "server"] as const).map(choice => {
                  const fields = choice === "local" ? issue.edit!.local : issue.review!.current
                  const raw = fields[field]
                  const value = typeof raw === "object" && raw
                    ? describeSchedule(raw)
                    : typeof raw === "boolean" ? t(raw ? "offline.done" : "offline.undone")
                    : field === "priority" && fields.priority ? t(`taskForm.${fields.priority}`) : raw
                  return (
                    <div key={choice} className="min-w-0 space-y-2 rounded-xl border border-border p-3">
                      <p className="max-h-40 overflow-auto whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
                        {value || t("offline.empty")}
                      </p>
                      <Button variant="outline" onClick={() => void queue?.resolveEdit(issue, choice)}>
                        {t(choice === "local" ? "offline.mine" : "offline.remote")}
                      </Button>
                    </div>
                  )
                })}
              </DialogContent>
            </Dialog>
          )}
          {issue.edit && issue.issue === "missing" && (
            <Button className="mx-2" size="sm" onClick={() => void queue?.resolveEdit(issue, "copy")}>
              {t("offline.copy")}
            </Button>
          )}
          {issue.edit && !issue.review && issue.edit.local.description && (
            <p className="max-h-24 overflow-auto whitespace-pre-wrap">{issue.edit.local.description}</p>
          )}
          {!issue.deletion && !issue.edit && !issue.creation && issue.issue === "conflict" && item && !offline && (
            <button type="button" className="mx-2 underline" onClick={() => void queue?.reapply(issue, item.updatedAt)}>
              {t("offline.apply")}
            </button>
          )}
          {issue.deletion ? (
            <div className="mt-2 space-y-2" key={issue.operationId}>
              {changed && (
                <div className="max-h-32 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
                  <p>{t("offline.remote")} · {changed.title}</p>
                  {changed.schedule && <p>{describeSchedule(changed.schedule)} · {t(changed.completed ? "offline.done" : "offline.undone")}</p>}
                  {changed.description && <p>{changed.description}</p>}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void queue?.discard(issue)}>
                  {t("offline.keep")}
                </Button>
                {changed && (
                  <ConfirmAction
                    title={t("offline.deleteAgain")}
                    description={t("offline.deleteChanged") + " · " + changed.title}
                    onConfirm={() => void queue?.reapply(issue, changed.updatedAt)}
                  >
                    <Button size="sm" variant="destructive">{t("offline.deleteAgain")}</Button>
                  </ConfirmAction>
                )}
              </div>
            </div>
          ) : (
            <ConfirmAction
              title={t("offline.discard")}
              description={t("offline.discardBody")}
              confirmLabel={t("offline.discard")}
              onConfirm={() => void queue?.discard(issue)}
            >
              <button type="button" className="mx-2 underline">{t("offline.discard")}</button>
            </ConfirmAction>
          )}
        </div>
      )}
    </div>
  )
}
