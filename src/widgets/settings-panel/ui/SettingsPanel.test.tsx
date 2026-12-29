import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { markOnline, markStartedOffline } from "@/shared/lib/pwa"
import { clearAllCaches, CompletionContext, setCacheUser, useCompletionQueue } from "@/shared/lib/storage"
import { IDBFactory } from "fake-indexeddb"
import { queueTransaction } from "@/shared/lib/storage/completionQueue"
import { SettingsPanel } from "./SettingsPanel"
import { AccountSection } from "./components/AccountSection"

const signOut = vi.hoisted(() => vi.fn())
const listAccounts = vi.hoisted(() => vi.fn().mockResolvedValue({ data: [] }))
const changeMethod = vi.hoisted(() => vi.fn())
vi.mock("@/shared/lib/auth", async importOriginal => ({
  ...(await importOriginal<typeof import("@/shared/lib/auth")>()),
  authClient: { listAccounts, $fetch: changeMethod },
  useGoogleEnabled: () => true,
  signOut,
}))
vi.mock("@/features/notifications/push", () => ({ NotificationsSection: () => null }))

it("offers email setup instead of requesting a current password for Google-only users", async () => {
  listAccounts.mockResolvedValueOnce({ data: [{ providerId: "google", id: "g1" }] })
  render(<LanguageProvider><AccountSection email="test@example.com" /></LanguageProvider>)
  const link = await screen.findByRole("link", { name: "Установить пароль" })
  expect(link.getAttribute("href")).toBe("/forgot-password")
  expect(screen.queryByText("••••••••")).toBeNull()
  expect(screen.queryByRole("button", { name: "Отключить" })).toBeNull()
})

it("clears the confirmation password after a failed link without changing sign-in methods", async () => {
  listAccounts.mockResolvedValueOnce({ data: [{ providerId: "credential" }] })
  changeMethod.mockResolvedValueOnce({ error: { code: "INVALID_PASSWORD" } })
  render(<LanguageProvider><AccountSection email="test@example.com" /></LanguageProvider>)
  fireEvent.click(await screen.findByRole("button", { name: "Привязать" }))
  const field = screen.getByLabelText("Текущий пароль") as HTMLInputElement
  fireEvent.change(field, { target: { value: "invalid" } })
  fireEvent.click(screen.getByRole("button", { name: "Привязать" }))
  await waitFor(() => expect(field.value).toBe(""))
  expect(changeMethod).toHaveBeenCalledWith("/link-social", expect.objectContaining({
    method: "POST", body: expect.objectContaining({ provider: "google", password: "invalid", disableRedirect: true }),
  }))
  expect(screen.queryByRole("button", { name: "Отключить" })).toBeNull()
})

it("confirms Google removal with a password and keeps the email option", async () => {
  listAccounts.mockResolvedValueOnce({ data: [{ providerId: "google", id: "g1" }, { providerId: "credential" }] })
  changeMethod.mockResolvedValueOnce({ data: { status: true } })
  render(<LanguageProvider><AccountSection email="test@example.com" /></LanguageProvider>)
  fireEvent.click(await screen.findByRole("button", { name: "Отключить" }))
  const confirm = screen.getByRole("button", { name: "Отключить" }) as HTMLButtonElement
  expect(confirm.disabled).toBe(true)
  fireEvent.change(screen.getByLabelText("Текущий пароль"), { target: { value: "test-1234" } })
  fireEvent.click(confirm)
  await screen.findByRole("button", { name: "Привязать" })
  expect(changeMethod).toHaveBeenCalledWith("/unlink-account", {
    method: "POST", body: { accountId: "g1", password: "test-1234" },
  })
})

beforeEach(() => {
  localStorage.setItem("mytracker-language", "ru")
  signOut.mockClear()
})
afterEach(() => {
  cleanup()
  markOnline()
  clearAllCaches()
  vi.unstubAllGlobals()
})

function AccountPanel({ owner }: { owner: string }) {
  const queue = useCompletionQueue(owner)
  return (
    <CompletionContext.Provider value={queue}>
      <SettingsPanel userId={owner} email="qa@example.invalid" />
      <button onClick={() => void queue.createQueued({
        id: crypto.randomUUID(), title: "Pending note", description: null, archivedAt: null, completed: false,
      })}>Queue note</button>
      <output>{queue.rows.map(row => row.creation?.title)}</output>
    </CompletionContext.Provider>
  )
}

