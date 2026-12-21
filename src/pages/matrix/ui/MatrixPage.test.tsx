import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router"
import { MatrixPage } from "./MatrixPage"
const state = vi.hoisted(() => ({ mobile: false, write: vi.fn(async () => true) }))
vi.mock("@/shared/lib/i18n", () => ({ useLanguage: () => ({ language: "ru", t: (x: string) => x }) }))
vi.mock("@/shared/lib/pwa", () => ({ useIsOffline: () => false }))
vi.mock("@/shared/ui/use-mobile", () => ({ useIsMobile: () => state.mobile }))
vi.mock("@/features/pomodoro", () => ({ openPomodoro: vi.fn() }))
vi.mock("@/entities/task", () => ({
  useTasks: () => ({
    isLoaded: true,
    tasks: [
      { id: "t", title: "План поездки", category: "Отдых", priority: "medium", completed: false },
      { id: "d", title: "Сдано", completed: true },
    ],
  }),
  PriorityDot: () => null,
  TaskDeadline: () => null,
}))
vi.mock("@/entities/goal", () => ({
  useGoals: () => ({
    isLoaded: true,
    goals: [
      {
        id: "g",
        title: "Изучить язык",
        progress: 0,
        milestones: [],
        subgoals: [
          {
            id: "s",
            title: "Грамматика",
            milestones: [{ id: "m", title: "Повторить глаголы", completed: false }],
          },
        ],
      },
    ],
  }),
  subgoalFraction: () => 0,
  GoalProgressBar: () => null,
}))
vi.mock("@/shared/lib/useTracker", () => ({
  useTracker: () => ({
    snapshot: {
      entries: [
        { kind: "task", id: "t", zone: 1, version: "v" },
        { kind: "task", id: "d", zone: 0, version: "old" },
      ],
    },
    write: state.write,
  }),
}))
beforeEach(() => {
  state.mobile = false
  state.write.mockClear()
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
function page(source?: object) {
  render(
    <MemoryRouter initialEntries={[{ pathname: "/matrix", state: source }]}>
      <MatrixPage />
    </MemoryRouter>,
  )
}
it("keeps all four placement options and removes only the reference on mobile", async () => {
  state.mobile = true
  page()
  expect(screen.queryByText("План поездки")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: /Запланировать/ }))
  fireEvent.click(screen.getByText("План поездки"))
  const dialog = within(screen.getByRole("dialog"))
  expect(dialog.getByText("Сделать сейчас")).toBeTruthy()
  fireEvent.click(dialog.getByText("Убрать из матрицы"))
  expect(state.write).toHaveBeenCalledWith("PUT", "", {
    items: [{ kind: "task", id: "t", version: "v" }],
    zone: null,
  })
})
it("adds just the chosen goal and nested step and prevents duplicates", () => {
  page()
  fireEvent.click(screen.getByRole("button", { name: "Добавить" }))
  const dialog = within(screen.getByRole("dialog"))
  expect(dialog.getByRole("checkbox", { name: /План поездки/ }).hasAttribute("disabled")).toBe(true)
  fireEvent.click(dialog.getByRole("checkbox", { name: /^Цель/ }))
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "глаголы" } })
  fireEvent.click(dialog.getByRole("checkbox", { name: /Повторить/ }))
  fireEvent.click(dialog.getByText("Добавить · 2"))
  expect(state.write).toHaveBeenCalledWith("PUT", "", {
    items: [
      { kind: "goal", id: "g", version: null },
      { kind: "milestone", id: "m", version: null },
    ],
    zone: 4,
  })
})
it("preselects the goal from navigation without saving automatically", () => {
  page({ kind: "goal", id: "g" })
  const dialog = within(screen.getByRole("dialog"))
  expect(state.write).not.toHaveBeenCalled()
  fireEvent.click(dialog.getByText("Сделать сейчас"))
  fireEvent.click(dialog.getByText("Добавить · 1"))
  expect(state.write).toHaveBeenCalledWith("PUT", "", {
    items: [{ kind: "goal", id: "g", version: null }],
    zone: 0,
  })
})
