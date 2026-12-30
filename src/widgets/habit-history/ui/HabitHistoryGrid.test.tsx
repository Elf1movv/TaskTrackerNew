import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { it, expect, vi, afterEach } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { HabitHistoryGrid } from "./HabitHistoryGrid"
import { MobileHabitsView } from "./mobile/MobileHabitsView"
vi.mock("./HabitHistoryChart", () => ({ HabitHistoryChart: () => <div data-testid="chart" /> }))
const api = vi.hoisted(() => ({ toggleHabit: vi.fn(async () => {}), moveHabitToGroup: vi.fn() }))
vi.mock("@/entities/habit", async original => ({
  ...(await original<typeof import("@/entities/habit")>()),
  useHabits: () => api,
}))
vi.mock("@/entities/habit-group", async original => ({
  ...(await original<typeof import("@/entities/habit-group")>()),
  useHabitGroups: () => ({
    habitGroups: [
      { id: "1", title: "Утро", icon: "🌅" },
      { id: "2", title: "Вечер", icon: "🌙" },
    ],
  }),
}))
vi.mock("@/features/habit/group-dnd", () => ({ useHabitGroupDnd: () => ({}), useHabitRowDnd: () => ({}) }))
vi.mock("@/features/delete-habit", () => ({ DeleteHabitButton: () => null }))
vi.mock("@/features/habit-form", () => ({
  HabitForm: ({ lockedGroupId }: { lockedGroupId: string }) => <span>Block {lockedGroupId}</span>,
}))

const habits = ["Вода", "Зарядка"].map((title, i) => ({
  id: String(i),
  title,
  groupId: "1",
  icon: "💧",
  activeDays: [0, 1, 2, 3, 4, 5, 6],
  color: i ? "#c46728" : "#123456",
  completedDates: [],
  updatedAt: "",
  createdAt: "",
}))
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.clearAllMocks()
  vi.useRealTimers()
})
function show(mobile: boolean) {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(2026, 11, 29, 12))
  localStorage.setItem("mytracker-language", "ru")
  const Grid = mobile ? MobileHabitsView : HabitHistoryGrid
  render(
    <MemoryRouter>
      <LanguageProvider>
        <Grid habits={habits} />
      </LanguageProvider>
    </MemoryRouter>,
  )
}
for (const mobile of [true, false]) {
  const mode = mobile ? "phone" : "desktop"
  it(mode + " keeps each habit's color across all periods", () => {
    show(mobile)
    for (const period of ["Неделя", "День", "Месяц", "Год"]) {
      fireEvent.click(screen.getByRole("button", { name: period }))
      for (const habit of habits) {
        const row = document.querySelector<HTMLElement>(`[data-onboarding-habit="${habit.id}"]`)!
        expect(row.style.getPropertyValue("--habit")).toBe(habit.color)
        if (!mobile && period === "Год") {
          expect(row.querySelector(`circle[stroke="${habit.color}"]`)).toBeTruthy()
        }
      }
    }
  })
  it(mode + " retains selection and chart placement through year drill-down", () => {
    show(mobile)
    const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))
    fireEvent.click(document.querySelector("summary")!)
    fireEvent.click(within(document.querySelector("details")!).getByRole("button", { name: "Вода" }))
    if (!mobile) click("Показать график справа")
    click("Скрыть график")
    expect(document.querySelector("[data-habit-layout-toggle]")).toBeNull()
    expect(document.querySelector("[data-habit-overview]")).toBeNull()
    click("Год")
    click(/Открыть январь 2026/i)
    expect(document.querySelector("[data-period-label]")?.textContent).toMatch(/январь 2026/i)
    expect(document.querySelectorAll("[data-onboarding-habit]")).toHaveLength(1)
    click("Показать график")
    expect(document.querySelector("[data-habit-overview]")).toBeTruthy()
    if (!mobile) expect(document.querySelector("[data-habit-layout=side]")).toBeTruthy()
  })
  it(mode + " toggles today's date by name and edits only by pencil", () => {
    show(mobile)
    const row = within(document.querySelector<HTMLElement>("[data-onboarding-habit]")!)
    const cells = document.querySelectorAll("[data-week-cell]")
    expect(cells[0].getAttribute("data-week-cell")).toBe("2026-12-28")
    expect(cells[2].hasAttribute("disabled")).toBe(true)
    fireEvent.click(row.getByText("Вода"))
    expect(api.toggleHabit).toHaveBeenCalledWith("0", "2026-12-29")
    expect(screen.queryByRole("dialog")).toBeNull()
    fireEvent.click(row.getByRole("button", { name: /Редактировать привычку/ }))
    expect(screen.getByRole("dialog")).toBeTruthy()
  })
}