it("blocks offline logout, preserves a note on cancel and discards it before switching accounts", async () => {
  vi.stubGlobal("indexedDB", new IDBFactory())
  const send = vi.fn(async () => new Response(null, { status: 503 }))
  vi.stubGlobal("fetch", send)
  setCacheUser("a")
  markStartedOffline()
  const panel = (owner: string) => <LanguageProvider><AccountPanel key={owner} owner={owner} /></LanguageProvider>
  const view = render(panel("a"))
  const button = (name: string) => screen.getByRole("button", { name })
  fireEvent.click(button("Queue note"))
  await screen.findByText("Pending note")
  fireEvent.click(button("Настройки"))
  expect(button("Чтобы выйти, нужен интернет").hasAttribute("disabled")).toBe(true)
  fireEvent.click(button("Активные сессии"))
  expect(screen.getByText("Для просмотра сессий нужен интернет.")).toBeTruthy()
  fireEvent.click(button("Активные сессии"))
  expect(send).not.toHaveBeenCalled()
  act(() => markOnline())
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
  fireEvent.click(button("Выйти"))
  fireEvent.click(button("Отмена"))
  expect(signOut).not.toHaveBeenCalled()
  expect((await queueTransaction("a"))[0].creation?.title).toBe("Pending note")
  fireEvent.click(button("Выйти"))
  fireEvent.click(button("Выйти и удалить"))
  await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
  expect(await queueTransaction("a")).toEqual([])
  setCacheUser("b")
  await act(async () => view.rerender(panel("b")))
  expect(await queueTransaction("b")).toEqual([])
  expect(screen.queryByText("Pending note")).toBeNull()
  expect(send).toHaveBeenCalledTimes(1)
})

function openPanel() {
  render(
    <LanguageProvider>
      <SettingsPanel userId="qa" email="qa@example.invalid" />
    </LanguageProvider>,
  )
  fireEvent.click(screen.getByRole("button", { name: "Настройки" }))
}

it("retries loading and ends all other sessions after confirmation", async () => {
  const current = { id: "local", device: "Edge", current: true, createdAt: "2026-12-29T10:00:00Z" }
  const send = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json([current, ...["one", "two"].map(id => ({ ...current, id, current: false }))]))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json([current]))
  vi.stubGlobal("fetch", send)
  openPanel()
  fireEvent.click(screen.getByRole("button", { name: "Активные сессии" }))
  fireEvent.click(await screen.findByRole("button", { name: "Обновить" }))
  const action = { name: "Завершить все остальные" }
  fireEvent.click(await screen.findByRole("button", action))
  fireEvent.click(screen.getByRole("button", action))
  await waitFor(() => expect(send).toHaveBeenCalledTimes(4))
  expect(send).toHaveBeenNthCalledWith(3, expect.stringContaining("/me/sessions/others"),
    expect.objectContaining({ method: "DELETE" }))
  await screen.findByText("Текущая сессия")
  expect(screen.queryByRole("button", action)).toBeNull()
})

it("shows the current browser and confirms ending a different session", async () => {
  const current = { id: "local", device: "Firefox", current: true, createdAt: "2026-12-29T10:00:00Z" }
  const remote = { ...current, id: "remote", current: false, device: "Safari" }
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json([current, remote]))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(Response.json([current]))
  vi.stubGlobal("fetch", send)
  openPanel()
  fireEvent.click(screen.getByRole("button", { name: "Активные сессии" }))
  await screen.findByText("Текущая сессия")
  const end = () => screen.getByRole("button", { name: "Завершить" })
  fireEvent.click(end())
  fireEvent.click(screen.getByRole("button", { name: "Отмена" }))
  expect(send).toHaveBeenCalledTimes(1)
  fireEvent.click(end())
  fireEvent.click(end())
  await waitFor(() => expect(send).toHaveBeenCalledTimes(3))
  expect(send).toHaveBeenNthCalledWith(2, expect.stringContaining("/me/sessions/remote"),
    expect.objectContaining({ method: "DELETE", headers: { "X-Collection-Owner": "qa" } }))
  await screen.findByText("Firefox")
  expect(screen.queryByText("Safari")).toBeNull()
})

describe("SettingsPanel — log out asks first (2026-11-15)", () => {
  it("does not log out on the first tap", () => {
    openPanel()
    fireEvent.click(screen.getByRole("button", { name: "Выйти" }))
    expect(signOut).not.toHaveBeenCalled()
    expect(screen.getByText("Выйти из аккаунта?")).toBeTruthy()
  })

  it("logs out after confirming, and stays logged in after Cancel", () => {
    openPanel()
    fireEvent.click(screen.getByRole("button", { name: "Выйти" }))
    fireEvent.click(screen.getByRole("button", { name: "Отмена" }))
    expect(signOut).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Выйти" }))
    const dialog = screen.getByRole("alertdialog")
    fireEvent.click(Array.from(dialog.querySelectorAll("button")).find(b => b.textContent === "Выйти")!)
    expect(signOut).toHaveBeenCalledTimes(1)
  })
})
