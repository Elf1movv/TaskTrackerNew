import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { LoginPage } from "./LoginPage"

const social = vi.hoisted(() => vi.fn())
vi.mock("@/shared/lib/auth", async importOriginal => ({
  ...(await importOriginal<typeof import("@/shared/lib/auth")>()),
  authClient: { signIn: { social } },
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  social.mockReset()
})

function show(path = "/login") {
  render(<MemoryRouter initialEntries={[path]}>
    <LanguageProvider><LoginPage /></LanguageProvider>
  </MemoryRouter>)
}

it("keeps email available when Google is offline and returns to the method picker", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")))
  show("/login?next=%2Fcalendar%3Fday%3D2026-12-29")
  expect(screen.queryByRole("textbox")).toBeNull()
  const mail = screen.getByRole("link")
  expect(mail.getAttribute("href")).toContain("method=email&next=%2Fcalendar")
  fireEvent.click(mail)
  expect(await screen.findByRole("textbox")).toBeTruthy()
  expect(document.querySelector('a[href="/register"]')).toBeTruthy()
  expect(document.querySelector('a[href="/forgot-password"]')).toBeTruthy()
  fireEvent.click(document.querySelector('a[href^="/login?next="]')!)
  await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull())
})

it("opens the email form directly after email verification", () => {
  show("/login?verified=1")
  expect(screen.getByRole("textbox")).toBeTruthy()
})

it("preserves a calendar destination and reports provider failure", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ google: true })))
  social.mockRejectedValue(new Error("offline"))
  show("/login?next=%2Fcalendar%3Fday%3D2026-12-29")
  fireEvent.click(await screen.findByRole("button"))
  await screen.findByRole("alert")
  expect(social).toHaveBeenCalledWith(expect.objectContaining({
    provider: "google", callbackURL: "/calendar?day=2026-12-29", errorCallbackURL: "/login?google=1",
  }))
})

it("hides an unconfigured provider and never renders raw callback errors", async () => {
  const json = vi.fn().mockResolvedValue({ google: false })
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json }))
  show("/login?google=1&error=raw-provider-error")
  await waitFor(() => expect(json).toHaveBeenCalled())
  expect(screen.queryByRole("button")).toBeNull()
  expect(screen.getByRole("alert").textContent).not.toContain("raw-provider-error")
})
