import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import type { Task } from "@/entities/task"
import { TaskForm } from "./TaskForm"

const { addTask, updateTask, saveTask, newTaskDrafts } = vi.hoisted(() => ({
  addTask: vi.fn(), updateTask: vi.fn(), saveTask: vi.fn(), newTaskDrafts: new Map(),
}))
vi.mock("@/entities/task", async importOriginal => ({
  ...(await importOriginal<typeof import("@/entities/task")>()),
  useTasks: () => ({ addTask, updateTask, saveTask, newTaskDrafts }),
}))
vi.mock("@/entities/category", () => ({
  useCategories: () => ({ categories: [{ id: "work", name: "Work", color: "#123456" }, { id: "home", name: "Home", color: "#654321" }] }),
}))

const queue = vi.hoisted(() => ({ active: false, editQueued: vi.fn() }))
vi.mock("@/shared/lib/storage", async original => ({
  ...await original<typeof import("@/shared/lib/storage")>(),
  useCompletions: () => queue.active ? queue : null,
}))

vi.mock("@/entities/goal", () => ({ useGoals: () => ({ goals: [] }) }))

describe("Task deadline", () => {
  beforeEach(() => {
    queue.active = false
    vi.clearAllMocks()
    newTaskDrafts.clear()
    localStorage.setItem("mytracker-language", "en")
  })
  afterEach(cleanup)

  const existing: Task = {
    id: "same-id",
    title: "Inbox",
    category: "Work",
    priority: "medium",
    completed: false,
    dueDate: null,
    description: null,
    completedAt: null,
    createdAt: "2026-10-02T08:00:00.000Z",
    updatedAt: "2026-10-02T08:00:00.000Z",
  }

  it("changes just the category of a completed task even inside a category filter", async () => {
    queue.active = true
    queue.editQueued.mockResolvedValueOnce(true)
    const done = vi.fn()
    const task = { ...existing, completed: true, description: "  preserve  ", dueDate: "2026-12-24" }
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
    try {
      render(<TaskForm task={task} embedded confirmedSave categoryOnly lockedCategory="Work" onDone={done} />,
        { wrapper: LanguageProvider })
      expect(screen.queryByRole("textbox")).toBeNull()
      const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement
      expect(save.disabled).toBe(true)
      fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" })
      const target = await screen.findByRole("option", { name: "Home" })
      fireEvent.keyDown(target, { key: "Enter" })
      fireEvent.click(save)
      await waitFor(() => expect(done).toHaveBeenCalledOnce())
      const original = { title: "Inbox", description: task.description, priority: "medium", category: "Work", dueDate: task.dueDate }
      expect(queue.editQueued).toHaveBeenCalledWith("task", task.id, original, { ...original, category: "Home" })
      expect(addTask).not.toHaveBeenCalled()
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView")
    }
  })

  it("cancels a category move without changing the existing task", () => {
    queue.active = true
    const done = vi.fn()
    render(<TaskForm task={existing} categoryOnly confirmedSave onDone={done} />, { wrapper: LanguageProvider })
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(done).toHaveBeenCalledOnce()
    expect(queue.editQueued).not.toHaveBeenCalled()
  })

  it("keeps a failed draft across a remount and retries the same creation only once", async () => {
    const done = vi.fn()
    let respond!: (ok: boolean) => void
    saveTask.mockReturnValueOnce(new Promise<boolean>(resolve => { respond = resolve }))
    const open = () => render(<TaskForm confirmedSave onDone={done} />, { wrapper: LanguageProvider })
    const form = open()
    const title = screen.getByPlaceholderText("What needs to be done?")
    fireEvent.change(title, { target: { value: "Inbox" } })
    fireEvent.change(screen.getByPlaceholderText("Description (optional)"), { target: { value: "Long text" } })
    fireEvent.keyDown(title, { key: "Enter" })
    fireEvent.keyDown(title, { key: "Enter" })
    expect(saveTask).toHaveBeenCalledTimes(1)
    expect(done).not.toHaveBeenCalled()
    await act(async () => respond(false))
    expect(screen.getByRole("alert")).toBeTruthy()
    expect(screen.getByDisplayValue("Long text")).toBeTruthy()
    const id = saveTask.mock.calls[0][2]
    expect(id).toBeTruthy()
    form.unmount()
    open()
    expect(screen.getByDisplayValue("Long text")).toBeTruthy()
    saveTask.mockResolvedValueOnce(true)
    fireEvent.click(screen.getByRole("button", { name: "Add task" }))
    await waitFor(() => expect(done).toHaveBeenCalledOnce())
    expect(saveTask).toHaveBeenLastCalledWith(expect.objectContaining({ description: "Long text" }), undefined, id)
    expect(newTaskDrafts.size).toBe(0)
  })

  it("retains an edit on failure and does not turn it into a new task", async () => {
    const done = vi.fn()
    saveTask.mockResolvedValueOnce(false)
    render(<TaskForm confirmedSave task={existing} onDone={done} />, { wrapper: LanguageProvider })
    fireEvent.change(screen.getByDisplayValue("Inbox"), { target: { value: "Edited" } })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await screen.findByRole("alert")
    expect(done).not.toHaveBeenCalled()
    expect(screen.getByDisplayValue("Edited")).toBeTruthy()
    expect(newTaskDrafts.size).toBe(0)
    expect(saveTask).toHaveBeenCalledWith(expect.objectContaining({ title: "Edited" }), existing.id, undefined)
  })

  it("separates drafts by category and retries only the original creation after disconnection", async () => {
    const done = vi.fn()
    const open = (category: string) => render(
      <TaskForm embedded confirmedSave lockedCategory={category} onDone={done} />, { wrapper: LanguageProvider },
    )
    saveTask.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const work = open("Work")
    fireEvent.change(screen.getByPlaceholderText("What needs to be done?"), { target: { value: "Trip" } })
    fireEvent.change(screen.getByPlaceholderText("Description (optional)"), { target: { value: "Tickets" } })
    fireEvent.click(screen.getByRole("button", { name: "Add task" }))
    await screen.findByRole("alert")
    work.unmount()
    const home = open("Home")
    expect(screen.queryByDisplayValue("Trip")).toBeNull()
    fireEvent.change(screen.getByPlaceholderText("What needs to be done?"), { target: { value: "Dinner" } })
    home.unmount()
    const restored = open("Work")
    expect(screen.getByDisplayValue("Trip")).toBeTruthy()
    expect(screen.getByDisplayValue("Tickets")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "Add task" }))
    await waitFor(() => expect(done).toHaveBeenCalledOnce())
    expect(saveTask.mock.calls[1]).toEqual(saveTask.mock.calls[0])
    expect(saveTask.mock.calls[1][0].category).toBe("Work")
    expect(newTaskDrafts.has("Work")).toBe(false)
    restored.unmount()
    open("Home")
    expect(screen.getByDisplayValue("Dinner")).toBeTruthy()
  })

  it("discards a new draft on explicit cancellation", () => {
    render(<TaskForm confirmedSave onDone={() => {}} />, { wrapper: LanguageProvider })
    fireEvent.change(screen.getByPlaceholderText("What needs to be done?"), { target: { value: "Private" } })
    expect(newTaskDrafts.size).toBe(1)
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(newTaskDrafts.size).toBe(0)
  })

  it("keeps both fields across two failed mobile submissions and closes without cancelling", async () => {
    const done = vi.fn()
    const view = (offline: boolean) => (
      <TaskForm embedded confirmedSave lockedCategory="Work" readOnly={offline} onDone={done} />
    )
    for (let attempt = 0; attempt < 2; attempt++) {
      let fail!: (saved: boolean) => void
      saveTask.mockReturnValueOnce(new Promise<boolean>(resolve => { fail = resolve }))
      const form = render(view(false), { wrapper: LanguageProvider })
      if (!attempt) {
        fireEvent.change(screen.getByPlaceholderText("What needs to be done?"), { target: { value: "Trip" } })
        fireEvent.change(screen.getByPlaceholderText("Description (optional)"), { target: { value: "Tickets" } })
      }
      fireEvent.click(screen.getByRole("button", { name: "Add task" }))
      form.rerender(view(true))
      await act(async () => fail(false))
      expect(screen.getByRole("alert")).toBeTruthy()
      fireEvent.keyDown(screen.getByDisplayValue("Trip"), { key: "Enter" })
      expect(saveTask).toHaveBeenCalledTimes(attempt + 1)
      expect(screen.getByDisplayValue("Tickets")).toBeTruthy()
      form.unmount()
    }
    render(view(false), { wrapper: LanguageProvider })
    expect(screen.getByDisplayValue("Trip")).toBeTruthy()
    expect(screen.getByDisplayValue("Tickets")).toBeTruthy()
    expect(saveTask.mock.calls[0][2]).toBeTruthy()
    expect(saveTask.mock.calls[1][2]).toBe(saveTask.mock.calls[0][2])
    expect(done).not.toHaveBeenCalled()
  })

  it("keeps the original base while the form is open and retains edits on storage failure", async () => {
    queue.active = true
    queue.editQueued.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const done = vi.fn()
    const form = render(<TaskForm task={existing} confirmedSave onDone={done} />, { wrapper: LanguageProvider })
    fireEvent.change(screen.getByDisplayValue("Inbox"), { target: { value: "Phone" } })
    form.rerender(<TaskForm task={{ ...existing, title: "Desktop" }} confirmedSave onDone={done} />)
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    await screen.findByRole("alert")
    expect(done).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByDisplayValue("Phone"), { key: "Enter" })
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1))
    expect(queue.editQueued).toHaveBeenLastCalledWith("task", existing.id,
      expect.objectContaining({ title: "Inbox" }), expect.objectContaining({ title: "Phone" }))
    expect(saveTask).not.toHaveBeenCalled()
  })

  it("creates an ordinary list task without a date", () => {
    render(<TaskForm onDone={() => {}} />, { wrapper: LanguageProvider })
    fireEvent.change(screen.getByPlaceholderText("What needs to be done?"), { target: { value: "Inbox" } })
    fireEvent.click(screen.getByRole("button", { name: "Add task" }))
    expect(addTask).toHaveBeenCalledWith(expect.objectContaining({ dueDate: null }))
  })

  it("can remove a task's deadline without creating a schedule", () => {
    render(<TaskForm task={{ ...existing, dueDate: "2026-10-05" }} onDone={() => {}} />, {
      wrapper: LanguageProvider,
    })
    fireEvent.click(screen.getByRole("button", { name: "Clear" }))
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(updateTask).toHaveBeenCalledWith("same-id", expect.objectContaining({ dueDate: null }))
    // Tasks have no hour at all since audit batch 4 — nothing to send.
    expect(updateTask.mock.calls[0][1]).not.toHaveProperty("time")
  })

  it("edits the existing undated record and keeps it undated", () => {
    render(<TaskForm task={existing} onDone={() => {}} />, { wrapper: LanguageProvider })
    fireEvent.click(screen.getByRole("button", { name: "Save" }))
    expect(updateTask).toHaveBeenCalledWith("same-id", expect.objectContaining({ dueDate: null }))
    expect(addTask).not.toHaveBeenCalled()
  })
})
