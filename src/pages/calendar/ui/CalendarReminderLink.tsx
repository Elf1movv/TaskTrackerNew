import { useSearchParams } from "react-router"
import { useReminders } from "@/entities/reminder"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/ui/dialog"
import { CalendarItemPopover } from "@/widgets/calendar-item-popover"

export function CalendarReminderLink({ reminderId }: { reminderId: string }) {
  const { reminders, isSynced, loadFailed } = useReminders()
  const { language, t } = useLanguage()
  const offline = useIsOffline()
  const [, setParams] = useSearchParams()
  const reminder = reminders.find(item => item.id === reminderId)

  function close() {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.delete("reminder")
      return next
    }, { replace: true })
  }

  if (!isSynced && !offline && !loadFailed) return null
  if (!reminder) {
    return (
      <Dialog open onOpenChange={open => !open && close()}>
        <DialogContent>
          <DialogTitle>{t("reminders.linkUnavailable")}</DialogTitle>
          <DialogDescription>
            {t(isSynced ? "reminders.linkMissing" : "reminders.linkLoadFailed")}
          </DialogDescription>
        </DialogContent>
      </Dialog>
    )
  }
  if (offline || loadFailed) {
    return (
      <Dialog open onOpenChange={open => !open && close()}>
        <DialogContent>
          <DialogTitle className="break-words">{reminder.title}</DialogTitle>
          <DialogDescription>
            {formatDay(reminder.date, language)}{reminder.time && ` · ${reminder.time}`}
            <span className="mt-1 block">{t("offline.readOnly")}</span>
          </DialogDescription>
        </DialogContent>
      </Dialog>
    )
  }
  return <CalendarItemPopover draft={{ mode: "edit-reminder", reminder }} onClose={close} confirmedSave />
}
