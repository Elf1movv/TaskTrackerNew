import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { useSleep } from "@/entities/sleep"
import { LanguageProvider } from "@/shared/lib/i18n"
import { TodaySleep } from "./TodaySleep"

vi.mock("@/shared/lib/auth", () => ({ useSession: () => ({ data: { user: { id: "owner" } } }) }))
vi.mock("@/shared/lib/pwa", () => ({
  isOfflineMode: () => false,
  useIsOffline: () => false,
  isNetworkError: () => false,
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

function Card({ desktop }: { desktop: boolean }) {
  return <TodaySleep sleep={useSleep("2025-01-02")} desktop={desktop} />
}

it.each([true, false])("shows a week but totals just the wake day, desktop=%s", async desktop => {
  localStorage.setItem("mytracker-language", "en")
  const night = { kind: "main", endZone: "UTC", goalMinutes: 480, quality: 4 }
  const entries = [
    { ...night, kind: "nap", startAt: "2025-01-02T12:00Z", endAt: "2025-01-02T12:30Z" },
    { ...night, startAt: "2025-01-01T23:30Z", endAt: "2025-01-02T06:45Z" },
    { ...night, startAt: "2024-12-31T23:00Z", endAt: "2025-01-01T07:00Z" },
  ]
  const api = vi.fn(async () => Response.json({ entries, goalMinutes: 480 }))
  vi.stubGlobal("fetch", api)
  render(
    <MemoryRouter>
      <LanguageProvider>
        <Card desktop={desktop} />
      </LanguageProvider>
    </MemoryRouter>,
  )
  expect(await screen.findByText("7 h 45 min")).toBeTruthy()
  expect(screen.getByText("Main · 7:15")).toBeTruthy()
  expect(screen.getByText("8:00")).toBeTruthy()
  expect(screen.getByRole("link", { name: /Seven days of sleep/ }).children).toHaveLength(7)
  expect(api).toHaveBeenCalledWith(
    expect.stringMatching(/sleep\?today=2025-01-02&week=1$/),
    expect.anything(),
  )
})
