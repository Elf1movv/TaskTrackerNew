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
it.each([true, false])(
  "swaps compact trackers, cancels and persists independently, notebook open=%s",
  descriptionOpen => {
    const key = "mytracker:desktop-today-layout:local"
    localStorage.setItem("mytracker-language", "en")
    localStorage.setItem(key, JSON.stringify({ order: [], descriptionOpen }))
    const show = () =>
      render(
        <LanguageProvider>
          <DesktopToday />
        </LanguageProvider>,
      )
    const card = (id: string) => document.querySelector<HTMLElement>('[data-block="' + id + '"]')!
    const arrange = () => fireEvent.click(document.querySelector("[data-today-arrange]")!)
    const move = (id: string, slot: number) =>
      fireEvent.change(card(id).querySelector("select")!, { target: { value: String(slot) } })
    const first = show()
    expect(card("sleep").nextElementSibling).toBe(card("mood"))
    expect(card("mood").nextElementSibling).toBe(card("matrix"))
    arrange()
    expect(document.querySelectorAll("[data-today-drag-handle]")).toHaveLength(7)
    move("matrix", 1)
    expect(card("matrix").dataset.slot).toBe("1")
    move("matrix", 6)
    move("mood", 1)
    expect(card("reminders").dataset.slot).toBe("5")
    fireEvent.click(screen.getByText("Cancel"))
    expect(card("mood").dataset.slot).toBe("5")
    arrange()
    move("mood", 4)
    fireEvent.click(screen.getByText("Done"))
    first.unmount()
    show()
    expect(card("sleep").dataset.slot).toBe("5")
    expect(card("mood").dataset.slot).toBe("4")
    expect(card("mood").nextElementSibling).toBe(card("sleep"))
  },
)
