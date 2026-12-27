import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Plus } from "lucide-react"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router"
import { GoalList, MobileGoals } from "@/widgets/goal-list"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { DueFilterNotice } from "@/shared/ui/due-filter-notice"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { GoalsProvider, useGoalsContext } from "../connectors"

function DesktopGoalsPage() {
  const { goals } = useGoalsContext()
  const { t } = useLanguage()
  const [isAdding, setIsAdding] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const focusedGoalId = searchParams.get("goal") ?? undefined

  // One-shot deep link from the Today page's goal-progress card — GoalList
  // reads it once to expand that goal and scroll to it; this just
  // clears it from the URL right away so it doesn't linger or re-fire on a
  // later navigation.
  useEffect(() => {
    if (!focusedGoalId) return
    setSearchParams(
      prev => {
        const next = new URLSearchParams(prev)
        next.delete("goal")
        return next
      },
      { replace: true },
    )
  }, [focusedGoalId, setSearchParams])

  return (
    <div className="px-6 pt-3 pb-6 md:px-10 md:pt-0 md:pb-10 max-w-3xl mx-auto">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1>{t("goals.title")}</h1>
          <p className="text-body text-muted-foreground">{t("goals.subtitle")}</p>
        </div>
        <Button
          onClick={() => setIsAdding(v => !v)}
          className="h-11 px-5 gap-2 rounded-md shadow-raised text-body"
        >
          <Plus size={18} />
          {t("goals.addGoal")}
        </Button>
      </div>

      <GoalList
        goals={goals}
        initialGoalId={focusedGoalId}
        isAdding={isAdding}
        onCloseAdding={() => setIsAdding(false)}
      />
    </div>
  )
}

function MobileGoalsPage() {
  const { goals } = useGoalsContext()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const goalId = params.get("goal") || null
  const root = useRef<HTMLDivElement>(null)
  const listScroll = useRef(0)

  useLayoutEffect(() => {
    const scroll = root.current?.closest("main")
    if (scroll) scroll.scrollTop = goalId ? 0 : listScroll.current
  }, [goalId])

  function openGoal(id: string) {
    listScroll.current = root.current?.closest("main")?.scrollTop ?? 0
    const next = new URLSearchParams(params)
    next.set("goal", id)
    setParams(next, { state: { fromGoalList: true } })
  }

  function backToList() {
    if (location.state?.fromGoalList === true) {
      void navigate(-1)
      return
    }
    const next = new URLSearchParams(params)
    next.delete("goal")
    setParams(next, { replace: true })
  }

  return (
    <div ref={root}>
      <MobileGoals
        key={goalId ? "goal-" + goalId : "list"}
        goals={goals}
        goalId={goalId}
        onOpen={openGoal}
        onBack={backToList}
      />
    </div>
  )
}

export function GoalsPage() {
  const mobile = useIsMobile()
  const [params, setParams] = useSearchParams()
  const dueOnly = params.get("due") === "1"
  return (
    <GoalsProvider dueOnly={dueOnly}>
      {(import.meta.env.MODE === "development" || import.meta.env.VITE_APP_ENV === "staging") && (
        <Link className="block px-4 py-2 text-sm text-primary hover:underline" to="/tasks?preview=30#goals-board">
          Открыть макет 30 · Доска целей
        </Link>
      )}
      {dueOnly && (
        <div className="mx-auto mb-2 max-w-3xl px-3 pt-3 md:px-10">
          <DueFilterNotice onClear={() => {
            const next = new URLSearchParams(params)
            next.delete("due")
            setParams(next, { replace: true })
          }} />
        </div>
      )}
      {mobile ? <MobileGoalsPage /> : <DesktopGoalsPage />}
    </GoalsProvider>
  )
}
