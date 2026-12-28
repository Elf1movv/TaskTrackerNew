import { useCallback, useMemo, type ReactNode } from "react"
import { generateId } from "@/shared/lib/id"
import { reorderById } from "@/shared/lib/reorder"
import { usePersistedCollection } from "@/shared/lib/storage"
import { goalRepository } from "../api/goalRepository"
import { computeGoalProgress } from "../lib/computeGoalProgress"
import { nextGoalItemOrder, reorderGoalItems as reorderItems } from "../lib/goalItems"
import { GoalContext, type GoalDraft } from "./goalContext"
import type { Goal, Milestone, Subgoal } from "./goal"

export function GoalProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const {
    items: goals,
    isLoaded,
    hasSnapshot,
    isSynced,
    loadFailed,
    refresh,
    create,
    update,
    removeConfirmed,
    reorder,
  } = usePersistedCollection<Goal>(goalRepository, "goal", enabled)

  const createGoal = useCallback(
    (goal: GoalDraft, steps: string[] = []) => {
      const id = generateId()
      // A new goal goes first (owner decision 2026-11-12) — the server gives
      // it the smallest order, so it stays first after a reload too.
      const saved = create(
        {
          ...goal,
          id,
          milestones: steps.map((title, order) => ({ id: generateId(), title, completed: false, order })),
          subgoals: [],
          progress: 0,
          updatedAt: new Date().toISOString(),
        },
        { prepend: true },
      )
      return { id, saved }
    },
    [create],
  )

  const addGoal = useCallback((goal: GoalDraft, steps?: string[]) => createGoal(goal, steps).id, [createGoal])

  const saveGoal = useCallback(
    async (draft: GoalDraft, id?: string) => {
      if (!id) return createGoal(draft).saved
      let saved = false
      await update(id, draft, result => {
        saved = result
      })
      return saved
    },
    [createGoal, update],
  )

  const updateGoal = useCallback(
    (id: string, patch: Partial<Omit<Goal, "id" | "updatedAt" | "milestones" | "subgoals">>) =>
      update(id, patch),
    [update],
  )

  const deleteGoal = useCallback((id: string) => removeConfirmed(id), [removeConfirmed])

  const reorderGoals = useCallback(
    (draggedId: string, targetId: string) => reorder(reorderById(goals, draggedId, targetId)),
    [goals, reorder],
  )

  // Steps and subgoals live as JSON fields inside Goal, not separate tables
  // — every operation computes the new arrays locally and makes exactly one
  // update(goalId, ...) call, same as any other Goal field edit. Progress is
  // recomputed here for the optimistic view; the server recomputes it again
  // and its value wins (server/src/lib/goalProgress.ts).
  const saveTree = useCallback(
    async (goal: Goal, milestones: Milestone[], subgoals: Subgoal[]) => {
      let saved = false
      await update(
        goal.id,
        { milestones, subgoals, progress: computeGoalProgress(milestones, subgoals) },
        result => {
          saved = result
        },
      )
      return saved
    },
    [update],
  )

  // A step operation on either the goal's own steps (subgoalId undefined)
  // or one subgoal's steps.
  const editSteps = useCallback(
    (goalId: string, subgoalId: string | undefined, edit: (steps: Milestone[]) => Milestone[]) => {
      const goal = goals.find(g => g.id === goalId)
      if (!goal) return
      if (!subgoalId) {
        saveTree(goal, edit(goal.milestones), goal.subgoals)
        return
      }
      const subgoals = goal.subgoals.map(s =>
        s.id === subgoalId ? { ...s, milestones: edit(s.milestones) } : s,
      )
      saveTree(goal, goal.milestones, subgoals)
    },
    [goals, saveTree],
  )

  // A new top-level step goes after everything else (steps and subgoals);
  // a step inside a subgoal just goes last in that subgoal.
  const addMilestone = useCallback(
    (goalId: string, title: string, subgoalId?: string) => {
      const goal = goals.find(g => g.id === goalId)
      const order = !subgoalId && goal ? nextGoalItemOrder(goal) : undefined
      editSteps(goalId, subgoalId, steps => [...steps, { id: generateId(), title, completed: false, order }])
    },
    [goals, editSteps],
  )

  const updateMilestone = useCallback(
    (goalId: string, milestoneId: string, title: string, subgoalId?: string) =>
      editSteps(goalId, subgoalId, steps => steps.map(m => (m.id === milestoneId ? { ...m, title } : m))),
    [editSteps],
  )

  const deleteMilestone = useCallback(
    (goalId: string, milestoneId: string, subgoalId?: string) =>
      editSteps(goalId, subgoalId, steps => steps.filter(m => m.id !== milestoneId)),
    [editSteps],
  )

  const reorderMilestones = useCallback(
    (goalId: string, draggedId: string, targetId: string, subgoalId?: string) =>
      editSteps(goalId, subgoalId, steps => reorderById(steps, draggedId, targetId)),
    [editSteps],
  )

  const toggleMilestone = useCallback(
    (goalId: string, milestoneId: string, subgoalId?: string) =>
      editSteps(goalId, subgoalId, steps =>
        steps.map(m =>
          m.id === milestoneId
            ? { ...m, completed: !m.completed, completedAt: m.completed ? null : new Date().toISOString() }
            : m,
        ),
      ),
    [editSteps],
  )

  const editSubgoals = useCallback(
    (goalId: string, edit: (subgoals: Subgoal[]) => Subgoal[]) => {
      const goal = goals.find(g => g.id === goalId)
      if (goal) saveTree(goal, goal.milestones, edit(goal.subgoals))
    },
    [goals, saveTree],
  )

  const addSubgoal = useCallback(
    (goalId: string, title: string) => {
      const goal = goals.find(g => g.id === goalId)
      const order = goal ? nextGoalItemOrder(goal) : undefined
      editSubgoals(goalId, subgoals => [...subgoals, { id: generateId(), title, milestones: [], order }])
    },
    [goals, editSubgoals],
  )

  const renameSubgoal = useCallback(
    (goalId: string, subgoalId: string, title: string) =>
      editSubgoals(goalId, subgoals => subgoals.map(s => (s.id === subgoalId ? { ...s, title } : s))),
    [editSubgoals],
  )

  const deleteSubgoal = useCallback(
    (goalId: string, subgoalId: string) =>
      editSubgoals(goalId, subgoals => subgoals.filter(s => s.id !== subgoalId)),
    [editSubgoals],
  )

  const reorderGoalItems = useCallback(
    (goalId: string, draggedId: string, targetId: string) => {
      const goal = goals.find(g => g.id === goalId)
      if (!goal) return
      const { milestones, subgoals } = reorderItems(goal, draggedId, targetId)
      saveTree(goal, milestones, subgoals)
    },
    [goals, saveTree],
  )

  const value = useMemo(
    () => ({
      goals,
      isLoaded,
      hasSnapshot,
      isSynced,
      loadFailed,
      refresh,
      addGoal,
      updateGoal,
      saveGoal,
      deleteGoal,
      reorderGoals,
      saveTree,
      addMilestone,
      updateMilestone,
      deleteMilestone,
      reorderMilestones,
      toggleMilestone,
      addSubgoal,
      renameSubgoal,
      deleteSubgoal,
      reorderGoalItems,
    }),
    [
      goals,
      isLoaded,
      hasSnapshot,
      isSynced,
      loadFailed,
      refresh,
      addGoal,
      updateGoal,
      saveGoal,
      deleteGoal,
      reorderGoals,
      saveTree,
      addMilestone,
      updateMilestone,
      deleteMilestone,
      reorderMilestones,
      toggleMilestone,
      addSubgoal,
      renameSubgoal,
      deleteSubgoal,
      reorderGoalItems,
    ],
  )

  return <GoalContext.Provider value={value}>{children}</GoalContext.Provider>
}
