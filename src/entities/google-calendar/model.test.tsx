import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { parseISO } from "date-fns"
import { GoogleCalendarProvider } from "./Provider"
import { CalendarWarning } from "./ui"
import { LanguageProvider } from "@/shared/lib/i18n"
import { onDay, useGoogleCalendar, useMeetings } from "./model"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("keeps all-day dates exclusive and clips overnight meetings in local time", () => {
  const event = { id: "1", title: "", start: "2026-12-29", end: "2026-12-30" }
  const date = parseISO(event.start)
  expect(onDay(event, date)?.time).toBe("")
  expect(onDay(event, parseISO(event.end))).toBeNull()
  const timed = { ...event, start: new Date(2026, 11, 29, 23, 30).toISOString(),
    end: new Date(2026, 11, 30, 1, 15).toISOString() }
  expect(onDay(timed, date)).toMatchObject({ time: "23:30", until: "24:00" })
  expect(onDay(timed, parseISO(event.end))).toMatchObject({ time: "00:00", until: "01:15" })
})

function View() {
  const calendar = useGoogleCalendar()!
  const date = new Date(2026, 11, 29)
  const { events, stale } = useMeetings(date, date, true)
  return <>
    <button onClick={() => void calendar.save("personal", { activate: true })}>Switch</button>
    <p>{events.map(e => e.title).join()}</p>
    {stale && <CalendarWarning />}
  </>
}

it("shows a reconnect action hint with the last known schedule", async () => {
  const settings = { active: "home", enabled: true, sources: [
    { id: "home", visible: true, today: true, selected: ["cal"], reconnect: true },
  ] }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(url.includes("/events?")
    ? { stale: true, events: [{ title: "Dinner" }] } : settings)))
  render(<LanguageProvider><GoogleCalendarProvider owner="user"><View /></GoogleCalendarProvider></LanguageProvider>)
  await screen.findByText("Dinner")
  expect(screen.getByRole("status").textContent).toMatch(/Переподключите|Reconnect/)
})

it("reconciles an account switch on another device when the page becomes visible", async () => {
  let active = "work"
  const send = vi.fn(async (url: string) => {
    if (url.includes("/events?")) return Response.json({ events: [{ title: url.includes("/work/") ? "Office" : "Dinner" }] })
    return Response.json({ active, enabled: true, sources: ["work", "personal"].map(id =>
      ({ id, selected: [id], visible: true, today: true })) })
  })
  vi.stubGlobal("fetch", send)
  render(<GoogleCalendarProvider owner="user"><View /></GoogleCalendarProvider>)
  await screen.findByText("Office")
  active = "personal"
  fireEvent(document, new Event("visibilitychange"))
  await screen.findByText("Dinner")
  expect(screen.queryByText("Office")).toBeNull()
})

it("ignores a late work response after selecting a personal account", async () => {
  let active = "work"
  let finish!: (value: Response) => void
  const late = new Promise<Response>(resolve => { finish = resolve })
  const send = vi.fn(async (url: string, init: RequestInit) => {
    if (url.includes("/work/events")) return late
    if (url.includes("/personal/events")) return Response.json({ events: [{ title: "Dinner" }] })
    if (init.method === "PATCH") active = "personal"
    return Response.json({ active, enabled: true, sources: ["work","personal"].map(id =>
      ({ id, selected: [id], visible: true, today: true })) })
  })
  vi.stubGlobal("fetch", send)
  render(<GoogleCalendarProvider owner="user"><View /></GoogleCalendarProvider>)
  await waitFor(() => expect(send.mock.calls.some(([url]) => url.includes("/work/events"))).toBe(true))
  fireEvent.click(screen.getByText("Switch"))
  await screen.findByText("Dinner")
  finish(Response.json({ events: [{ title: "Office" }] }))
  await new Promise(resolve => setTimeout(resolve, 10))
  expect(screen.queryByText("Office")).toBeNull()
  expect(screen.getByText("Dinner")).toBeTruthy()
})
