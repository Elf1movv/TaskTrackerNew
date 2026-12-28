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
  expect(document.querySelectorAll("[data-schedule-date]")).toHaveLength(2)
  expect(document.querySelectorAll("[data-schedule-time]")).toHaveLength(2)
  expect(document.querySelector('input[type="datetime-local"]')).toBeNull()
  expect(dialog.getByRole("button", { name: "Rating 4/5" }).querySelector("svg")).toBeTruthy()
  fireEvent.click(dialog.getByRole("button", { name: "Nap" }))
  expect(document.querySelectorAll("[data-schedule-date]")).toHaveLength(2)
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

function choose(field: string, index: number, value: string) {
  fireEvent.click(document.querySelectorAll("[data-schedule-" + field + "]")[index])
  const input = document.querySelector("[data-schedule-" + field + "-input]")!
  fireEvent.change(input, { target: { value } })
  fireEvent.keyDown(input, { key: "Enter" })
}

it("saves a main sleep from 01:00 to 06:00 on the same date", async () => {
  const api = show()
  await screen.findByText("Sleep statistics")
  fireEvent.click(screen.getByRole("button", { name: "Add sleep" }))
  const dialog = within(await screen.findByRole("dialog"))
  choose("date", 1, "2025-01-02")
  choose("time", 0, "23:00")
  choose("date", 0, "2025-01-02")
  choose("time", 0, "01:00")
  choose("time", 1, "06:00")
  expect(dialog.getByText(/2 January 2025/).textContent).toContain("5:00")
  fireEvent.click(dialog.getByRole("button", { name: "Save" }))
  await waitFor(() => expect(api).toHaveBeenNthCalledWith(2, expect.any(String), expect.objectContaining({
    body: expect.stringContaining(new Date("2025-01-02T01:00").toISOString()),
  })))
})

it("anchors both times to the chosen wake day across New Year", async () => {
  const api = show()
  await screen.findByText("Sleep statistics")
  fireEvent.click(screen.getByRole("button", { name: "Add sleep" }))
  const dialog = within(await screen.findByRole("dialog"))
  choose("date", 1, "2025-01-01")
  choose("time", 0, "23:30")
  choose("time", 1, "06:45")
  expect(dialog.getByText(/1 January 2025/).textContent).toContain("7:15")
  choose("time", 0, "10:44")
  expect(dialog.getByRole("alert").textContent).toContain("20 hours")
  expect(dialog.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true)
  choose("time", 0, "10:45")
  expect(dialog.getByText(/1 January 2025/).textContent).toContain("20:00")
  expect(dialog.getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(false)
  choose("time", 0, "00:30")
  expect(dialog.getByText(/1 January 2025/).textContent).toContain("6:15")
  choose("time", 0, "23:30")
  fireEvent.click(dialog.getByRole("button", { name: "Save" }))
  await waitFor(() =>
    expect(api).toHaveBeenNthCalledWith(
      2,
      expect.any(String),
      expect.objectContaining({
        body: expect.stringContaining(new Date("2024-12-31T23:30").toISOString()),
      }),
    ),
  )
})

it("uses the Pomodoro steppers and the shared checkbox for sleep settings", async () => {
  const api = show()
  fireEvent.click(await screen.findByRole("button", { name: "Goal and display" }))
  const hours = screen.getByRole("spinbutton", { name: "Hours" }) as HTMLInputElement
  expect(hours.value).toBe("8")
  fireEvent.click(screen.getByRole("button", { name: "Decrease · Hours" }))
  fireEvent.click(screen.getByRole("button", { name: "Increase · Minutes" }))
  expect(hours.value).toBe("7")
  const card = screen.getByRole("checkbox")
  expect(card.tagName).toBe("BUTTON")
  fireEvent.click(card)
  expect(card.getAttribute("aria-checked")).toBe("false")
  fireEvent.click(screen.getByRole("button", { name: "Save" }))
  await waitFor(() =>
    expect(api).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/sleep\/goal$/),
      expect.objectContaining({ body: '{"goalMinutes":421}' }),
    ),
  )
})
