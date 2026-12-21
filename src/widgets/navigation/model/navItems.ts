import {
  CalendarDays,
  LayoutGrid,
  Flame,
  Layers,
  Moon,
  Repeat,
  Smile,
  Target,
  type LucideIcon,
} from "lucide-react"
import type { TranslationKey } from "@/shared/lib/i18n"

export interface NavItem {
  path: string
  labelKey: TranslationKey
  Icon: LucideIcon
}

export const NAV_ITEMS: NavItem[] = [
  { path: "/today", labelKey: "nav.today", Icon: Flame },
  { path: "/tasks", labelKey: "nav.tasks", Icon: Layers },
  { path: "/goals", labelKey: "nav.goals", Icon: Target },
  { path: "/habits", labelKey: "nav.habits", Icon: Repeat },
  { path: "/calendar", labelKey: "nav.calendar", Icon: CalendarDays },
  { path: "/matrix", labelKey: "nav.matrix", Icon: LayoutGrid },
  { path: "/sleep", labelKey: "nav.sleep", Icon: Moon },
  { path: "/mood", labelKey: "nav.mood", Icon: Smile },
]

export const quickItems = NAV_ITEMS.filter(item =>
  ["/today", "/tasks", "/habits", "/calendar"].includes(item.path),
)
const trackers = NAV_ITEMS.filter(item => ["/habits", "/sleep", "/mood"].includes(item.path))
export const groups = [
  { label: "nav.planning", items: NAV_ITEMS.filter(item => !trackers.includes(item)) },
  { label: "nav.trackers", items: trackers },
] as const
