import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { IDBFactory } from "fake-indexeddb"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { markStartedOffline, markOnline } from "@/shared/lib/pwa"
import { clearAllCaches, CompletionContext, setCacheUser, useCompletionQueue } from "@/shared/lib/storage"
import { queueTransaction } from "@/shared/lib/storage/completionQueue"
import { OfflineBanner } from "./OfflineBanner"

vi.mock("@/entities/habit", () => ({ useHabits: () => ({ habits: [] }) }))
vi.mock("@/entities/task", () => ({ useTasks: () => ({ tasks: [] }) }))

const send = vi.fn()
const version = "2026-12-21T17:00:00.000Z"
const id = crypto.randomUUID()
const task = { title: "Исходное", description: null, priority: "low" as const, category: "Работа", dueDate: null }
const note = { title: "Исходное", description: null }
const conflict = (title: string) => Response.json({
  current: { ...task, title }, conflicts: ["title"],
}, { status: 409 })

function Panel({ owner, kind }: { owner: string; kind: "task" | "note" }) {
  const queue = useCompletionQueue(owner)
  const base = kind === "task" ? task : note
  return (
    <CompletionContext.Provider value={queue}>
      <button onClick={() => void queue.editQueued(kind, id, base, { ...base, title: "Телефон" })}>Edit</button>
      <OfflineBanner />
    </CompletionContext.Provider>
  )
}

function open(owner = "a", kind: "task" | "note" = "task") {
  setCacheUser(owner)
  return render(<Panel owner={owner} kind={kind} />, { wrapper: LanguageProvider })
}

async function press(name: string) {
  fireEvent.click(await screen.findByRole("button", { name }))
}

beforeEach(() => {
  localStorage.setItem("mytracker-language", "ru")
  vi.stubGlobal("indexedDB", new IDBFactory())
  vi.stubGlobal("fetch", send.mockReset())
})
afterEach(() => {
  cleanup()
  markOnline()
  clearAllCaches()
  vi.unstubAllGlobals()
})

it("restores an offline task edit, isolates accounts and asks again after a newer desktop edit", async () => {
  markStartedOffline()
  const phone = open()
  await press("Edit")
  await screen.findByText(/Ожидают отправки/)
  expect(send).not.toHaveBeenCalled()
  phone.unmount()
  const other = open("b")
  expect(await queueTransaction("b")).toEqual([])
  expect(screen.queryByText(/Ожидают отправки/)).toBeNull()
  other.unmount()
  const restored = open()
  await screen.findByText(/Ожидают отправки/)
  send.mockResolvedValueOnce(conflict("Компьютер")).mockResolvedValueOnce(conflict("Компьютер 2"))
    .mockResolvedValueOnce(Response.json({ version }))
  act(() => markOnline())
  await press("Выбрать версию")
  const dialog = within(screen.getByRole("dialog"))
  expect(dialog.getByText("Телефон")).toBeTruthy()
  expect(dialog.getByText("Компьютер")).toBeTruthy()
  await press("Моя версия")
  await waitFor(async () => expect((await queueTransaction("a"))[0]?.review?.current.title).toBe("Компьютер 2"))
  restored.unmount()
  open()
  await press("Выбрать версию")
  expect(screen.getByText("Компьютер 2")).toBeTruthy()
  await press("Моя версия")
  await waitFor(async () => expect(await queueTransaction("a")).toEqual([]))
  await waitFor(() => expect(screen.queryByRole("status", { hidden: true })).toBeNull())
  expect(send).toHaveBeenCalledTimes(3)
  const commands = send.mock.calls.map(([, options]) => JSON.parse(options.body))
  expect(commands.map(c => c.base.title)).toEqual(["Исходное", "Компьютер", "Компьютер 2"])
  expect(commands.every(c => c.local.title === "Телефон")).toBe(true)
  expect(new Set(commands.map(c => c.operationId)).size).toBe(3)
})

