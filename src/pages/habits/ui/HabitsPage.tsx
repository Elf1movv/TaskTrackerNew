import { useState } from "react"
import { Plus } from "lucide-react"
import { HabitGroupForm } from "@/features/habit-group-form"
import { useHabits } from "@/entities/habit"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { HabitHistoryGrid, MobileHabitsView } from "@/widgets/habit-history"

// All habits, always — regardless of today's schedule (see
// entities/habit/lib/selectTodayHabits.ts, used only on the Today page).
// This is where a habit scheduled for other days is actually manageable.
export function HabitsPage() {
  const { habits } = useHabits()
  const { t } = useLanguage()
  const [isAddingGroup, setIsAddingGroup] = useState(false)
  const isMobile = useIsMobile()

  // Phones get their own layout with no sideways scrolling (2026-11-16):
  // one period switch, blocks one under another — see MobileHabitsView.
  if (isMobile) {
    return (
      <div className="px-4 pt-3 pb-10">
        <MobileHabitsView habits={habits} />
      </div>
    )
  }

  return (
    <div className="p-6 md:px-10 md:pt-0 md:pb-10 max-w-7xl mx-auto">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1>{t("habits.page.title")}</h1>
          <p className="text-body text-muted-foreground">{t("habits.page.subtitle")}</p>
        </div>
        <Button
          onClick={() => setIsAddingGroup(v => !v)}
          className="h-11 px-5 gap-2 rounded-md shadow-raised text-body"
        >
          <Plus size={18} />
          {t("habits.group.addBlock")}
        </Button>
      </div>

      {isAddingGroup && (
        <div className="mb-6 max-w-4xl">
          <HabitGroupForm onDone={() => setIsAddingGroup(false)} />
        </div>
      )}

      <HabitHistoryGrid habits={habits} />
    </div>
  )
}
