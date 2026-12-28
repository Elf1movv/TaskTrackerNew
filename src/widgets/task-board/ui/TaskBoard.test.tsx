import { cleanup, fireEvent, render } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { TaskBoard } from "./TaskBoard"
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
vi.mock("@/entities/goal", async importOriginal => ({
  ...(await importOriginal<typeof import("@/entities/goal")>()),
  useGoals: () => ({ goals: [] }),
}))
vi.mock("@/features/delete-task", () => ({ DeleteTaskButton: () => null }))
afterEach(() => {
  cleanup()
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
  )
  const toggle = container.querySelector(".head28 .view30")!
  expect(toggle.nextElementSibling?.hasAttribute("data-task-add")).toBe(true)
  expect(container.querySelector(".filter28 .tabs28 + .search28")).toBeTruthy()
  expect(container.querySelector(".plain30 .task28 .tr28")?.children).toHaveLength(5)
  fireEvent.click(toggle)
  expect(container.querySelector(".dated30 .task28 .tr28")?.children).toHaveLength(6)
  expect(container.querySelector(".dated30 .dategroup29 h3")).toBeTruthy()
})
