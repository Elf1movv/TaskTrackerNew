import { render, screen, fireEvent, cleanup } from "@testing-library/react"
import { it, expect, vi, afterEach } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { HabitWeek } from "./HabitWeek"
const toggleHabit = vi.hoisted(() => vi.fn(async () => {}))
vi.mock("../model/habitContext", () => ({ useHabits: () => ({ toggleHabit }) }))
afterEach(cleanup)
it("marks the actual day and allows undo on a previous schedule", () => {
  render(
    <LanguageProvider>
      <div data-onboarding-habit="water">
        <HabitWeek
          today="2026-12-28"
          habit={{
            id: "water",
            groupId: "morning",
            activeDays: [1],
            title: "Water",
            icon: "💧",
            color: "#369",
            updatedAt: "",
            createdAt: "",
            completedDates: ["2026-12-22"],
          }}
        />
      </div>
    </LanguageProvider>,
  )
  const days = screen.getAllByRole("button")
  expect(days.length).toBe(7)
  expect(days[0].getAttribute("aria-pressed")).toBe("true")
  expect(days[1].hasAttribute("disabled")).toBe(true)
  fireEvent.click(days[0])
  expect(toggleHabit).toHaveBeenCalledWith("water", "2026-12-22")
})
