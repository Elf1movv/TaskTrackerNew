import { openPomodoro } from "./model/openPomodoro"
import { useTargets } from "./useTargets"
import { renderHook, waitFor, act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { Pomodoro } from "./Pomodoro"
import type { Action, Snapshot } from "./timer"
import { breakMessage } from "./messages"

vi.mock("@/entities/note", () => ({
  useNotes: () => ({
    notes: [
      { id: "n", title: "Write" },
      { id: "archive", title: "Archive", archivedAt: "yesterday" },
    ],
  }),
}))
const planner = vi.hoisted(() => ({ active: false, request: vi.fn() }))
vi.mock("@/entities/task", () => ({
  useTasks: () => ({
    requestPlanner: planner.active ? planner.request : undefined,
    tasks: [
      { id: "t", title: "Read", category: "Work" },
      { id: "d", title: "Finished", completed: true },
    ],
  }),
}))
vi.mock("@/entities/category", () => ({ useCategories: () => ({ categories: [{ name: "Work", id: "w" }] }) }))
vi.mock("@/entities/goal", async () => ({
  ...(await vi.importActual<typeof import("@/entities/goal")>("@/entities/goal")),
  useGoals: () => ({
    goals: [
      {
        id: "g",
        title: "Learn",
        progress: 0,
        milestones: [],
        subgoals: [{ id: "s", title: "Exam", milestones: [{ id: "p", title: "Essay" }] }],
      },
    ],
  }),
}))
vi.mock("@/entities/habit", () => ({
  useHabits: () => ({ habits: [{ id: "h", title: "Walk", groupId: "morning" }] }),
}))
vi.mock("@/entities/habit-group", () => ({
  useHabitGroups: () => ({ habitGroups: [{ id: "morning", title: "Morning" }] }),
  getHabitGroupTitle: (g: { title: string }) => g.title,
}))

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
  localStorage.clear()
  localStorage.setItem("mytracker-language", "en")
})
afterEach(() => {
  planner.active = false
  cleanup()
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView")
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  localStorage.clear()
})
async function openLinks() {
  await click("Link to entry")
  expect(screen.getByRole("button", { name: "Start focus" }).hasAttribute("disabled")).toBe(true)
  await click("Choose entry")
}
const view = (path: string, user = "one") => (
  <LanguageProvider>
    <Pomodoro key={user} userId={user} path={path} />
  </LanguageProvider>
)

const preset = {
  id: "classic",
  name: "classic",
  work: 25,
  break: 5,
  cycles: 4,
  autoBreak: true,
  autoWork: false,
  quotes: true,
}
const frequencies: number[] = []
const tone = vi.fn()
function setup(active = false) {
  const timer = {
    id: "a",
    section: "tasks" as const,
    itemId: "t",
    scenario: preset,
    cycle: 1,
    planned: 1500000,
    rest: false,
    remaining: 1500000,
    end: Date.now() + 1500000,
    waiting: false,
  }
  const state: Snapshot["state"] = {
    custom: [],
    selected: "classic",
    sound: true,
    timer: active ? timer : null,
  }
  let version = 0
  const commands: Action[] = []
  tone.mockClear()
  frequencies.length = 0
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running"
      currentTime = 0
      close = async () => {}
      createOscillator = () => {
        const frequency = { value: 0 }
        return {
          frequency,
          connect: vi.fn(),
          start: () => {
            frequencies.push(frequency.value)
            tone()
          },
          stop: vi.fn(),
        }
      }
      createGain = () => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      })
    },
  )
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.includes("/history?")) return Response.json([])
    if (init.body) {
      const c = JSON.parse(String(init.body)).command
      commands.push(c)
      version++
      if (c.type === "start") state.timer = timer
      if (c.type === "pause") state.timer = { ...timer, end: null }
      if (c.type === "resume") state.timer = timer
      if (c.type === "stop") state.timer = null
      if (c.type === "sound") state.sound = c.enabled
    }
    return Response.json({ state, version, presets: [preset], now: Date.now() })
  })
  return { state, commands }
}
async function click(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(await screen.findByRole("button", { name }))
  })
}
it.each([
  ["/today", "Tasks", "Work", "Read", "tasks", "t"],
  ["/tasks", "Habits", "Morning", "Walk", "habits", "h"],
  ["/goals", "Notes", "", "Write", "today", "n"],
  ["/habits", "Goals", "Learn", "Select this goal", "goals", "g"],
])("links across sections from %s", async (path, root, folder, label, section, itemId) => {
  const { commands } = setup()
  render(view(path))
  await click("Pomodoro")
  await openLinks()
  await click(root)
  if (folder) await click(folder)
  await click(label)
  await click("Start focus")
  expect(commands[0]).toMatchObject({ section, itemId })
})
it("changes the backdrop without issuing timer commands and freezes on pause", async () => {
  const { commands } = setup()
  render(view("/today"))
  await click("Pomodoro")
  const picker = screen.getByRole("combobox", { name: "Timer background · Waves" })
  fireEvent.keyDown(picker, { key: "ArrowDown" })
  expect(await screen.findAllByRole("option")).toHaveLength(4)
  fireEvent.click(screen.getByRole("option", { name: "Flow" }))
  expect(localStorage.getItem("mytracker-pomodoro-background")).toBe("flow")
  await click("Start focus")
  await click(/Pomodoro ·/)
  await click("Animate background")
  const panel = screen.getByRole("button", { name: "Animate background" })
  expect(panel.getAttribute("data-scene")).toBe("flow")
  const phase = panel.style.getPropertyValue("--scene-phase")
  expect(parseFloat(phase)).toBeGreaterThan(-2)
  expect(parseFloat(phase)).toBeLessThanOrEqual(0)
  expect(panel.querySelector("i")).toBeTruthy()
  expect(commands).toHaveLength(1)
  await click("Pause")
  expect(panel.getAttribute("data-paused")).toBe("true")
  await click("Resume")
  expect(panel.getAttribute("data-paused")).toBe("false")
  expect(panel.style.getPropertyValue("--scene-phase")).toBe(phase)
})

