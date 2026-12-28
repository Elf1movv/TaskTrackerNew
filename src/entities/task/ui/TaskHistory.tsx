import { useEffect, type ReactNode } from "react"
import { useLanguage } from "@/shared/lib/i18n"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { useTasks } from "../model/taskContext"

export function TaskHistory({
  page,
  category,
  linked = false,
  revision,
  children,
}: {
  linked?: boolean
  revision?: string
  page: number
  category: string | null
  children: ReactNode
}) {
  const { summary, requestHistory, loadFailed, refreshTasks } = useTasks()
  const offline = useIsOffline()
  const { t } = useLanguage()
  useEffect(() => {
    if (!requestHistory || offline) return
    requestHistory(linked ? { page, category, linked } : { page, category })
    return () => requestHistory(null)
  }, [page, category, requestHistory, offline, linked, revision])

  const selected = summary?.request
  if (
    summary &&
    (selected?.page !== page || selected.category !== category || !!selected.linked !== linked)
  ) {
    if (offline) return <OfflineNotice>{t("tasks.partial")}</OfflineNotice>
    if (loadFailed)
      return (
        <Button variant="outline" onClick={() => void refreshTasks().catch(() => undefined)}>
          {t("offline.retry")}
        </Button>
      )
    return <p role="status">{t("tasks.loading")}</p>
  }
  return <>{children}</>
}
