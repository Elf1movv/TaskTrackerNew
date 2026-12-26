import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { SleepPage } from "./SleepPage"

const update = vi.fn()
const local = (value: string) => new Date(value).toISOString()
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const entry = {
  id: "night",
  startAt: local("2025-01-01T22:00"),
  endAt: local("2025-01-02T00:10"),
  startZone: zone,
  endZone: zone,
  kind: "main",
  goalMinutes: 480,
  quality: null,
  comment: "",
}
vi.mock("@/entities/sleep", () => ({
  useSleep: () => ({
    loaded: true,
    entries: [
      entry,
      {
        ...entry,
        id: "nap",
        kind: "nap",
        startAt: local("2025-01-02T12:00"),
        endAt: local("2025-01-02T12:30"),
      },
    ],
    update,
  }),
}))
vi.mock("@/shared/lib/i18n", () => ({ useLanguage: () => ({ language: "en", t: (key: string) => key }) }))
vi.mock("@/shared/lib/pwa", () => ({ useIsOffline: () => false }))
vi.mock("@/widgets/sleep-analytics", async original => ({
  ...(await original<typeof import("@/widgets/sleep-analytics")>()),
  SleepAnalytics: ({ onSelect }: { onSelect: (date: string) => void }) => (
    <button onClick={() => onSelect("2025-01-02")}>Jan 2</button>
  ),
}))
vi.mock("@/shared/ui/tracker-moment", () => ({
  TrackerMoment: ({ label, onChange }: { label: string; onChange: (value: string) => void }) => (
    <button type="button" onClick={() => onChange("2025-01-01T23:50")}>
      {label}
    </button>
  ),
}))
afterEach(cleanup)

it("keeps the original filter on failure and follows a successful change of wake date", async () => {
  render(
    <MemoryRouter>
      <SleepPage />
    </MemoryRouter>,
  )
  const sun = screen.getByRole("button", { name: "Light up the sun" })
  expect(screen.getByText("12:00 → 12:30")).toBeTruthy()
  fireEvent.click(sun)
  expect(sun.querySelector(".sky-sparks")).toBeTruthy()
  expect(update).not.toHaveBeenCalled()
  const heading = screen.getByText("Sleep history")
  heading.closest("section")!.scrollIntoView = vi.fn()
  fireEvent.click(screen.getByRole("button", { name: /Collapse/ }))
  expect(screen.getByRole("button", { name: /Expand/ }).getAttribute("aria-expanded")).toBe("false")
  fireEvent.click(screen.getByText("Jan 2"))
  expect(screen.getByText("To goal · 5:50")).toBeTruthy()
  expect(screen.getByText("Total · 2:40")).toBeTruthy()
  fireEvent.click(screen.getAllByLabelText("Edit")[1])
  const dialog = within(await screen.findByRole("dialog"))
  fireEvent.click(dialog.getByText(/Wake up · history date/))
  expect(dialog.getByText(/1 January 2025/)).toBeTruthy()
  update.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  fireEvent.click(dialog.getByText("Save"))
  await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
  expect(heading.textContent).toContain("2025-01-02")
  fireEvent.click(dialog.getByText("Save"))
  await vi.waitFor(() => expect(heading.textContent).toContain("2025-01-01"))
})