it("syncs commands without browser writes and plays distinct cues", async () => {
  const { commands } = setup()
  const app = render(view("/tasks"))
  await click("Pomodoro")
  await openLinks()
  await click("Tasks")
  await click("Work")
  await click("Read")
  await click("Start focus")
  expect(commands[0]).toMatchObject({ section: "tasks", itemId: "t", scenario: "classic" })
  expect(tone).toHaveBeenCalledTimes(2)
  app.rerender(view("/calendar"))
  expect(screen.queryByRole("button")).toBeNull()
  app.rerender(view("/today"))
  await click(/Pomodoro ·/)
  expect(screen.getByText("Read")).toBeTruthy()
  expect(screen.getAllByRole("timer").length).toBeGreaterThan(0)
  await click("Pause")
  expect(tone).toHaveBeenCalledTimes(3)
  await click("Resume")
  expect(tone).toHaveBeenCalledTimes(4)
  await click("Stop")
  expect(tone).toHaveBeenCalledTimes(6)
  expect(localStorage.getItem("mytracker:pomodoro:one")).toBeNull()
})
it("restores a break after reload, tests sound and saves mute", async () => {
  const { state, commands } = setup(true)
  state.timer!.rest = true
  render(view("/habits"))
  await screen.findByRole("button", { name: /Pomodoro ·/ })
  fireEvent.pointerDown(window)
  await click(/Pomodoro ·/)
  expect(screen.queryByText(breakMessage("a", "en"))).toBeNull()
  await click("Pomodoro details")
  expect(screen.getByText(breakMessage("a", "en"))).toBeTruthy()
  fireEvent.keyDown(document.activeElement!, { key: "Escape" })
  await click("Test sound")
  expect(tone).toHaveBeenCalledTimes(3)
  await click("Timer sound")
  expect(commands[commands.length - 1]).toEqual({ type: "sound", enabled: false })
  expect(screen.queryByText("Test sound")).toBeNull()
})
it("reports playback failure and edits a custom scenario", async () => {
  const { commands } = setup()
  vi.stubGlobal("AudioContext", undefined)
  render(view("/today"))
  await click("Pomodoro")
  await click("Test sound")
  expect(screen.getByRole("alert")).toBeTruthy()
  await click("Create scenario")
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Sprint" } })
  fireEvent.change(screen.getAllByRole("spinbutton")[0], { target: { value: "10" } })
  expect(screen.getByText("Total 0 h 55 min")).toBeTruthy()
  await click("Save")
  expect(commands[commands.length - 1]).toMatchObject({
    type: "save",
    scenario: { work: 10, name: "Sprint" },
  })
})

