import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { it, expect, vi, afterEach } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { TodayHabits } from "./MobileTodayHabits"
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
const show = () => {
  localStorage.setItem("mytracker-language", "ru")
  render(
    <MemoryRouter>
      <LanguageProvider>
        <TodayHabits
          today="2026-12-28"
          habits={[
            {
              title: "Вода",
              id: "h",
              groupId: "1",
              activeDays: [0, 1, 2, 3, 4, 5, 6],
              icon: "💧",
              color: "#123456",
              completedDates: [],
              updatedAt: "",
              createdAt: "",
            },
          ]}
        />
      </LanguageProvider>
    </MemoryRouter>,
  )
}
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.clearAllMocks()
})
it("renders one weekly strip and sends the chosen date", () => {
  show()
  const cells = document.querySelectorAll("[data-week-cell]")
  expect(cells.length).toBe(7)
  fireEvent.click(cells[2])
  expect(api.toggleHabit).toHaveBeenCalledWith("h", "2026-12-24")
})
it("opens the app dialog and confirms a destination before moving", () => {
  show()
  fireEvent.click(screen.getByRole("button", { name: /Перенести привычку/ }))
  const box = within(screen.getByRole("dialog"))
  const move = box.getByRole("button", { name: "Перенести" })
  expect(move.hasAttribute("disabled")).toBe(true)
  fireEvent.keyDown(box.getByRole("combobox"), { key: "Enter" })
  fireEvent.click(screen.getByRole("option", { name: /Вечер/ }))
  expect(api.moveHabitToGroup).not.toHaveBeenCalled()
  fireEvent.click(move)
  expect(api.moveHabitToGroup).toHaveBeenCalledWith("h", "2")
})
it("opens creation for the chosen empty group", () => {
  show()
  fireEvent.click(screen.getAllByRole("button", { name: "Привычка" })[1])
  expect(screen.getByText("Block 2")).toBeTruthy()
})
