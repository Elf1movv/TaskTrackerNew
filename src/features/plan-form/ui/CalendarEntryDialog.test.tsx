import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { markOnline, markStartedOffline } from "@/shared/lib/pwa"
import { getTodayKey } from "@/shared/lib/date"
import { CalendarEntryDialog } from "./CalendarEntryDialog"

const { addPlan, addReminder, updatePlan } = vi.hoisted(() => ({
  addPlan: vi.fn(),
  addReminder: vi.fn(),
  updatePlan: vi.fn(),
}))
vi.mock("@/entities/calendar-plan", () => ({ usePlans: () => ({ addPlan, updatePlan }) }))
vi.mock("@/entities/reminder", () => ({ useReminders: () => ({ addReminder }) }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  localStorage.setItem("mytracker-language", "en")
  addPlan.mockResolvedValue(true)
  addReminder.mockResolvedValue(true)
})
afterEach(() => {
  cleanup()
  markOnline()
  vi.unstubAllGlobals()
})

const button = (name: string) => screen.getByRole("button", { name })
const mark = (name: string) => screen.getByRole("checkbox", { name })
function create() {
  const close = vi.fn()
  render(
    <LanguageProvider>
      <CalendarEntryDialog date="2099-12-17" startTime="10:00" endTime="11:00" onClose={close} />
    </LanguageProvider>,
  )
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Visit" } })
  return close
}

// Rendering the full date picker in jsdom can exceed 5 s alongside other test files.
it("replaces a future date, rejects future typed dates and preserves the times", { timeout: 15_000 }, async () => {
  const close = create()
  fireEvent.click(mark("On hold"))
  expect(document.querySelector("[data-schedule-date]")).toBeNull()
  fireEvent.click(mark("Completed"))
  expect(mark("On hold").getAttribute("aria-checked")).toBe("false")
  expect(screen.getByRole("status").textContent).toContain("changed to today")
  const save = button("Save")
  fireEvent.click(document.querySelector("[data-schedule-date]")!)
  const input = await screen.findByPlaceholderText("YYYY-MM-DD")
  fireEvent.change(input, { target: { value: "2099-12-17" } })
  fireEvent.keyDown(input, { key: "Enter" })
  expect(input.isConnected).toBe(true)
  fireEvent.keyDown(input, { key: "Escape" })
  fireEvent.click(save)
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(addPlan).toHaveBeenCalledWith(
    expect.objectContaining({ completed: true, onHold: false, date: getTodayKey(), time: "10:00", endTime: "11:00" }),
  )
})

it("clears completion and omits scheduling for a held plan", async () => {
  const close = create()
  fireEvent.click(mark("Completed"))
  fireEvent.click(mark("On hold"))
  expect(mark("Completed").getAttribute("aria-checked")).toBe("false")
  fireEvent.click(button("Save"))
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(addPlan).toHaveBeenCalledWith(
    expect.objectContaining({ completed: false, onHold: true, date: null, time: null, endTime: null }),
  )
})

it("keeps the draft after failure and submits only once while pending", async () => {
  const close = create()
  fireEvent.click(mark("On hold"))
  fireEvent.click(button("Reminder"))
  fireEvent.click(mark("Completed"))
  addReminder.mockResolvedValueOnce(false)
  const save = button("Save")
  fireEvent.click(save)
  fireEvent.click(save)
  await screen.findByRole("alert")
  expect(addReminder).toHaveBeenCalledOnce()
  expect(close).not.toHaveBeenCalled()
  fireEvent.click(save)
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(addReminder).toHaveBeenLastCalledWith(
    expect.objectContaining({ title: "Visit", date: getTodayKey(), time: "10:00", completed: true }),
  )
})

it("keeps the scheduled day when completing an existing plan early", async () => {
  const record = {
    id: "p", title: "Visit", date: "2099-12-17", time: null, endTime: null, description: null,
    durationMinutes: 60, completed: false, onHold: false, createdAt: "", updatedAt: "",
  }
  updatePlan.mockImplementation((_id, _data, done) => done(true))
  const close = vi.fn()
  render(
    <LanguageProvider>
      <CalendarEntryDialog date={record.date} entry={{ kind: "plan", record }} onClose={close} />
    </LanguageProvider>,
  )
  fireEvent.click(mark("Completed"))
  fireEvent.click(button("Save"))
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(updatePlan.mock.calls[0][1]).toMatchObject({ date: record.date, completed: true })
})

it("allows offline plans and reminder creation", async () => {
  markStartedOffline()
  const close = create()
  expect(button("Reminder").hasAttribute("disabled")).toBe(false)
  fireEvent.click(button("Save"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(addPlan).toHaveBeenCalledOnce()
  expect(addReminder).not.toHaveBeenCalled()
})

it("submits a new offline reminder and explains the notification limit", async () => {
  markStartedOffline()
  const close = create()
  fireEvent.click(button("Reminder"))
  expect(screen.getByText(/Notifications require/)).toBeTruthy()
  fireEvent.click(button("Save"))
  await waitFor(() => expect(close).toHaveBeenCalled())
  expect(addReminder).toHaveBeenCalledWith(expect.objectContaining({ title: "Visit", time: "10:00" }))
  expect(addPlan).not.toHaveBeenCalled()
})
