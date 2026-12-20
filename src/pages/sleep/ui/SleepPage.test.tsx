import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { SleepPage } from "./SleepPage"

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

function show() {
  localStorage.setItem("mytracker-language", "en")
  const api = vi.fn(async () => Response.json({ entries: [], goalMinutes: 480 }))
  vi.stubGlobal("fetch", api)
  render(
    <MemoryRouter>
      <LanguageProvider>
        <SleepPage />
      </LanguageProvider>
    </MemoryRouter>,
  )
  return api
}

it("retains the chosen period across all four charts", async () => {
  show()
  const button = (name: string) => screen.getByRole("button", { name })
  await screen.findByText("Sleep statistics")
  fireEvent.click(button("Month"))
  fireEvent.click(button("Previous period"))
  const period = button("Previous period").parentElement!.textContent
  for (const name of ["Schedule", "Quality", "Calendar", "Duration"]) {
    fireEvent.click(button(name))
    expect(button(name).getAttribute("aria-pressed")).toBe("true")
    expect(button("Month").getAttribute("aria-pressed")).toBe("true")
    expect(button("Previous period").parentElement!.textContent).toBe(period)
  }
})

it("starts a single interval and refreshes the server snapshot", async () => {
  const api = show()
  const start = await screen.findByRole("button", { name: "Start sleep" })
  fireEvent.click(start)
  fireEvent.click(start)
  await waitFor(() => expect(api).toHaveBeenCalledTimes(3))
  expect(api).toHaveBeenNthCalledWith(
    2,
    expect.stringMatching(/\/sleep$/),
    expect.objectContaining({
      method: "POST",
      headers: expect.objectContaining({ "X-Sleep-Owner": "owner" }),
      body: expect.stringContaining('"endAt":null'),
    }),
  )
})

it("saves a manual nap with its score, then renders the refreshed history", async () => {
  const api = show()
  await screen.findByText("Sleep statistics")
  fireEvent.click(screen.getByRole("button", { name: "Add sleep" }))
  const dialog = within(await screen.findByRole("dialog"))
  fireEvent.click(dialog.getByRole("button", { name: "Nap" }))
  fireEvent.click(dialog.getByRole("button", { name: "Rating 4/5" }))
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Afternoon rest" } })
  const saved = {
    id: "demo",
    kind: "nap",
    quality: 4,
    comment: "Afternoon rest",
    startZone: "UTC",
    endZone: "UTC",
    startAt: "2025-01-02T11:00:00.000Z",
    endAt: "2025-01-02T11:30:00.000Z",
  }
  api
    .mockResolvedValueOnce(Response.json(saved))
    .mockResolvedValueOnce(Response.json({ entries: [saved], goalMinutes: 480 }))
  fireEvent.click(dialog.getByRole("button", { name: "Save" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  expect(await screen.findByText("Afternoon rest")).toBeTruthy()
  expect(api).toHaveBeenNthCalledWith(
    2,
    expect.any(String),
    expect.objectContaining({
      method: "POST",
      body: expect.stringContaining('"kind":"nap","quality":4,"comment":"Afternoon rest"'),
    }),
  )
})
