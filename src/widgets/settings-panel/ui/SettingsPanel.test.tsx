import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { markOnline, markStartedOffline } from "@/shared/lib/pwa"
import { clearAllCaches, CompletionContext, setCacheUser, useCompletionQueue } from "@/shared/lib/storage"
import { IDBFactory } from "fake-indexeddb"
import { queueTransaction } from "@/shared/lib/storage/completionQueue"
import { SettingsPanel } from "./SettingsPanel"

const signOut = vi.hoisted(() => vi.fn())
vi.mock("@/shared/lib/auth", async importOriginal => ({
  ...(await importOriginal<typeof import("@/shared/lib/auth")>()),
  signOut,
}))
vi.mock("@/features/notifications/push", () => ({ NotificationsSection: () => null }))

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
      <SettingsPanel email="qa@example.invalid" />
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
      <SettingsPanel email="qa@example.invalid" />
    </LanguageProvider>,
  )
  fireEvent.click(screen.getByRole("button", { name: "Настройки" }))
}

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
