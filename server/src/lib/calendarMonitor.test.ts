import { afterEach, expect, it, vi } from "vitest"
import { createCalendarMonitor } from "./calendarMonitor.js"
import { sendEmail } from "./email.js"

vi.mock("./email.js", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it("counts distinct connections in a rolling window and throttles anonymous alerts", () => {
  vi.stubEnv("CALENDAR_ALERT_EMAIL", "alerts@example.invalid")
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  const report = createCalendarMonitor()
  report("old", 0)
  for (let i = 0; i < 10; i++) report("private-id-" + i % 4, 600001)
  expect(warn).not.toHaveBeenCalled()
  report("fifth", 600002)
  for (let i = 0; i < 10; i++) report("private-id-" + i, 600003)
  expect(warn).toHaveBeenCalledTimes(1)
  expect(sendEmail).toHaveBeenCalledTimes(1)
  expect(JSON.stringify([warn.mock.calls, vi.mocked(sendEmail).mock.calls])).not.toContain("private-id")
  for (let i = 0; i < 5; i++) report("private-id-" + i, 2400003)
  expect(warn).toHaveBeenCalledTimes(2)
})
