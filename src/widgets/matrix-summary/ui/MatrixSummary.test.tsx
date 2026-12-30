import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, it, expect, vi } from "vitest"
import { MemoryRouter, useLocation } from "react-router"
import { MatrixSummary } from "./MatrixSummary"

const state = vi.hoisted(() => ({ empty: false, failed: false, refresh: vi.fn() }))
vi.mock("@/shared/lib/i18n", () => ({ useLanguage: () => ({ language: "ru", t: () => "Матрица" }) }))
vi.mock("@/shared/lib/pwa", () => ({ useIsOffline: () => false }))
vi.mock("@/entities/task", () => ({
  useTasks: () => ({
    isLoaded: true,
    tasks: [
      { id: "a", completed: false },
      { id: "b", completed: true },
    ],
  }),
}))
vi.mock("@/entities/goal", () => ({
  useGoals: () => ({
    isLoaded: true,
    goals: [{ id: "g", progress: 25, milestones: [{ id: "m", completed: false }], subgoals: [] }],
  }),
}))
vi.mock("@/shared/lib/useTracker", () => ({
  useTracker: () => ({
    error: state.failed ? "Ошибка" : null,
    refresh: state.refresh,
    snapshot: {
      entries: state.empty
        ? []
        : [
            { kind: "task", id: "a", zone: 0 },
            { kind: "task", id: "b", zone: 0 },
            { kind: "goal", id: "g", zone: 1 },
            { kind: "milestone", id: "m", zone: 4 },
            { kind: "task", id: "missing", zone: 3 },
          ],
    },
  }),
}))
function Location() {
  const { pathname, state } = useLocation()
  return pathname === "/matrix" ? <p>Область {state?.matrixZone}</p> : <MatrixSummary desktop />
}
function page() {
  render(
    <MemoryRouter initialEntries={["/today"]}>
      <Location />
    </MemoryRouter>,
  )
}
afterEach(() => {
  cleanup()
  state.empty = state.failed = false
})
it("counts active references and opens the selected focus area", () => {
  page()
  expect(screen.getByRole("link", { name: /Сделать сейчас 1/ })).toBeTruthy()
  expect(screen.getByRole("link", { name: /Пересмотреть 0/ })).toBeTruthy()
  expect(screen.getByText("Не распределено · 1")).toBeTruthy()
  fireEvent.click(screen.getByRole("link", { name: /Запланировать 1/ }))
  expect(screen.getByText("Область 1")).toBeTruthy()
})
it("links directly to the inbox", () => {
  page()
  fireEvent.click(screen.getByText("Не распределено · 1"))
  expect(screen.getByText("Область 4")).toBeTruthy()
})
it("offers the board when empty", () => {
  state.empty = true
  page()
  expect(screen.getByText("Добавить дела").closest("a")?.getAttribute("href")).toBe("/matrix")
})
it("offers a retry instead of stale counts", () => {
  state.failed = true
  page()
  expect(screen.queryByText("Запланировать")).toBeNull()
  fireEvent.click(screen.getByText("Обновить"))
  expect(state.refresh).toHaveBeenCalledOnce()
})
