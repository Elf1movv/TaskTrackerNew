import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router"
import { openPomodoro } from "@/features/pomodoro"
import { MatrixPage } from "./MatrixPage"
const state = vi.hoisted(() => ({
  mobile: false,
  extra: [] as { kind: string; id: string; zone: number; version: string }[],
  toggleTask: vi.fn(),
  entry: { kind: "task", id: "t", zone: 1, version: "v" },
  write: vi.fn(async () => true),
}))
vi.mock("@/shared/lib/i18n", () => ({ useLanguage: () => ({ language: "ru", t: (x: string) => x }) }))
vi.mock("@/shared/lib/pwa", () => ({ useIsOffline: () => false }))
vi.mock("@/shared/ui/use-mobile", () => ({ useIsMobile: () => state.mobile }))
vi.mock("@/features/pomodoro", () => ({ openPomodoro: vi.fn() }))
vi.mock("@/entities/task", () => ({
  useTasks: () => ({
    toggleTask: state.toggleTask,
    isLoaded: true,
    tasks: [
      { id: "t", title: "План поездки", category: "Отдых", priority: "medium", completed: false },
      { id: "d", title: "Сдано", completed: true },
    ],
  }),
  PriorityDot: () => null,
  TaskDeadline: () => null,
}))
vi.mock("@/entities/goal", () => ({
  useGoals: () => ({
    isLoaded: true,
    goals: [
      {
        id: "g",
        title: "Изучить язык",
        progress: 0,
        milestones: [],
        subgoals: [
          {
            id: "s",
            title: "Грамматика",
            milestones: [{ id: "m", title: "Повторить глаголы", completed: false }],
          },
        ],
      },
    ],
  }),
  subgoalFraction: () => 0,
  GoalProgressBar: () => null,
}))
vi.mock("@/shared/lib/useTracker", () => ({
  useTracker: () => ({
    snapshot: {
      entries: [state.entry, { kind: "task", id: "d", zone: 0, version: "old" }, ...state.extra],
    },
    write: state.write,
  }),
}))
beforeEach(() => {
  state.mobile = false
  state.extra = []
  state.entry = { kind: "task", id: "t", zone: 1, version: "v" }
  state.toggleTask.mockClear()
  state.write.mockClear()
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
function Path() {
  const loc = useLocation()
  return <output>{loc.pathname + loc.search}</output>
}
function page(source?: object) {
  render(
    <MemoryRouter initialEntries={[{ pathname: "/matrix", state: source }]}>
      <MatrixPage />
      <Path />
    </MemoryRouter>,
  )
}
it("keeps all four placement options and removes only the reference on mobile", async () => {
  state.mobile = true
  page()
  fireEvent.click(screen.getByRole("button", { name: "Переместить · План поездки" }))
  const dialog = within(screen.getByRole("dialog"))
  expect(dialog.getByText("Сделать сейчас")).toBeTruthy()
  fireEvent.click(dialog.getByText("Убрать из матрицы"))
  expect(state.write).toHaveBeenCalledWith("PUT", "", {
    items: [{ kind: "task", id: "t", version: "v" }],
    zone: null,
  })
})
it("adds just the chosen goal and nested step and prevents duplicates", () => {
  page()
  fireEvent.click(screen.getByRole("button", { name: "Добавить" }))
  const dialog = within(screen.getByRole("dialog"))
  expect(dialog.getByRole("checkbox", { name: /План поездки/ }).hasAttribute("disabled")).toBe(true)
  fireEvent.click(dialog.getByRole("checkbox", { name: /^Цель/ }))
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "глаголы" } })
  fireEvent.click(dialog.getByRole("checkbox", { name: /Повторить/ }))
  fireEvent.click(dialog.getByText("Добавить · 2"))
  expect(state.write).toHaveBeenCalledWith("PUT", "", {
    items: [
      { kind: "goal", id: "g", version: null },
      { kind: "milestone", id: "m", version: null },
    ],
    zone: 4,
  })
})
it("preselects the goal from navigation without saving automatically", () => {
  page({ kind: "goal", id: "g" })
  const dialog = within(screen.getByRole("dialog"))
  expect(state.write).not.toHaveBeenCalled()
  fireEvent.click(dialog.getByText("Сделать сейчас"))
  fireEvent.click(dialog.getByText("Добавить · 1"))
  expect(state.write).toHaveBeenCalledWith("PUT", "", {
    items: [{ kind: "goal", id: "g", version: null }],
    zone: 0,
  })
})

