import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { InstallAppButton } from "./InstallAppButton"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

it.each([
  ["Windows Chrome", /address bar/],
  ["Android Chrome", /Add to Home screen/],
  ["Android YaBrowser", /only create a shortcut/],
])("offers manual installation in %s even when there is no native prompt", (agent, text) => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent)
  localStorage.setItem("mytracker-language", "en")
  const done = vi.fn()
  render(<InstallAppButton onDone={done} />, { wrapper: LanguageProvider })
  fireEvent.click(screen.getByRole("button", { name: "Install the app" }))
  expect(screen.getByRole("dialog").textContent).toMatch(text)
  if (agent.includes("YaBrowser")) expect(screen.getByRole("link").getAttribute("href")).toMatch(/^intent:/)
  expect(done).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Got it" }))
  expect(screen.queryByRole("dialog")).toBeNull()
})
