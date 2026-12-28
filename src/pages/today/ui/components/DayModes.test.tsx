import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { it, expect, vi, afterEach } from "vitest"
import { DayTasks, Schedule } from "./DayModes"
const day = "2026-12-28"
const save = vi.hoisted(() => vi.fn())
vi.mock("@/shared/lib/i18n", () => ({ useLanguage: () => ({ language: "ru" }) }))
vi.mock("@/shared/lib/pwa", () => ({ useIsOffline: () => false }))
vi.mock("@/entities/task", () => ({
  useTasks: () => ({ tasks: [{ id: "1", title: "Без даты", completed: false }], isLoaded: true }),
}))
vi.mock("@/entities/calendar-plan", () => ({
  usePlans: () => ({
    plans: [
      { id: "p", date: day, title: "Встреча", time: "13:00" },
      { id: "x", date: day, title: "Отложено", onHold: true },
    ],
    isLoaded: true,
  }),
}))
vi.mock("../../connectors", () => ({
  useTodayContext: () => ({
    reminders: [{ id: "r", date: day, title: "Позвонить", time: "09:00" }],
    remindersLoaded: true,
  }),
}))
vi.mock("@/entities/goal", async original => ({
  ...(await original<typeof import("@/entities/goal")>()),
  useGoals: () => ({
    saveTree: save,
    goals: [
      {
        id: "g",
        title: "Курс",
        milestones: [],
        subgoals: [
          {
            id: "p",
            title: "Тема",
            milestones: [{ id: "c", title: "Урок", completed: false, dueDate: day }],
          },
        ],
      },
    ],
  }),
}))
afterEach(() => {
  cleanup()
  localStorage.clear()
})
it("sorts calendar entries and reminders and excludes paused plans", () => {
  render(
    <MemoryRouter>
      <Schedule day={day} />
    </MemoryRouter>,
  )
  expect(screen.getAllByRole("link").map(e => e.querySelector("b")?.textContent)).toEqual([
    "Позвонить",
    "Встреча",
  ])
})
it("finds deadlines on children and saves the parent", () => {
  render(
    <MemoryRouter>
      <DayTasks day={day} focus={false} />
    </MemoryRouter>,
  )
  expect(screen.queryByText("Без даты")).toBeNull()
  fireEvent.click(screen.getByText(/Подзадачи/))
  fireEvent.click(screen.getByRole("checkbox", { name: "Урок" }))
  expect(save.mock.calls[0][2][0].milestones[0].completed).toBe(true)
})
it("scopes focus by day and account", () => {
  const show = (id: string, d: string) =>
    render(
      <MemoryRouter>
        <DayTasks userId={id} day={d} focus />
      </MemoryRouter>,
    )
  const first = show("a", day)
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" })
  fireEvent.click(screen.getByRole("option", { name: /Без даты/ }))
  first.unmount()
  for (const [id, d, v] of [
    ["a", day, "t:1"],
    ["b", day, ""],
    ["a", "2026-12-29", ""],
  ]) {
    const r = show(id, d)
    expect(screen.getByRole("combobox").textContent?.includes("Без даты")).toBe(!!v)
    r.unmount()
  }
})
