import { ChevronDown, MonitorSmartphone } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { ConfirmAction } from "@/shared/ui/confirm-action"

type Session = { id: string; createdAt: string; current: boolean; device: string }

async function requestSessions(userId: string, signal: AbortSignal, target?: string) {
  const path = target ? "/" + encodeURIComponent(target) : ""
  const response = await fetch(import.meta.env.VITE_API_URL + "/me/sessions" + path, {
    method: target ? "DELETE" : "GET",
    headers: { "X-Collection-Owner": userId },
    cache: "no-store",
    signal,
  })
  if (!response.ok && !(target && response.status === 404)) throw new Error("Session request failed")
  return response
}

export function ActiveSessions({ userId, offline }: { userId: string; offline: boolean }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  return (
    <div className="my-4 rounded-xl bg-muted">
      <Button variant="ghost" className="w-full justify-start h-12" aria-expanded={open} onClick={() => setOpen(!open)}>
        <MonitorSmartphone aria-hidden="true" />
        {t("sessions.title")}
        <ChevronDown aria-hidden="true" className={open ? "ml-auto rotate-180" : "ml-auto"} />
      </Button>
      {open && (offline
        ? <p className="px-4 pb-4 text-sm text-muted-foreground">{t("sessions.offline")}</p>
        : <SessionList userId={userId} />)}
    </div>
  )
}

function SessionList({ userId }: { userId: string }) {
  const { t, language } = useLanguage()
  const [rows, setRows] = useState<Session[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    requestSessions(userId, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then(response => response.json())
      .then((data: Session[]) => {
        if (!Array.isArray(data) || !data.some(row => row.current)) throw new Error("Missing session")
        if (!controller.signal.aborted) setRows(data)
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [userId, revision])

  function refresh() {
    setRows(null)
    setFailed(false)
    setRevision(value => value + 1)
  }

  async function revoke(id: string) {
    setBusy(true)
    try {
      await requestSessions(userId, AbortSignal.timeout(10000), id)
      refresh()
    } catch {
      toast.error(t("sessions.revokeFailed"))
    } finally {
      setBusy(false)
    }
  }

  function confirm(id: string, label: string) {
    const all = id === "others"
    const action = t(all ? "sessions.endOthers" : "sessions.end")
    return (
      <ConfirmAction title={t(all ? "sessions.confirmOthers" : "sessions.confirm")}
        description={label + " " + t("sessions.warning")} confirmLabel={action} onConfirm={() => revoke(id)}>
        <Button size="sm" variant="ghost" className="text-destructive whitespace-normal h-auto" disabled={busy}>
          {action}
        </Button>
      </ConfirmAction>
    )
  }

  const format = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" })
  return (
    <div className="px-4 pb-3 text-sm">
      {!rows && <p role="status">{t(failed ? "sessions.failed" : "sessions.loading")}</p>}
      {rows?.map(row => {
        const device = row.device || t("sessions.unknown")
        const date = format.format(new Date(row.createdAt))
        return (
          <div key={row.id} className="flex items-center justify-between flex-wrap gap-2 border-t border-border py-3">
            <div>
              <p className="font-semibold">{device}</p>
              <p className="text-xs text-muted-foreground">{t("sessions.started", { date })}</p>
            </div>
            {row.current ? <span className="text-xs font-semibold text-primary">{t("sessions.current")}</span>
              : confirm(row.id, device + " · " + date + ".")}
          </div>
        )
      })}
      <div className="flex flex-wrap gap-1">
        {rows && rows.length > 2 && confirm("others", t("sessions.keep"))}
        {(rows || failed) && <Button variant="ghost" size="sm" disabled={busy} onClick={refresh}>{t("sessions.refresh")}</Button>}
      </div>
    </div>
  )
}
