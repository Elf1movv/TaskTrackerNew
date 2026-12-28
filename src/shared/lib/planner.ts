export interface Milestone {
  id: string
  title: string
  completed: boolean
  // Position among the goal's top-level items (own steps + subgoals); see
  // lib/goalItems.ts. Unused for steps inside a subgoal.
  dueDate?: string | null
  completedAt?: string | null
  priority?: "low" | "medium" | "high"
  description?: string | null
  order?: number
}

// A subgoal of a goal (two-level tree, iteration 3.1) with its own steps.
export interface Subgoal {
  id: string
  title: string
  milestones: Milestone[]
  // Position among the goal's top-level items — see lib/goalItems.ts.
  dueDate?: string | null
  completedAt?: string | null
  priority?: "low" | "medium" | "high"
  description?: string | null
  order?: number
}

export interface Goal {
  id: string
  title: string
  description: string
  progress: number
  // null = no deadline ("бессрочная") — see the target-date toggle in
  // GoalForm, which mirrors TaskForm's hasDueDate/dueDate pattern.
  targetDate: string | null
  // The goal's own steps, next to its subgoals. Progress counts both — see
  // lib/computeGoalProgress.ts.
  milestones: Milestone[]
  subgoals: Subgoal[]
  color: string
  category?: string | null
  updatedAt: string
}

export type PlannerRequest = {
  page: number
  category: string | null
  dates: boolean
  through: string | null
  search: string
  target: string | null
}
export type PlannerPage = {
  total: number
  completed: number
  page: number
  historyPage: number
  activeIds: string[]
  dueCount: number
  categoryCounts: { category: string; count: number }[]
  openCount: number
  goals: Goal[]
}

export function linkedHref(goalId: string, rowId: string, childId?: string) {
  return (
    "/tasks?linked=" +
    encodeURIComponent(goalId + ":" + rowId) +
    (childId ? "&child=" + encodeURIComponent(childId) : "")
  )
}

export function goalDeadlines(goals: Goal[]) {
  return goals.flatMap(goal => {
    function deadline(item: Milestone, parent?: string) {
      if (!item.dueDate) return []
      const rowId = parent ?? item.id,
        childId = parent ? item.id : undefined
      return [
        {
          ...item,
          id: JSON.stringify([goal.id, rowId, childId]),
          dueDate: item.dueDate,
          category: goal.category ?? "",
          description: item.description ?? null,
          priority: item.priority ?? "medium",
          completedAt: item.completedAt ?? null,
          createdAt: goal.updatedAt,
          updatedAt: goal.updatedAt,
          goalRef: { goalId: goal.id, rowId, childId, href: linkedHref(goal.id, rowId, childId) },
        },
      ]
    }
    return [
      ...(goal.milestones ?? []).flatMap(m => deadline(m)),
      ...(goal.subgoals ?? []).flatMap(group => [
        ...deadline({
          ...group,
          completed: group.milestones.length > 0 && group.milestones.every(m => m.completed),
        }),
        ...group.milestones.flatMap(m => deadline(m, group.id)),
      ]),
    ]
  })
}
