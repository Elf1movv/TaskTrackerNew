import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { TaskHistory, TaskProvider, useTasks } from "@/entities/task"
import { LanguageProvider } from "@/shared/lib/i18n"
import { TasksProvider } from "./TasksProvider"
import { useTasksContext } from "./tasksContext"

function Board() {
  const { completedPage, completedCount, activeTasks, page, setPage } = useTasksContext()
  const { isLoaded, omittedCount } = useTasks()
  if (!isLoaded) return null
  return (
    <>
      <output>
        {activeTasks.length}/{completedCount}/{omittedCount?.("Work", "2026-12-21")}
      </output>
      <TaskHistory category="Work" page={page}>
        {completedPage.map(t => (
          <span key={t.id}>{t.title}</span>
        ))}
      </TaskHistory>
      <button onClick={() => setPage(2)}>Next</button>
    </>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it("requests a server page, keeps active items, and excludes the focused task outside that page", async () => {
  const active = { id: "a", title: "Active", category: "Work", completed: false, updatedAt: "t1" }
  const task = { ...active, completed: true, completedAt: "2026-12-21T10:00:00Z" }
  const requests: URLSearchParams[] = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const params = new URLSearchParams(url.split("?")[1])
      requests.push(params)
      const page = params.get("page")
      const rows = page
        ? [
            { ...task, id: page, title: "Page " + page },
            { ...task, id: "other", title: "Other" },
          ]
        : [active]
      return Response.json({
        revision: "v1",
        reuseActive: !!page,
        pageIds: page ? [page] : [],
        items: rows,
        omitted: [{ category: "Work", count: page ? 10 : 12, day: "2026-12-21" }],
      })
    }),
  )
  render(
    <LanguageProvider>
      <TaskProvider view="tasks">
        <TasksProvider categoryName="Work">
          <Board />
        </TasksProvider>
      </TaskProvider>
    </LanguageProvider>,
  )
  await screen.findByText("Page 1")
  expect(screen.queryByText("Other")).toBeNull()
  expect(screen.getByText("1/12/10")).toBeTruthy()
  fireEvent.click(screen.getByText("Next"))
  await screen.findByText("Page 2")
  expect(screen.queryByText("Page 1")).toBeNull()
  await waitFor(() => expect(requests).toHaveLength(3))
  expect(requests[2].get("category")).toBe("Work")
  expect(requests[2].get("activeRevision")).toBe("v1")
})

it("requests the mixed archive only when open and releases its page on close", async () => {
  const calls: URLSearchParams[] = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const params = new URLSearchParams(url.split("?")[1])
      calls.push(params)
      return Response.json({ revision: "1", items: [], pageIds: [], omitted: [] })
    }),
  )
  const view = (open: boolean) => (
    <LanguageProvider>
      <TaskProvider view="tasks">
        {open && (
          <TaskHistory linked page={2} category={null}>
            <span>Archive</span>
          </TaskHistory>
        )}
      </TaskProvider>
    </LanguageProvider>
  )
  const screenView = render(view(false))
  await waitFor(() => expect(calls).toHaveLength(1))
  expect(calls[0].get("view")).toBe("current")
  screenView.rerender(view(true))
  await screen.findByText("Archive")
  await waitFor(() => expect(calls[calls.length - 1]?.get("linked")).toBe("1"))
  expect(calls[calls.length - 1]?.get("page")).toBe("2")
  screenView.rerender(view(false))
  await waitFor(() => expect(calls[calls.length - 1]?.get("view")).toBe("current"))
})