it("completes tasks in the overview and focus using the original task action", () => {
  page()
  const button = () => screen.getAllByRole("button", { name: "Завершить · План поездки" })[0]
  fireEvent.click(button())
  expect(state.toggleTask).toHaveBeenCalledWith("t")
  expect(screen.queryByText("В фокусе")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: /^Запланировать/ }))
  fireEvent.click(button())
  expect(state.toggleTask).toHaveBeenCalledTimes(2)
  expect(state.write).not.toHaveBeenCalled()
})
async function moveTask() {
  state.write.mockImplementationOnce(async (...args: unknown[]) => {
    state.entry = { ...state.entry, zone: 0, version: "new" }
    const commit = args[3] as (data: { entries: (typeof state.entry)[] }) => void
    commit({ entries: [state.entry] })
    return true
  })
  page()
  fireEvent.click(screen.getByRole("button", { name: "Переместить · План поездки" }))
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Сделать сейчас"))
  expect(state.write).toHaveBeenCalledWith(
    "PUT",
    "",
    { items: [{ kind: "task", id: "t", version: "v" }], zone: 0 },
    expect.any(Function),
  )
  return screen.findByRole("button", { name: "Отменить" })
}
it("hides undo after a newer change to the same entry", async () => {
  await moveTask()
  state.entry = { ...state.entry, version: "another" }
  fireEvent.click(screen.getByRole("button", { name: /^Не распределено/ }))
  expect(screen.queryByRole("button", { name: "Отменить" })).toBeNull()
  expect(state.write).toHaveBeenCalledOnce()
})
it("moves immediately and undoes with the committed version", async () => {
  fireEvent.click(await moveTask())
  expect(state.write).toHaveBeenLastCalledWith("PUT", "", {
    items: [{ kind: "task", id: "t", version: "new" }],
    zone: 1,
  })
})
it("opens the original without moving it or entering focus", () => {
  page()
  fireEvent.click(screen.getByText("План поездки"))
  expect(screen.getByText("/tasks?linked=t")).toBeTruthy()
  expect(state.write).not.toHaveBeenCalled()
})
it("discloses a goal's tasks without moving children or repeating type labels", () => {
  state.extra = [
    { kind: "goal", id: "g", zone: 1, version: "1" },
    { kind: "subgoal", id: "s", zone: 1, version: "2" },
    { kind: "milestone", id: "m", zone: 1, version: "3" },
  ]
  page()
  expect(screen.queryByText("Грамматика")).toBeNull()
  fireEvent.click(screen.getByText("Изучить язык"))
  expect(screen.getByText("Грамматика")).toBeTruthy()
  expect(screen.getByText("Повторить глаголы")).toBeTruthy()
  expect(screen.queryByText(/^(Задача|Цель|Задача цели|Задача \/ подзадача)$/)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Переместить · Грамматика" }))
  expect(screen.getByRole("dialog")).toBeTruthy()
  fireEvent.click(screen.getByText("Отмена"))
  fireEvent.click(screen.getByText("Изучить язык"))
  expect(screen.queryByText("Повторить глаголы")).toBeNull()
  expect(state.write).not.toHaveBeenCalled()
})
it("keeps a separately placed child reachable under its goal in its own zone", () => {
  state.extra = [{ kind: "milestone", id: "m", zone: 2, version: "3" }]
  page()
  fireEvent.click(screen.getByText("Изучить язык"))
  expect(screen.getByText("Грамматика")).toBeTruthy()
  fireEvent.click(screen.getByText("Повторить глаголы"))
  expect(screen.getByText("/tasks?linked=g%3As&child=m")).toBeTruthy()
  expect(state.write).not.toHaveBeenCalled()
})
it("separates panel focus, timer and folded inbox on touch layouts", () => {
  state.mobile = true
  page()
  const inbox = () => screen.getByRole("button", { name: /^Не распределено/ })
  fireEvent.click(inbox())
  fireEvent.click(screen.getByRole("button", { name: /^Запланировать/ }))
  expect(screen.getByText("В фокусе")).toBeTruthy()
  expect(screen.getAllByText("План поездки")).toHaveLength(2)
  fireEvent.click(screen.getAllByRole("button", { name: "Pomodoro · План поездки" })[0])
  expect(openPomodoro).toHaveBeenCalledWith({ section: "tasks", itemId: "t" })
  fireEvent.click(screen.getByRole("button", { name: /^Делегировать/ }))
  expect(screen.queryByText("План поездки")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "К квадрантам" }))
  expect(inbox().getAttribute("aria-expanded")).toBe("false")
  expect(state.write).not.toHaveBeenCalled()
})
it.each(["touch", "mouse"])("moves using %s and cancels without writing", kind => {
  page()
  const row = screen.getByText("План поездки").closest<HTMLElement>("[data-matrix-row]")!
  const target = row.querySelector<HTMLElement>(kind === "touch" ? "[data-handle]" : "[data-body]")!
  const dest = document.querySelector('[data-matrix-drop="2"]')
  const hit = Object.getOwnPropertyDescriptor(document, "elementFromPoint")
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => dest })
  target.setPointerCapture = vi.fn()

  function pointer(type: string, x: number) {
    const ev = new MouseEvent(type, { bubbles: true, clientX: x })
    Object.assign(ev, { pointerId: 1, isPrimary: true, pointerType: kind })
    fireEvent(target, ev)
  }
  try {
    pointer("pointerdown", 10)
    pointer("pointermove", 51)
    expect(document.querySelectorAll('[aria-hidden="true"] > [data-matrix-zone]')).toHaveLength(5)
    pointer("pointercancel", 51)
    expect(state.write).not.toHaveBeenCalled()
    pointer("pointerdown", 10)
    pointer("pointermove", 51)
    pointer("pointerup", 51)
    expect(state.write).toHaveBeenCalledWith(
      "PUT",
      "",
      { items: [{ kind: "task", id: "t", version: "v" }], zone: 2 },
      expect.any(Function),
    )
  } finally {
    if (hit) Object.defineProperty(document, "elementFromPoint", hit)
    else Reflect.deleteProperty(document, "elementFromPoint")
  }
})