it.each([true, false])("unlocks after reload and respects sound=%s at zero in Calendar", async enabled => {
  vi.useFakeTimers()
  const { state } = setup(true)
  state.sound = enabled
  state.timer!.end = Date.now() + 1500
  await act(async () => {
    render(view("/calendar"))
  })
  fireEvent.pointerDown(window)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2000)
  })
  expect(tone).toHaveBeenCalledTimes(enabled ? 3 : 0)
})
it("refreshes on focus and shows synced statistics", async () => {
  const { state } = setup(true)
  render(view("/today"))
  await screen.findByRole("button", { name: /Pomodoro ·/ })
  state.timer = null
  await act(async () => {
    fireEvent.focus(window)
  })
  await click("Pomodoro")
  await click("Statistics")
  expect(screen.getByText("Today")).toBeTruthy()
  await click("Week")
  await click("Month")
  expect(screen.queryByText(/History syncs/)).toBeNull()
  await click("Pomodoro details")
  expect(screen.getByText(/History syncs/)).toBeTruthy()
})

it("draws a continuous full ring and reserves settings for saved scenarios", async () => {
  const { state } = setup()
  state.custom = [{ ...preset, id: "mine", name: "Sprint" }]
  render(view("/today"))
  await click("Pomodoro")
  expect(
    screen.getByRole("dialog").querySelector("circle.stroke-primary")?.hasAttribute("stroke-dasharray"),
  ).toBe(false)
  const settings = screen.getByRole("button", { name: "Configure scenario" })
  expect(settings.hasAttribute("disabled")).toBe(true)
  fireEvent.keyDown(screen.getAllByRole("combobox")[0], { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: "Sprint" }))
  await click("Configure scenario")
  expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("Sprint")
})

it("steps the duration and cycles within bounds without submitting", async () => {
  const { commands } = setup()
  render(view("/today"))
  await click("Pomodoro")
  await click("Create scenario")
  const [work, rest, cycles] = screen.getAllByRole("spinbutton") as HTMLInputElement[]
  await click("Increase · Focus, min")
  await click("Decrease · Break, min")
  expect([work.value, rest.value]).toEqual(["26", "4"])
  fireEvent.change(cycles, { target: { value: "11" } })
  await click("Increase · Cycles")
  expect(cycles.value).toBe("12")
  expect(screen.getByRole("button", { name: "Increase · Cycles" }).hasAttribute("disabled")).toBe(true)
  fireEvent.change(work, { target: { value: "1" } })
  expect(screen.getByRole("button", { name: "Decrease · Focus, min" }).hasAttribute("disabled")).toBe(true)
  expect(commands).toHaveLength(0)
})

it("resumes a muted break without playing a cue", async () => {
  const { state, commands } = setup(true)
  state.sound = false
  state.timer!.rest = true
  state.timer!.end = null
  await act(async () => {
    render(view("/today"))
  })
  await click(/Pomodoro ·/)
  await click("Resume")
  expect(commands).toEqual([{ type: "resume" }])
  expect(tone).not.toHaveBeenCalled()
})

it("goes back a level, filters search and attaches a goal step", async () => {
  const { commands } = setup()
  render(view("/today"))
  await click("Pomodoro")
  await openLinks()
  await click("Goals")
  await click("Learn")
  await click("Exam")
  await click("Back")
  expect(screen.getByText("Select this goal")).toBeTruthy()
  const input = screen.getByRole("searchbox")
  for (const value of ["Archive", "Finished"]) {
    fireEvent.change(input, { target: { value } })
    expect(screen.getByText("No results")).toBeTruthy()
  }
  fireEvent.change(input, { target: { value: "ESSA" } })
  await click(/Essay/)
  await click("Start focus")
  expect(commands[0]).toMatchObject({ section: "goals", itemId: "g", subgoalId: "s", stepId: "p" })
})
it("prefills a habit, but omits its id when switching off linking", async () => {
  const { commands } = setup()
  render(view("/habits/h"))
  await click("Pomodoro")
  expect(screen.getByText("Walk")).toBeTruthy()
  await click("No link")
  expect(screen.queryByText("Walk")).toBeNull()
  await click("Start focus")
  expect(commands[0]).toMatchObject({ itemId: "" })
})
it("offers only available recent entries", async () => {
  const { commands, state } = setup()
  state.recent = [
    { section: "tasks", itemId: "d" },
    { section: "habits", itemId: "h" },
  ]
  render(view("/goals"))
  await click("Pomodoro")
  await openLinks()
  expect(screen.queryByText("Finished")).toBeNull()
  await click(/Walk/)
  await click("Start focus")
  expect(commands[0]).toMatchObject({ section: "habits", itemId: "h" })
})
it("starts a linked step from the matrix", async () => {
  const { commands } = setup()
  render(view("/matrix"))
  const target = { section: "goals" as const, itemId: "g", subgoalId: "s", stepId: "p" }
  await act(async () => openPomodoro(target))
  await click("Start focus")
  expect(commands[0]).toMatchObject(target)
})

