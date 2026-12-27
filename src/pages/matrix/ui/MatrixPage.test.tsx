import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { MemoryRouter, useLocation } from "react-router"
import { openPomodoro } from "@/features/pomodoro"
import { MatrixPage } from "./MatrixPage"
const state = vi.hoisted(() => ({ mobile: false, write: vi.fn(async () => true) }))
vi.mock("@/shared/lib/i18n", () => ({ useLanguage: () => ({ language: "ru", t: (x: string) => x }) }))
vi.mock("@/shared/lib/pwa", () => ({ useIsOffline: () => false }))
vi.mock("@/shared/ui/use-mobile", () => ({ useIsMobile: () => state.mobile }))
vi.mock("@/features/pomodoro", () => ({ openPomodoro: vi.fn() }))
vi.mock("@/entities/task", () => ({
  useTasks: () => ({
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
      entries: [
        { kind: "task", id: "t", zone: 1, version: "v" },
        { kind: "task", id: "d", zone: 0, version: "old" },
      ],
    },
    write: state.write,
  }),
}))
beforeEach(() => {
  state.mobile = false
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

it("opens the original without moving it or entering focus", () => {
  page()
  fireEvent.click(screen.getByText("План поездки"))
  expect(screen.getByText("/tasks?task=t")).toBeTruthy()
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
    expect(state.write).toHaveBeenCalledWith("PUT", "", {
      items: [{ kind: "task", id: "t", version: "v" }],
      zone: 2,
    })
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
