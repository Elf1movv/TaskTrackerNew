import type { ReactNode } from "react"
import { Ellipsis } from "lucide-react"
import { Button } from "./button"
import { Popover, PopoverTrigger, PopoverContent } from "./popover"
import { formatDay, useLanguage } from "@/shared/lib/i18n"
import { useLocalDay } from "@/shared/lib/date"

export function RowActions({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label}>
          <Ellipsis />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="menu28">
        {children}
      </PopoverContent>
    </Popover>
  )
}
export function PlannerRow({
  check,
  title,
  done,
  open,
  counter,
  category,
  color,
  changeCategory,
  goal,
  date,
  actions,
}: {
  check: ReactNode
  title: string
  done: boolean
  open: () => void
  counter?: ReactNode
  category: string
  color?: string
  changeCategory?: () => void
  goal?: ReactNode
  date?: string | null
  actions: ReactNode
}) {
  const day = useLocalDay(),
    { language, t } = useLanguage()
  const cat = (
    <span className="cat28">
      <i style={{ background: color || "var(--muted-foreground)" }} />
      {category || t("tasks.noCategory")}
    </span>
  )
  return (
    <div className="tr28">
      {check}
      <div className="subject28">
        <button className={done ? "strike28" : ""} onClick={open}>
          {title}
        </button>
        {counter}
      </div>
      {changeCategory ? (
        <button className="category28" onClick={changeCategory}>
          {cat}
        </button>
      ) : (
        <div className="category28">{cat}</div>
      )}
      <div className="rel28">{goal ?? <small>—</small>}</div>
      {date !== undefined && (
        <small className="due28" data-overdue={!done && !!date && date < day}>
          {date ? formatDay(date, language) : "—"}
        </small>
      )}
      {actions}
    </div>
  )
}
