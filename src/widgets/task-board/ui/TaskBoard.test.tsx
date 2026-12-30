import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { TaskBoard } from "./TaskBoard"
import { GoalProvider } from "@/entities/goal"
import type { Task } from "@/entities/task"
vi.mock("@/shared/ui/use-mobile", () => ({ useIsMobile: () => false }))
vi.mock("@/entities/category", () => ({
  useCategories: () => ({ categories: [{ id: "w", name: "Work" }] }),
  resolveCategoryColor: () => "#699",
}))
vi.mock("@/entities/matrix", () => ({ AddToMatrixButton: () => null }))
vi.mock("@/entities/task", async importOriginal => ({
  ...(await importOriginal<typeof import("@/entities/task")>()),
  useTasks: () => ({ tasks: [] }),
}))
const fixture = vi.hoisted(() => ({ goals: [] as unknown[] }))
vi.mock("@/shared/lib/storage", async importOriginal => ({
  ...(await importOriginal<typeof import("@/shared/lib/storage")>()),
  usePersistedCollection: () => ({ items: fixture.goals, isLoaded: true }),
}))
vi.mock("@/features/delete-task", () => ({ DeleteTaskButton: () => null }))
afterEach(() => {
  cleanup()
  fixture.goals = []
  localStorage.clear()
})
it("aligns task columns and puts Date directly beside Add", () => {
  const task: Task = {
    id: "a",
    title: "Book",
    category: "Work",
    completed: false,
    priority: "medium",
    dueDate: "2026-12-29",
    completedAt: null,
    description: null,
    createdAt: "",
    updatedAt: "",
  }
  const { container } = render(
    <MemoryRouter>
      <LanguageProvider>
        <TaskBoard
          selectedTasks={[task]}
          activeTasks={[task]}
          completedCount={0}
          categoryId="all"
          onSelectCategory={vi.fn()}
          onCategoryDeleted={vi.fn()}
          status="ready"
          catalogReady
          offline={false}
          retrying={false}
          retry={vi.fn()}
        />
      </LanguageProvider>
    </MemoryRouter>,
    { wrapper: GoalProvider },
  )
  const toggle = container.querySelector(".head28 .view30")!
  expect(toggle.nextElementSibling?.hasAttribute("data-task-add")).toBe(true)
  expect(container.querySelector(".filter28 .tabs28 + .search28")).toBeTruthy()
  expect(container.querySelector(".plain30 .task28 .tr28")?.children).toHaveLength(5)
  fireEvent.click(toggle)
  expect(container.querySelector(".dated30 .task28 .tr28")?.children).toHaveLength(6)
  expect(container.querySelector(".dated30 .dategroup29 h3")).toBeTruthy()
})

it.each([false, true])("focuses an ordinary Matrix task without editing (completed %s)", completed => {
  const tasks: Task[] = Array.from({ length: 10 }, (_, i) => ({
    id: String(i),
    title: "Book " + i,
    category: "Work",
    completed: completed && i === 9,
    priority: "medium",
    dueDate: null,
    completedAt: null,
    description: null,
    createdAt: "",
    updatedAt: "",
  }))
  render(
    <MemoryRouter initialEntries={["/tasks?linked=9"]}>
      <LanguageProvider>
        <TaskBoard
          selectedTasks={tasks}
          activeTasks={tasks.filter(t => !t.completed)}
          completedCount={Number(completed)}
          categoryId="all"
          onSelectCategory={vi.fn()}
          onCategoryDeleted={vi.fn()}
          status="ready"
          catalogReady
          offline={false}
          retrying={false}
          retry={vi.fn()}
        />
      </LanguageProvider>
    </MemoryRouter>,
    { wrapper: GoalProvider },
  )
  const title = screen.getByText("Book 9")
  expect(document.activeElement).toBe(title.closest("[data-linked-target]"))
  expect(screen.queryByRole("dialog")).toBeNull()
  if (!completed) expect(screen.queryByText("Book 0")).toBeNull()
})
it.each([false, true])("navigates to one linked row without editing (completed %s)", completed => {
  fixture.goals = [
    {
      id: "g",
      title: "Trip",
      category: "Work",
      subgoals: [],
      milestones: Array.from({ length: 10 }, (_, i) => ({
        id: String(i),
        title: "Flight " + i,
        completed: completed && i === 9,
      })),
    },
  ]
  render(
    <MemoryRouter initialEntries={["/tasks?linked=g%3A9"]}>
      <LanguageProvider>
        <TaskBoard
          selectedTasks={[]}
          activeTasks={[]}
          completedCount={0}
          categoryId="all"
          onSelectCategory={vi.fn()}
          onCategoryDeleted={vi.fn()}
          status="ready"
          catalogReady
          offline={false}
          retrying={false}
          retry={vi.fn()}
        />
      </LanguageProvider>
    </MemoryRouter>,
    { wrapper: GoalProvider },
  )
  const title = screen.getByText("Flight 9")
  expect(document.activeElement).toBe(title.closest("[data-linked-target]"))
  expect(screen.queryByRole("dialog")).toBeNull()
  if (!completed) expect(screen.queryByText("Flight 0")).toBeNull()
  fireEvent.click(title)
  expect(screen.getByRole("dialog")).toBeTruthy()
})
