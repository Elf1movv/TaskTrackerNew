import { it, expect } from "vitest"
import { goalDeadlines, type Goal } from "@/shared/lib/planner"
import { goalTasks, toggleGoalRow } from "./goalTasks"
it("keeps child deadlines distinct and updates progress on completion and reopening", () => {
  const child = { id: "a+b", title: "A", completed: false, dueDate: "2026-12-28" }
  const goal: Goal = {
    title: "G",
    id: "g",
    color: "blue",
    category: "work",
    updatedAt: "",
    description: "",
    progress: 0,
    targetDate: null,
    milestones: [{ ...child, id: "skip", dueDate: null }],
    subgoals: [{ id: "s", title: "S", dueDate: "2026-12-29", milestones: [child] }],
  }
  const deadlines = goalDeadlines([goal])
  expect(deadlines).toHaveLength(2)
  expect(deadlines[1]).toMatchObject({
    category: "work",
    goalRef: { href: "/tasks?linked=g%3As&child=a%2Bb" },
  })
  const done = toggleGoalRow(goalTasks(goal)[1], child.id)
  expect(done.completed).toBe(true)
  expect(toggleGoalRow(done).children[0].completed).toBe(false)
})
