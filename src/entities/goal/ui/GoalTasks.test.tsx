import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { goalTasks, splitTasks } from "../lib/goalTasks"
import { computeGoalProgress } from "../lib/computeGoalProgress"
import type { Goal } from "../model/goal"
import { GoalTaskRow } from "./GoalTasks"
const { saveTree } = vi.hoisted(() => ({ saveTree: vi.fn() }))
vi.mock("../model/goalContext", () => ({ useGoals: () => ({ saveTree }) }))
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  saveTree.mockClear()
})
const step = { id: "a", title: "Book", completed: false, dueDate: "2026-12-29" }
const goal: Goal = {
  id: "g",
  title: "Move",
  category: "Home",
  progress: 0,
  color: "#888",
  description: "",
  targetDate: null,
  updatedAt: "",
  milestones: [step],
  subgoals: [{ id: "b", title: "Ship", milestones: [{ ...step, id: "c" }] }],
}
function mount(g: Goal, index: number, list: boolean) {
  render(
    <MemoryRouter>
      <LanguageProvider>
        <GoalTaskRow goal={g} row={goalTasks(g)[index]} list={list} />
      </LanguageProvider>
    </MemoryRouter>,
  )
}
it("completes from the list and reopens from the goal without duplicating a record", () => {
  mount(goal, 0, true)
  fireEvent.click(screen.getByRole("checkbox"))
  const [, milestones, subgoals] = saveTree.mock.calls[0]
  expect(computeGoalProgress(milestones, subgoals)).toBe(50)
  expect(milestones[0]).toMatchObject({ ...step, completed: true })
  cleanup()
  mount({ ...goal, milestones, subgoals }, 0, false)
  fireEvent.click(screen.getByRole("checkbox"))
  expect(saveTree.mock.calls[1][1]).toMatchObject([{ ...step, completedAt: null }])
})
it("requires confirmation to close children", () => {
  mount(goal, 1, false)
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true)
  fireEvent.click(screen.getByRole("checkbox"))
  expect(saveTree).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("checkbox"))
  expect(confirm).toHaveBeenCalledTimes(2)
  expect(saveTree.mock.calls[0][2][0].milestones[0].completed).toBe(true)
})
it("retains empty legacy groups and order", () => {
  const group = { id: "d", title: "Empty", milestones: [], order: 0 }
  const tree = splitTasks(goalTasks({ ...goal, subgoals: [group], milestones: [{ ...step, order: 1 }] }))
  expect(tree.subgoals).toEqual([group])
  expect(tree.milestones[0].order).toBe(1)
})
