import { MemoryRouter } from "react-router"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { DesktopToday } from "./DesktopToday"

vi.mock("../connectors", () => ({ useTodayContext: () => ({}) }))
vi.mock("@/widgets/matrix-summary", () => ({ MatrixSummary: () => null }))
vi.mock("@/entities/mood", () => ({ useMood: () => ({ showToday: true }) }))
vi.mock("@/entities/sleep", () => ({ useSleep: () => ({ showToday: true }) }))
vi.mock("@/features/goal-form", () => ({ GoalForm: () => null }))
vi.mock("@/widgets/notes-card", () => ({ NotesCard: () => null }))
vi.mock("@/widgets/reminder-summary", () => ({ ReminderSummary: () => null }))
vi.mock("@/widgets/habit-tracker-grid", () => ({ HabitTrackerGrid: () => null }))
vi.mock("@/widgets/goal-progress-summary", () => ({ GoalProgressSummary: () => null }))
vi.mock("./components/TodayMood", () => ({ TodayMood: () => null }))
vi.mock("./components/TodaySleep", () => ({ TodaySleep: () => null }))
vi.mock("@/shared/lib/dnd", () => ({ useDragItem: () => ({}), useDropTarget: () => ({}) }))
afterEach(() => {
  cleanup()
  localStorage.clear()
})
vi.mock("./components/DayModes", async original => ({
  ...(await original<typeof import("./components/DayModes")>()),
  DayTasks: () => <span>Tasks panel</span>,
  Schedule: () => <span>Schedule panel</span>,
}))
it.each([true, false])("keeps fixed cards and switches modes, notebook open=%s", descriptionOpen => {
  localStorage.setItem("mytracker-language", "en")
  localStorage.setItem(
    "mytracker:desktop-today-layout:local",
    JSON.stringify({ order: ["matrix", "notes"], descriptionOpen }),
  )
  render(
    <MemoryRouter>
      <LanguageProvider>
        <DesktopToday />
      </LanguageProvider>
    </MemoryRouter>,
  )
  expect(document.querySelector("[data-today-arrange]")).toBeNull()
  expect(Array.from(document.querySelectorAll("[data-block]"), e => e.getAttribute("data-block"))).toEqual([
    "notes",
    "reminders",
    "goals",
    "habits",
    "sleep",
    "mood",
    "matrix",
  ])
  fireEvent.click(screen.getByText("Daily focus"))
  expect(screen.getByText("Tasks panel")).toBeTruthy()
  fireEvent.click(screen.getByText("Timeline"))
  expect(screen.getByText("Schedule panel")).toBeTruthy()
  fireEvent.click(screen.getByText("Overview"))
  expect(screen.queryByText("Tasks panel")).toBeNull()
})
