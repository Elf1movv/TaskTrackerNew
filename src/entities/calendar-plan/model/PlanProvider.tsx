import { useMemo, type ReactNode } from "react"
import { generateId } from "@/shared/lib/id"
import { createRestRepository, overlayPlans, useCompletions, usePersistedCollection } from "@/shared/lib/storage"
import { PlanContext } from "./planContext"
import type { CalendarPlan } from "./plan"
const repository = createRestRepository<CalendarPlan>(`${import.meta.env.VITE_API_URL}/plans`)
export function PlanProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const queue = useCompletions()
  const pending = queue?.rows
  const savePlan = queue?.savePlan
  const { items, isLoaded, hasSnapshot, loadFailed, create, update, removeConfirmed, refresh } =
    usePersistedCollection(repository, "plan", enabled || !!pending?.some(row => row.kind === "plan"))
  const value = useMemo(() => {
    const visible = overlayPlans(items, pending ?? [])
    const plans = visible.map(plan => ({ ...plan, dueDate: plan.date, completedAt: null }))
    function updatePlan(id: string, patch: Partial<CalendarPlan>, done?: (ok: boolean) => void, original?: CalendarPlan) {
      if (!savePlan) return update(id, patch, done)
      const plan = original ?? visible.find(p => p.id === id)
      if (!plan) return done?.(false)
      void savePlan({ action: "edit", plan, patch }).then(done)
    }
    return {
      plans,
      isLoaded,
      hasSnapshot,
      loadFailed,
      updatePlan,
      deletePlan: async (id: string, original?: CalendarPlan) => {
        if (!savePlan) return removeConfirmed(id)
        const plan = original ?? visible.find(p => p.id === id)
        return !!plan && savePlan({ action: "delete", plan })
      },
      refreshPlans: refresh,
      addPlan: (plan: Omit<CalendarPlan, "id" | "createdAt" | "updatedAt">) => {
        const now = new Date().toISOString()
        const item = { ...plan, id: generateId(), createdAt: now, updatedAt: now }
        return savePlan ? savePlan({ action: "create", plan: item }) : create(item)
      },
      togglePlan: (id: string) => {
        const plan = plans.find(p => p.id === id)
        if (!plan) return
        updatePlan(id, { completed: !plan.completed })
      },
    }
  }, [items, isLoaded, hasSnapshot, loadFailed, create, update, removeConfirmed, refresh, pending, savePlan])
  return <PlanContext.Provider value={value}>{children}</PlanContext.Provider>
}