it("keeps the server title and retries the same operation after a lost response", async () => {
  localStorage.setItem("mytracker-language", "en")
  send.mockResolvedValueOnce(conflict("Desktop")).mockRejectedValueOnce(new TypeError("lost"))
    .mockResolvedValueOnce(Response.json({ version, replay: true }))
  const panel = open()
  await press("Edit")
  await press("Choose version")
  await press("Server version")
  await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
  panel.unmount()
  open()
  await waitFor(() => expect(send).toHaveBeenCalledTimes(3))
  await waitFor(async () => expect(await queueTransaction("a")).toEqual([]))
  const body = send.mock.calls[1][1].body
  expect(JSON.parse(body)).toMatchObject({ base: { title: "Desktop" }, local: { title: "Desktop" } })
  expect(send.mock.calls[2][1].body).toBe(body)
})

it.each([true, false])("only copies a deleted note when explicitly requested (copy=%s)", async copy => {
  send.mockResolvedValueOnce(new Response(null, { status: 404 })).mockResolvedValueOnce(Response.json({ version }))
  open("a", "note")
  await press("Edit")
  await screen.findByRole("button", { name: "Сохранить отдельную копию" })
  expect(send).toHaveBeenCalledTimes(1)
  if (copy) {
    await press("Сохранить отдельную копию")
  } else {
    await press("Оставить серверную версию")
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Оставить серверную версию" }))
  }
  await waitFor(async () => expect(await queueTransaction("a")).toEqual([]))
  await waitFor(() => expect(screen.queryByRole("status", { hidden: true })).toBeNull())
  expect(send).toHaveBeenCalledTimes(copy ? 2 : 1)
  if (copy) {
    const [url, options] = send.mock.calls[1]
    expect(url).toContain("/notes/queued")
    expect(options.method).toBe("POST")
    const { item, operationId } = JSON.parse(options.body)
    expect(item.id).not.toBe(id)
    expect(item).toMatchObject({ title: "Телефон", id: operationId, archivedAt: null, completed: false })
  }
})

it("persists mixed field choices through a remount before sending a single resolution", async () => {
  const current = { ...task, title: "Компьютер", description: "Сервер" }
  const local = { ...task, title: "Телефон", description: "С телефона" }
  await queueTransaction("a", () => [{
    owner: "a", id, kind: "task", operationId: crypto.randomUUID(), completed: false,
    occurredAt: new Date().toISOString(), expectedUpdatedAt: version, edit: { base: task, local },
  }])
  send.mockResolvedValueOnce(Response.json({ current, conflicts: ["title", "description"] }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ version }))
  const panel = open()
  await press("Выбрать версию")
  await press("Версия на сервере")
  await waitFor(async () => expect((await queueTransaction("a"))[0]?.review?.conflicts).toEqual(["description"]))
  expect(send).toHaveBeenCalledTimes(1)
  panel.unmount()
  open()
  await press("Выбрать версию")
  expect(screen.getByText("С телефона")).toBeTruthy()
  expect(screen.getByText("Сервер")).toBeTruthy()
  await press("Моя версия")
  await waitFor(async () => expect(await queueTransaction("a")).toEqual([]))
  expect(send).toHaveBeenCalledTimes(2)
  expect(JSON.parse(send.mock.calls[1][1].body)).toMatchObject({
    base: current, local: { ...local, title: "Компьютер" },
  })
})

it("serializes concurrent writes and rolls back an invalid cross-account transaction", async () => {
  const operation = { owner: "a", kind: "note" as const, completed: false, expectedUpdatedAt: version,
    occurredAt: new Date().toISOString(), edit: { base: note, local: { ...note, title: "Телефон" } } }
  const entries = Array.from({ length: 3 }, () => ({
    ...operation, id: crypto.randomUUID(), operationId: crypto.randomUUID(),
  }))
  await Promise.all(entries.map(entry => queueTransaction("a", list => [...list, entry])))
  const saved = await queueTransaction("a")
  expect(saved).toHaveLength(3)
  expect(saved).toEqual(expect.arrayContaining(entries))
  await expect(queueTransaction("a", () => [{ ...entries[0], owner: "b" }])).rejects.toBeDefined()
  expect(await queueTransaction("a")).toEqual(saved)
  expect(await queueTransaction("b")).toEqual([])
})