it.each([
  { rest: false, cycle: 1, notes: [659.25, 523.25, 392] },
  { rest: true, cycle: 1, notes: [392, 523.25, 659.25, 784] },
  { rest: false, cycle: 4, notes: [784, 659.25, 523.25] },
])("sounds once at the deadline for rest=$rest cycle=$cycle", async ({ rest, cycle, notes }) => {
  const { state } = setup(true)
  const timer = state.timer!
  Object.assign(timer, { rest, cycle })
  render(view("/today"))
  await screen.findByRole("button", { name: /Pomodoro ·/ })
  fireEvent.pointerDown(window)
  vi.spyOn(Date, "now").mockReturnValue(timer.end! + 200)
  state.timer = { ...timer, waiting: true, remaining: 0, end: null }
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await act(async () => {
    fireEvent.focus(window)
  })
  expect(frequencies).toEqual(notes)
})

it.each([
  { delay: 100, sound: true, count: 3 },
  { delay: 6000, sound: true, count: 0 },
  { delay: 100, sound: false, count: 0 },
])(
  "handles a server transition before the tick at +$delay ms with sound=$sound",
  async ({ delay, sound, count }) => {
    const { state } = setup(true)
    state.sound = sound
    const timer = state.timer!
    render(view("/today"))
    await screen.findByRole("button", { name: /Pomodoro ·/ })
    fireEvent.pointerDown(window)
    vi.spyOn(Date, "now").mockReturnValue(timer.end! + delay)
    state.timer = {
      ...timer,
      id: "b",
      rest: true,
      planned: 300000,
      remaining: 300000,
      end: timer.end! + 300000,
    }
    await act(async () => {
      fireEvent.focus(window)
    })
    await act(async () => {
      fireEvent.focus(window)
    })
    expect(tone).toHaveBeenCalledTimes(count)
  },
)

it.each([
  { rest: false, button: "Start break", notes: [659.25, 523.25, 392] },
  { rest: true, button: "Start next focus", notes: [392, 523.25, 659.25, 784] },
])("plays the transition after confirming $button", async ({ rest, button, notes }) => {
  const { state, commands } = setup(true)
  Object.assign(state.timer!, { rest, end: null, remaining: 0, waiting: true })
  render(view("/today"))
  await screen.findByRole("button", { name: /Pomodoro ·/ })
  await click(/Pomodoro ·/)
  expect(tone).not.toHaveBeenCalled()
  await click(button)
  expect(commands).toContainEqual({ type: "next" })
  expect(frequencies).toEqual(notes)
})

it("loads targets outside the task page only while the timer is open", async () => {
  planner.active = true
  const fetcher = vi.fn(async (url: string) =>
    Response.json(
      url.includes("/tasks?")
        ? [{ title: "Off page", id: "elsewhere", category: "Work", completed: false }]
        : [],
    ),
  )
  vi.stubGlobal("fetch", fetcher)
  const hook = renderHook((open: boolean) => useTargets(open, false, "one"), {
    initialProps: false,
    wrapper: LanguageProvider,
  })
  expect(fetcher).not.toHaveBeenCalled()
  hook.rerender(true)
  await waitFor(() =>
    expect(hook.result.current.catalog.available.some(e => e.title === "Off page")).toBe(true),
  )
  expect(fetcher).toHaveBeenCalledTimes(2)
})
