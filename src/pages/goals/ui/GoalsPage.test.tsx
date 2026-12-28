import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { GoalsPage } from "./GoalsPage"

const state = vi.hoisted(() => ({ mobile: false }))
vi.mock("@/shared/ui/use-mobile", () => ({ useIsMobile: () => state.mobile }))
vi.mock("@/shared/lib/pwa", () => ({ useIsOffline: () => false }))
vi.mock("@/entities/category", () => ({ useCategories: () => ({ categories: [] }) }))
vi.mock("@/entities/matrix", () => ({ AddToMatrixButton: () => null }))
vi.mock("@/features/goal-form", () => ({ GoalForm: () => null }))
vi.mock("@/entities/goal", () => ({
  useGoals: () => ({
    goals: ["First", "Second"].map(id => ({
      id,
      title: id,
      progress: 50,
      color: "#369",
      category: "Work",
      milestones: [],
      subgoals: [],
    })),
  }),
  goalTasks: () => [1, 2, 3, 4].map(id => ({ id })),
  GoalTaskRow: () => <div data-testid="row" />,
}))
afterEach(() => {
  cleanup()
  localStorage.clear()
})
function mount(mobile: boolean) {
  state.mobile = mobile
  render(
    <MemoryRouter>
      <LanguageProvider>
        <GoalsPage />
      </LanguageProvider>
    </MemoryRouter>,
  )
}
it("keeps the board toggle next to Add and uses bars in tree and desktop board", () => {
  mount(false)
  const toggle = screen.getByRole("button", { pressed: false })
  expect(toggle.nextElementSibling?.getAttribute("data-slot")).toBe("button")
  expect(document.querySelectorAll(".g1 .gh28 .meter28")).toHaveLength(2)
  fireEvent.click(toggle)
  expect(document.querySelectorAll(".g2 aside button")).toHaveLength(2)
  expect(document.querySelectorAll(".g2 .gh28 .meter28")).toHaveLength(1)
  expect(document.querySelector(".ring30")).toBeNull()
})
it("limits mobile cards to three rows per goal and restores the tree", () => {
  mount(true)
  const toggle = screen.getByRole("button", { pressed: false })
  fireEvent.click(toggle)
  expect(document.querySelectorAll(".g3 .ring30")).toHaveLength(2)
  expect(screen.getAllByTestId("row")).toHaveLength(6)
  fireEvent.click(toggle)
  expect(document.querySelector(".ring30")).toBeNull()
  expect(screen.getAllByTestId("row")).toHaveLength(8)
})
