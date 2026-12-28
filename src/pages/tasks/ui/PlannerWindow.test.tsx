import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, it, expect, vi } from "vitest"
import { MemoryRouter } from "react-router"
import { LanguageProvider } from "@/shared/lib/i18n"
import { setCacheUser, clearAllCaches } from "@/shared/lib/storage"
import { TaskProvider } from "@/entities/task"
import { GoalProvider } from "@/entities/goal"
import { TasksPage } from "./TasksPage"
vi.mock("@/shared/ui/use-mobile", () => ({ useIsMobile: () => false }))
vi.mock("@/entities/category", () => ({
  resolveCategoryColor: () => "#699",
  useCategories: () => ({ categories: [], hasSnapshot: true }),
}))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  clearAllCaches()
  localStorage.clear()
})
it("requests just the planner page, loads and releases history, searches beyond the page", async () => {
  setCacheUser("planner-test")
  const cache = "mytracker-cache:v1:planner-test:task"
  localStorage.setItem(cache, JSON.stringify([{ id: "preserved", title: "Other page", updatedAt: "1" }]))
  const requests: URLSearchParams[] = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const q = new URLSearchParams(url.split("?")[1])
      requests.push(q)
      const page = Number(q.get("page"))
      const history = q.has("archive")
      const item = { id: "t", title: q.get("search") || "Page " + page, completed: false }
      const closed = { id: "c", title: "Closed", completed: true }
      return Response.json({
        items: history
          ? [
              {
                id: "old",
                completed: true,
                title: "Archived standalone",
                category: "Work",
                updatedAt: "2026-12-01T10:00:00Z",
              },
            ]
          : [],
        omitted: [],
        pageIds: history ? ["g:c"] : [],
        planner: {
          page,
          total: 11,
          openCount: 11,
          completed: 3,
          activeIds: ["g:t"],
          goals: [{ id: "g", title: "Trip", milestones: history ? [item, closed] : [item], subgoals: [] }],
        },
      })
    }),
  )
  const { container } = render(
    <MemoryRouter initialEntries={["/tasks"]}>
      <LanguageProvider>
        <TaskProvider view="planner">
          <GoalProvider enabled={false}>
            <TasksPage />
          </GoalProvider>
        </TaskProvider>
      </LanguageProvider>
    </MemoryRouter>,
  )
  await screen.findByText("Page 1")
  expect(requests).toHaveLength(1)
  expect(requests[0].get("view")).toBe("planner")
  expect(requests[0].has("archive")).toBe(false)
  fireEvent.click(container.querySelector("nav button:last-child")!)
  await screen.findByText("Page 2")
  const button = container.querySelector("[data-task-history]")!
  fireEvent.click(button)
  await screen.findByText("Closed")
  expect(localStorage.getItem(cache)).toContain("Other page")
  expect(localStorage.getItem(cache + "-page")).toBe("[]")
  expect(requests[requests.length - 1].get("archive")).toBe("1")
  fireEvent.click(button)
  await waitFor(() => expect(requests[requests.length - 1].has("archive")).toBe(false))
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Airport" } })
  await screen.findByText("Airport")
  expect(requests[requests.length - 1].get("page")).toBe("1")
})
