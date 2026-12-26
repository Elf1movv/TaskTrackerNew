import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { useMood } from "@/entities/mood"
import { LanguageProvider } from "@/shared/lib/i18n"
import { TodayMood } from "./TodayMood"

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
  const location = useLocation()
  const mood = useMood("2026-12-26")
  return location.pathname === "/mood" ? (
    <p>Draft {location.state?.score}</p>
  ) : (
    <TodayMood mood={mood} desktop={desktop} />
  )
}
it.each([true, false])(
  "shows the latest mood privately and opens a draft only on rating, desktop=%s",
  async desktop => {
    localStorage.setItem("mytracker-language", "en")
    const api = vi.fn(async () =>
      Response.json({
        entries: [
          {
            score: 4,
            recordedAt: "2026-12-26T14:15:00Z",
            timeZone: "UTC",
            comment: "private note",
            factors: [],
          },
        ],
      }),
    )
    vi.stubGlobal("fetch", api)
    render(
      <MemoryRouter>
        <LanguageProvider>
          <Card desktop={desktop} />
        </LanguageProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText("4/5")).toBeTruthy()
    expect(screen.getByText("4/5").closest("section")?.style.backgroundImage).toContain("linear-gradient")
    expect(screen.getByRole("time").getAttribute("datetime")).toBe("2026-12-26T14:15:00Z")
    expect(screen.getByRole("time").textContent).toMatch(/02:15\s*PM/i)
    expect(screen.queryByText("private note")).toBeNull()
    fireEvent.click(screen.getByLabelText("Animate Mip"))
    expect(screen.getByText("4/5")).toBeTruthy()
    fireEvent.click(screen.getByLabelText("Rating 5/5"))
    expect(await screen.findByText("Draft 5")).toBeTruthy()
    expect(api).toHaveBeenCalledTimes(1)
    expect(api).toHaveBeenCalledWith(expect.stringMatching(/mood\?today=2026-12-26$/), expect.anything())
  },
)
