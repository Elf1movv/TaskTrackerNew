import type { Goal, Milestone, Subgoal } from "../model/goal"
import { getGoalItems } from "./goalItems"

export type GoalTask = Milestone & { children: Milestone[]; wasGroup?: boolean }
export function goalTasks(goal: Goal): GoalTask[] {
  return getGoalItems(goal).map(({ item }, order) => {
    if ("milestones" in item) {
      const { milestones, ...rest } = item
      return {
        ...rest,
        order,
        children: milestones,
        wasGroup: true,
        completed: milestones.length > 0 && milestones.every(m => m.completed),
      }
    }
    return { ...item, order, children: [] }
  })
}
export function splitTasks(rows: GoalTask[]) {
  const milestones: Milestone[] = [],
    subgoals: Subgoal[] = []
  rows.forEach(({ children, completed, wasGroup, ...row }, order) => {
    if (children.length || (wasGroup && !completed)) subgoals.push({ ...row, order, milestones: children })
    else milestones.push({ ...row, order, completed })
  })
  return { milestones, subgoals }
}
export function taskKey(goal: Goal, row: Milestone) {
  return goal.id + ":" + row.id
}
