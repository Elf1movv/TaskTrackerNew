import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { TaskProvider, useTasks, type Task } from "@/entities/task"
import { LanguageProvider } from "@/shared/lib/i18n"
import { TaskForm } from "./TaskForm"

vi.mock("@/entities/category", () => ({
  useCategories: () => ({ categories: [{ id: "work", name: "Work", color: "#123456" }] }),
}))

function Editor() {
  const { tasks, isLoaded, refreshTasks } = useTasks()
  if (!isLoaded) return null
  return (
    <>
      <button onClick={() => void refreshTasks()}>Refresh</button>
      <output>{tasks.length}</output>
      <TaskForm confirmedSave onDone={() => {}} />
    </>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

it("keeps a single row when a refresh finds a task before the user retries its failed POST", async () => {
  localStorage.setItem("mytracker-language", "en")
  const writes: Task[] = []
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return Response.json(writes.slice(0, 1))
    writes.push(JSON.parse(String(init.body)) as Task)
    return writes.length === 1 ? new Response(null, { status: 502 }) : Response.json(writes[0])
  }))
  const view = (account: string) => (
    <LanguageProvider>
      <TaskProvider key={account}><Editor /></TaskProvider>
    </LanguageProvider>
  )
  const { rerender } = render(view("a"))
  const title = await screen.findByPlaceholderText("What needs to be done?")
  fireEvent.change(title, { target: { value: "Only once" } })
  fireEvent.click(screen.getByRole("button", { name: "Add task" }))
  await screen.findByRole("alert")
  expect(screen.getByRole("status").textContent).toBe("0")
  fireEvent.click(screen.getByText("Refresh"))
  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("1"))
  fireEvent.click(screen.getByRole("button", { name: "Retry" }))
  await waitFor(() => expect(writes).toHaveLength(2))
  expect(writes[1].id).toBe(writes[0].id)
  expect(screen.getByRole("status").textContent).toBe("1")
  fireEvent.change(title, { target: { value: "Private draft" } })
  rerender(view("b"))
  const other = await screen.findByPlaceholderText("What needs to be done?")
  expect((other as HTMLInputElement).value).toBe("")
})
