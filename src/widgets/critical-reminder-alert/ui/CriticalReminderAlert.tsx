import { useEffect, useState } from "react"
import { BellRing } from "lucide-react"
import { useNavigate, useSearchParams } from "react-router"
import { getReminderLink, useReminders } from "@/entities/reminder"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog"
import { buttonVariants } from "@/shared/ui/button"
import {
  checkCriticalThresholds,
  type CriticalAlert,
  type CriticalThreshold,
} from "../lib/checkCriticalThresholds"

const CHECK_INTERVAL_MS = 60_000

// userId-scoped, same reasoning as due-date-reminders' dedup key — a
// shared browser with two accounts must not let one account's shown
// alerts suppress the other's.
function storageKey(userId: string): string {
  return `mytracker-critical-alerts-shown-${userId}`
}

function readShown(userId: string): Record<string, CriticalThreshold[]> {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function markShown(userId: string, reminderId: string, threshold: CriticalThreshold) {
  try {
    const shown = readShown(userId)
    shown[reminderId] = [...(shown[reminderId] ?? []), threshold]
    localStorage.setItem(storageKey(userId), JSON.stringify(shown))
  } catch {
    // private browsing or similar — same silent no-op as due-date-reminders
  }
}

// Critical reminders use a single acknowledgement queue while the app is open.
export function CriticalReminderAlert({
  userId,
  onBlockingChange,
}: {
  userId: string
  onBlockingChange: (blocking: boolean) => void
}) {
  const { reminders, isLoaded } = useReminders()
  const { language, t } = useLanguage()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const openedReminderId = params.get("reminder")
  const [queue, setQueue] = useState<CriticalAlert[] | null>(null)

  useEffect(() => {
    if (!isLoaded) return
    function check() {
      const critical = reminders.filter(r => r.priority === "critical" && !r.completed)
      const shown = readShown(userId)
      const newAlerts = checkCriticalThresholds(critical, shown, new Date())
      newAlerts.forEach(a => markShown(userId, a.reminder.id, a.threshold))
      const pendingAlerts = newAlerts.filter(alert => alert.reminder.id !== openedReminderId)
      setQueue(previous => {
        const remaining = previous?.filter(alert => alert.reminder.id !== openedReminderId)
        if (previous && remaining?.length === previous.length && pendingAlerts.length === 0) return previous
        return [...(remaining ?? []), ...pendingAlerts]
      })
    }

    check()
    const interval = setInterval(check, CHECK_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [reminders, isLoaded, userId, openedReminderId])

  const active = queue?.[0]
  const blocking = queue === null || !!active || !!openedReminderId
  useEffect(() => onBlockingChange(blocking), [blocking, onBlockingChange])

  // The queue only ever advances here, via onOpenChange below — both
  // AlertDialogAction buttons close the dialog on click (Radix's built-in
  // behavior for that element), which is what fires this. Don't also call
  // it directly from a button's own onClick, or a click would advance the
  // queue twice in the same tick.
  function dismiss() {
    setQueue(prev => prev?.slice(1) ?? [])
  }

  if (!active || openedReminderId) return null

  return (
    <AlertDialog open onOpenChange={open => !open && dismiss()}>
      <AlertDialogContent className="max-w-[min(24rem,calc(100vw-2rem))] gap-4 rounded-2xl border-card-border bg-popover shadow-card">
        <AlertDialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-error-bg text-destructive">
              <BellRing size={17} />
            </span>
            <span className="text-sm font-semibold text-muted-foreground">{t("reminders.important")}</span>
          </div>
          <AlertDialogTitle>{active.reminder.title}</AlertDialogTitle>
          <AlertDialogDescription>
            {formatDay(active.reminder.date, language)}
            {active.reminder.time ? ` · ${active.reminder.time}` : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction
            onClick={() => navigate(getReminderLink(active.reminder))}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("notifications.open")}
          </AlertDialogAction>
          <AlertDialogAction>{t("reminders.criticalAlertAck")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
