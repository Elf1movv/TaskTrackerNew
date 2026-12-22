import { useEffect, type ReactNode } from "react"
import { useLanguage } from "@/shared/lib/i18n"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { useTasks } from "../model/taskContext"

export function TaskHistory({ page, category, children }: {
  page: number
  category: string | null
  children: ReactNode
}) {
  const { summary, requestHistory, loadFailed, refreshTasks } = useTasks()
  const offline = useIsOffline()
  const { t } = useLanguage()
  useEffect(() => {
    if (!requestHistory || offline) return
    requestHistory({ page, category })
    return () => requestHistory(null)
  }, [page, category, requestHistory, offline])

  const selected = summary?.request
  if (summary && (selected?.page !== page || selected.category !== category)) {
    if (offline) return <OfflineNotice>{t("tasks.partial")}</OfflineNotice>
    if (loadFailed) return (
      <Button variant="outline" onClick={() => void refreshTasks().catch(() => undefined)}>
        {t("offline.retry")}
      </Button>
    )
    return <p role="status">{t("tasks.loading")}</p>
  }
  return <>{children}</>
}
