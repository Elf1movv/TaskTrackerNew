import { CalendarClock } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "./button"

export function DueFilterNotice({ onClear }: { onClear: () => void }) {
  const { t } = useLanguage()
  return (
    <div data-due-filter className="flex items-center justify-between gap-2 rounded-xl border border-card-border bg-card px-3 py-1.5">
      <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        <CalendarClock size={16} aria-hidden className="shrink-0 text-primary" />
        {t("notifications.dueFilter")}
      </p>
      <Button type="button" variant="ghost" size="sm" onClick={onClear}>
        {t("notifications.showAll")}
      </Button>
    </div>
  )
}
