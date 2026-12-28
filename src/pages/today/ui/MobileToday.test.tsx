import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { markOnline, markStartedOffline } from "@/shared/lib/pwa"
import { MemoryRouter } from "react-router"
import type { Reminder } from "@/entities/reminder"
import { MobileToday } from "./MobileToday"

const state = vi.hoisted(() => ({ reminders: [] as Reminder[] }))
vi.mock("../connectors", () => ({ useTodayContext: () => ({ goals: [], ...state, remindersLoaded: true }) }))
vi.mock("@/widgets/goal-progress-summary", () => ({ GoalProgressSummary: () => null }))
vi.mock("@/entities/habit", () => ({ useHabits: () => ({ habits: [] }), selectHabitsOnDay: () => [] }))
vi.mock("@/entities/sleep", () => ({ useSleep: () => ({ showToday: false }) }))
vi.mock("@/widgets/matrix-summary", () => ({ MatrixSummary: () => <span>Matrix content</span> }))
vi.mock("@/entities/mood", () => ({ useMood: () => ({ showToday: false }) }))
vi.mock("@/entities/note", () => ({ useNotes: () => ({}) }))
vi.mock("@/entities/reminder", async original => ({
  ...(await original<typeof import("@/entities/reminder")>()),
  useReminders: () => ({}),
}))
vi.mock("./components/MobileTodayHabits", () => ({ TodayHabits: () => null }))
vi.mock("@/widgets/notes-card", () => ({
  NotesCard: () => null,
  NoteSavedStatus: () => null,
  useNoteConfirmation: () => [null, vi.fn()],
}))

afterEach(() => {
  state.reminders = []
  cleanup()
  markOnline()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it.each([
  ["notes", "Добавить заметку"],
  ["focus", "Добавить напоминание"],
])("opens the offline %s form from a lower block", async (block, name) => {
  localStorage.setItem("mytracker-language", "ru")
  localStorage.setItem(
    "mytracker:today-layout:local",
    JSON.stringify({
      order: ["habits", "focus", "notes"],
      focusMode: "reminders",
      collapsed: ["notes", "focus"],
    }),
  )
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  markStartedOffline()
  render(
    <MemoryRouter>
      <LanguageProvider>
        <MobileToday />
      </LanguageProvider>
    </MemoryRouter>,
  )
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
})

it("shows newly synchronized reminders after an empty snapshot until a mode is chosen", () => {
  localStorage.setItem("mytracker-language", "ru")
  const view = () => (
    <MemoryRouter>
      <LanguageProvider>
        <MobileToday />
      </LanguageProvider>
    </MemoryRouter>
  )
  const { rerender } = render(view())
  state.reminders = [
    {
      id: "sample",
      date: "2099-12-22",
      title: "Тест синхронизации",
      time: null,
      priority: "normal",
      completed: false,
      completedAt: null,
      updatedAt: "2026-12-22T00:00:00Z",
    },
  ]
  rerender(view())
  expect(screen.queryByText("Тест синхронизации")).toBeTruthy()
  fireEvent.click(screen.getByRole("button", { name: "Цели" }))
  rerender(view())
  expect(screen.queryByText("Тест синхронизации")).toBeNull()
})

it("keeps reminders discoverable in a collapsed goals card", () => {
  localStorage.setItem("mytracker-language", "ru")
  localStorage.setItem(
    "mytracker:today-layout:local",
    JSON.stringify({ focusMode: "goals", collapsed: ["focus"] }),
  )
  render(
    <MemoryRouter>
      <LanguageProvider>
        <MobileToday />
      </LanguageProvider>
    </MemoryRouter>,
  )
  const card = document.querySelector<HTMLElement>('[data-today-block="focus"]')!
  expect(within(card).getByRole("heading").textContent).toContain("Напоминания")
  fireEvent.click(card.querySelector("[data-today-collapse]")!)
  fireEvent.click(within(card).getByRole("button", { name: "Напоминания" }))
  expect(within(card).getByRole("button", { name: "Добавить напоминание" })).toBeTruthy()
})

it("appends Matrix to older layouts and remembers collapse without mounting its contents", () => {
  localStorage.setItem(
    "mytracker:today-layout:local",
    JSON.stringify({ order: ["habits", "notes", "focus"] }),
  )
  const view = () =>
    render(
      <MemoryRouter>
        <LanguageProvider>
          <MobileToday />
        </LanguageProvider>
      </MemoryRouter>,
    )
  const first = view()
  const blocks = document.querySelectorAll("[data-today-block]")
  const last = blocks[blocks.length - 1]
  expect(last.getAttribute("data-today-block")).toBe("matrix")
  expect(screen.getByText("Matrix content")).toBeTruthy()
  fireEvent.click(last.querySelector("[data-today-collapse]")!)
  expect(screen.queryByText("Matrix content")).toBeNull()
  first.unmount()
  view()
  expect(screen.queryByText("Matrix content")).toBeNull()
})
