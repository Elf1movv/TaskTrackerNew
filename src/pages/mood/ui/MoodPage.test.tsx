import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { MoodPage } from "./MoodPage"

const create = vi.fn().mockResolvedValue(true)
vi.mock("@/shared/lib/pwa", () => ({ useIsOffline: () => false }))
vi.mock("@/entities/mood", async original => ({
  ...(await original<typeof import("@/entities/mood")>()),
  useMood: () => ({ entries: [], loaded: true, showToday: true, create }),
}))
afterEach(() => {
  cleanup()
  localStorage.clear()
  create.mockClear()
  vi.unstubAllGlobals()
})
function show(score?: number) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  localStorage.setItem("mytracker-language", "en")
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={[{ pathname: "/mood", state: { score } }]}>
        <MoodPage />
      </MemoryRouter>
    </LanguageProvider>,
  )
}
it("keeps Mip interactive without writing and requires explicit confirmation", async () => {
  show()
  fireEvent.click(screen.getByRole("button", { name: "Animate Mip" }))
  expect(screen.queryByRole("dialog")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Rating 4/5" }))
  const dialog = within(screen.getByRole("dialog"))
  expect(create).not.toHaveBeenCalled()
  expect(dialog.queryByLabelText("Comment")).toBeNull()
  fireEvent.click(dialog.getByText("Add mood"))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(create).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ score: 4, comment: "", factors: [] }),
  )
})
it("opens the Today preset and keeps the selected rating when expanding the form", () => {
  show(5)
  const dialog = within(screen.getByRole("dialog"))
  fireEvent.click(dialog.getByText("Factors, time and comment"))
  expect(dialog.getByLabelText("Comment")).toBeTruthy()
  expect(dialog.getByLabelText("Rating 5/5").getAttribute("aria-pressed")).toBe("true")
  expect(create).not.toHaveBeenCalled()
})
it("explains the calendar on demand and updates the tint before saving", async () => {
  show()
  fireEvent.click(screen.getByText("Calendar"))
  expect(screen.queryByText(/Each date shows/)).toBeNull()
  const help = screen.getByRole("button", { name: "Reading the statistics" })
  fireEvent.click(help)
  expect(await screen.findByText(/Each date shows/)).toBeTruthy()
  fireEvent.click(help)
  fireEvent.click(screen.getByLabelText("Rating 1/5"))
  const dialog = within(screen.getByRole("dialog"))
  const card = dialog.getByText(/1\/5/).closest("[style]") as HTMLElement
  const tint = card.style.backgroundColor
  expect(tint).toBeTruthy()
  expect(card.style.backgroundImage).toBe("")
  fireEvent.click(dialog.getByLabelText("Rating 5/5"))
  expect(card.style.backgroundColor).not.toBe(tint)
  expect(card.style.backgroundImage).toBe("")
  expect(create).not.toHaveBeenCalled()
})
