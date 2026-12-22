import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { markOnline, markStartedOffline } from "@/shared/lib/pwa"
import { SleepPage } from "@/pages/sleep/ui/SleepPage"
import { MoodPage } from "@/pages/mood/ui/MoodPage"
import { MatrixPage } from "@/pages/matrix/ui/MatrixPage"

vi.mock("@/shared/lib/auth", () => ({ useSession: () => ({ data: { user: { id: "owner" } } }) }))
vi.mock("@/shared/ui/use-mobile", () => ({ useIsMobile: () => true }))
vi.mock("@/entities/task", () => ({ useTasks: () => ({ tasks: [] }) }))
vi.mock("@/entities/goal", () => ({ useGoals: () => ({ goals: [] }) }))

afterEach(() => {
  cleanup()
  markOnline()
  vi.unstubAllGlobals()
})

it.each([SleepPage, MoodPage, MatrixPage])("keeps offline tracker details behind the info button in %s", async Page => {
  localStorage.setItem("mytracker-language", "ru")
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  markStartedOffline()
  render(<MemoryRouter><LanguageProvider><Page /></LanguageProvider></MemoryRouter>)
  expect(screen.getByText("Нужна сеть")).toBeTruthy()
  expect(screen.queryByText(/нужно подключение/)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Что доступно без сети" }))
  expect(await screen.findByText(/нужно подключение/)).toBeTruthy()
})
