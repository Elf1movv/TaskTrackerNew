import { useMemo, useState } from "react"
import type { Habit } from "@/entities/habit"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"

export function useHistoryControls(all: Habit[]) {
  const [selected, setSelected] = useState<string[]>([])
  const [hidden, setHidden] = useState(false)
  const active = useMemo(() => all.filter(h => selected.includes(h.id)), [all, selected])
  const { t } = useLanguage()
  const pick = (
    <details className="min-w-0">
      <summary className="w-fit cursor-pointer rounded-lg border bg-card px-3 py-1.5 text-meta font-semibold">
        {active.length ? t("habits.selectedCount", { count: active.length }) : t("habits.allHabits")}
      </summary>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant={active.length ? "outline" : "default"}
          aria-pressed={!active.length}
          onClick={() => setSelected([])}
        >
          {t("habits.allHabits")}
        </Button>
        {all.map(h => (
          <Button
            key={h.id}
            className="h-auto max-w-full whitespace-normal break-words"
            size="sm"
            aria-pressed={active.includes(h)}
            variant={active.includes(h) ? "default" : "outline"}
            onClick={() =>
              setSelected(ids => (ids.includes(h.id) ? ids.filter(id => id !== h.id) : [...ids, h.id]))
            }
          >
            {h.title}
          </Button>
        ))}
      </div>
    </details>
  )
  const toggle = (
    <Button size="sm" variant="outline" aria-expanded={!hidden} onClick={() => setHidden(v => !v)}>
      {t(hidden ? "habits.showGraph" : "habits.hideGraph")}
    </Button>
  )
  return { habits: active.length ? active : all, filtered: active.length > 0, hidden, pick, toggle }
}
