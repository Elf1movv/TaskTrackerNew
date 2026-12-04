import type { ReactNode, Ref } from "react"
import { HabitIcon } from "@/entities/habit"
import { getHabitGroupIcon, getHabitGroupTitle, type HabitGroup } from "@/entities/habit-group"
import { useLanguage } from "@/shared/lib/i18n"
import { AccordionTrigger } from "@/shared/ui/accordion"
import { cn } from "@/shared/ui/utils"

export function DesktopHabitBlockHeader({
  group,
  completed,
  total,
  headerRef,
  isDragging,
  isOver,
  children,
}: {
  group: HabitGroup
  completed: number
  total: number
  headerRef: Ref<HTMLDivElement>
  isDragging: boolean
  isOver: boolean
  children: ReactNode
}) {
  const { t } = useLanguage()
  const title = getHabitGroupTitle(group, t)
  const color = group.isGeneral ? "var(--primary)" : group.color
  return (
    <div
      ref={headerRef}
      className={cn(
        "flex min-w-0 cursor-grab items-center gap-2 rounded-lg px-2 active:cursor-grabbing",
        isOver && "ring-1 ring-primary",
      )}
      style={{
        opacity: isDragging ? 0.4 : 1,
        backgroundColor: group.isGeneral ? "var(--sunken)" : `color-mix(in srgb, ${color} 13%, var(--card))`,
      }}
    >
      <div className="min-w-0 flex-1">
        <AccordionTrigger className="min-w-0 items-center gap-2 py-2 hover:no-underline">
          <span
            className="grid size-8 shrink-0 place-items-center rounded-md"
            style={{
              backgroundColor: `color-mix(in srgb, ${color} 19%, var(--card))`,
              color: `color-mix(in srgb, ${color} 55%, var(--foreground))`,
            }}
          >
            <HabitIcon emoji={getHabitGroupIcon(group)} size={16} />
          </span>
          <span className="min-w-0 flex-1 truncate font-bold" title={title}>
            {title}
          </span>
          <span
            data-habit-block-summary
            aria-label={t("habits.historyCount", { completed, total })}
            className="shrink-0 rounded-md bg-fill px-2 py-0.5 text-xs font-bold tabular-nums text-muted-foreground"
          >
            {completed} / {total}
          </span>
          <span aria-hidden className="h-1 w-8 shrink-0 overflow-hidden rounded-full bg-input">
            <span
              className="block h-full rounded-full"
              style={{ backgroundColor: color, width: `${total ? (100 * completed) / total : 0}%` }}
            />
          </span>
        </AccordionTrigger>
      </div>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
    </div>
  )
}
