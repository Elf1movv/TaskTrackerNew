import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { markOnline, markStartedOffline } from "@/shared/lib/pwa"
import { MobileToday } from "./MobileToday"

vi.mock("../connectors", () => ({ useTodayContext: () => ({ goals: [], reminders: [], remindersLoaded: true }) }))
vi.mock("@/entities/habit", () => ({ useHabits: () => ({ habits: [] }), selectHabitsOnDay: () => [] }))
vi.mock("@/entities/sleep", () => ({ useSleep: () => ({ showToday: false }) }))
vi.mock("@/entities/mood", () => ({ useMood: () => ({ showToday: false }) }))
vi.mock("@/entities/note", () => ({ useNotes: () => ({}) }))
vi.mock("@/entities/reminder", async original => ({
  ...await original<typeof import("@/entities/reminder")>(), useReminders: () => ({}),
}))
vi.mock("./components/MobileTodayHabits", () => ({ MobileTodayHabits: () => null }))
vi.mock("@/widgets/notes-card", () => ({
  NotesCard: () => null, NoteSavedStatus: () => null, useNoteConfirmation: () => [null, vi.fn()],
}))

afterEach(() => {
  cleanup()
  markOnline()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it.each([["notes", "Добавить заметку"], ["focus", "Добавить напоминание"]])(
  "opens the offline %s form from a lower block", async (block, name) => {
    localStorage.setItem("mytracker-language", "ru")
    localStorage.setItem("mytracker:today-layout:local", JSON.stringify({
      order: ["habits", "focus", "notes"], focusMode: "reminders", collapsed: ["notes", "focus"],
    }))
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
    markStartedOffline()
    render(<LanguageProvider><MobileToday /></LanguageProvider>)
    const card = document.querySelector<HTMLElement>(`[data-today-block="${block}"]`)!
    const add = within(card).getByRole("button", { name })
    expect(add.classList.contains("size-11")).toBe(true)
    expect(add.classList.contains("bg-clip-content")).toBe(true)
    expect(card.querySelector("[hidden]")?.contains(add)).toBe(false)
    fireEvent.click(add)
    expect(card.querySelector("[hidden]")).toBeNull()
    const dialog = await screen.findByRole("dialog", { name })
    expect(within(dialog).getAllByRole("textbox").length).toBeGreaterThan(0)
    if (block === "focus") expect(within(dialog).getByText(/после синхронизации/)).toBeTruthy()
  },
)