it("animates the quadrant and task independently and respects reduced motion", () => {
  page()
  const label = screen.getByText("План поездки")
  const row = label.closest<HTMLElement>("[data-matrix-row]")!
  const panel = row.closest<HTMLElement>("[data-matrix-zone]")!
  const bounds = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect
  row.getBoundingClientRect = bounds
  panel.getBoundingClientRect = bounds
  const hover = (el: Element, x: number) => {
    const ev = new MouseEvent("pointermove", { bubbles: true, clientX: x, clientY: 50 })
    Object.assign(ev, { pointerType: "mouse" })
    fireEvent(el, ev)
  }
  vi.stubGlobal("matchMedia", () => ({ matches: false }))
  hover(panel, 10)
  expect(panel.dataset.light).toBe("true")
  expect(row.dataset.light).toBeUndefined()
  const angle = panel.style.getPropertyValue("--angle")
  hover(label, 190)
  expect(panel.style.getPropertyValue("--angle")).not.toBe(angle)
  expect(row.dataset.light).toBe("true")
  vi.stubGlobal("matchMedia", () => ({ matches: true }))
  hover(label, 70)
  expect(panel.dataset.light).toBeUndefined()
  expect(row.dataset.light).toBeUndefined()
})

it("opens the quadrant requested by Today without changing the board", () => {
  page({ matrixZone: 1 })
  expect(screen.getByText("В фокусе")).toBeTruthy()
  expect(screen.getAllByText("План поездки")).toHaveLength(2)
  expect(state.write).not.toHaveBeenCalled()
})

it("returns from the original task to the focused quadrant", () => {
  function Original() {
    const navigate = useNavigate()
    return <button onClick={() => void navigate(-1)}>Назад</button>
  }
  render(
    <MemoryRouter initialEntries={["/matrix"]}>
      <Routes>
        <Route path="/matrix" element={<MatrixPage />} />
        <Route path="/tasks" element={<Original />} />
      </Routes>
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole("button", { name: /^Запланировать/ }))
  fireEvent.click(screen.getByRole("button", { name: "К задаче" }))
  fireEvent.click(screen.getByText("Назад"))
  expect(screen.getByText("В фокусе")).toBeTruthy()
  expect(screen.getAllByText("План поездки")).toHaveLength(2)
})

it("reveals the inbox from Today and the selected focus card", () => {
  const scroll = vi.fn()
  const original = HTMLElement.prototype.scrollIntoView
  HTMLElement.prototype.scrollIntoView = scroll
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => fn(0))
  try {
    page({ matrixZone: 4 })
    expect(scroll.mock.contexts[0]).toBe(document.querySelector('[data-matrix-drop="4"]'))
    fireEvent.click(screen.getByRole("button", { name: /^Запланировать/ }))
    fireEvent.click(screen.getAllByText("План поездки")[1])
    const calls = scroll.mock.contexts
    expect(calls[calls.length - 1]).toBe(screen.getAllByText("План поездки")[0].closest("section"))
  } finally {
    HTMLElement.prototype.scrollIntoView = original
  }
})
