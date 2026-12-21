import { WifiOff } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { checkConnection, useIsOffline } from "@/shared/lib/pwa"
import { useCompletions } from "@/shared/lib/storage"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import { useHabits } from "@/entities/habit"
import { useTasks } from "@/entities/task"

export function OfflineBanner({ partialTasks = false }: { partialTasks?: boolean }) {
  const { t } = useLanguage()
  const offline = useIsOffline()
  const queue = useCompletions()
  const { tasks } = useTasks()
  const { habits } = useHabits()
  const rows = queue?.rows ?? []
  const issue = rows.find(row => row.issue)
  if (!offline && !rows.length && !queue?.unavailable) return null
  const item = issue && (issue.kind === "task" ? tasks : habits).find(item => item.id === issue.id)
  return (
    <div
      role="status"
      className="sticky top-[60px] z-20 flex flex-wrap items-center gap-2 border-b border-border bg-card px-4 py-2 text-meta font-semibold text-warning md:top-[68px] md:px-6"
    >
      {offline && <WifiOff size={15} aria-hidden className="shrink-0" />}
      <span className="flex-1 min-w-0">
        {offline && (t("offline.marks") + (partialTasks ? " " + t("tasks.partial") : "") + " ")}
        {rows.length > 0 && t("offline.pending") + " " + rows.length + ". "}
        {queue?.unavailable && t("offline.unavailable")}
        {queue?.sessionLost && t("offline.session")}
      </span>
      <button
        type="button"
        onClick={() => { void checkConnection(); queue?.wake() }}
        className="-my-1 h-8 shrink-0 rounded-md px-2.5 text-meta font-bold underline-offset-2 hover:underline"
      >
        {t("offline.retry")}
      </button>
      {issue && (
        <div className="w-full break-words">
          {t("offline.review")} · {t(`offline.${issue.issue!}`)} · {issue.creation?.title ?? item?.title ?? issue.id} {issue.day}
          {!issue.creation && t(issue.completed ? "offline.done" : "offline.undone")}
          {issue.creation?.description && <p className="max-h-24 overflow-auto whitespace-pre-wrap">{issue.creation.description}</p>}
          {!issue.creation && issue.issue === "conflict" && item && !offline && (
            <button type="button" className="mx-2 underline" onClick={() => void queue?.reapply(issue, item.updatedAt)}>
              {t("offline.apply")}
            </button>
          )}
          <ConfirmAction
            title={t("offline.discard")}
            description={t("offline.discardBody")}
            confirmLabel={t("offline.discard")}
            onConfirm={() => void queue?.discard(issue)}
          >
            <button type="button" className="mx-2 underline">{t("offline.discard")}</button>
          </ConfirmAction>
        </div>
      )}
    </div>
  )
}
