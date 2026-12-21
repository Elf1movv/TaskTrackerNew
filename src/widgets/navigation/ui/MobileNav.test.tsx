import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { afterEach, expect, it } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { MobileNav } from "./MobileNav"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

it("keeps four quick links and opens goals and sleep via More", async () => {
  localStorage.setItem("mytracker-language", "ru")
  render(
    <MemoryRouter initialEntries={["/today"]}>
      <LanguageProvider>
        <MobileNav />
      </LanguageProvider>
    </MemoryRouter>,
  )
  expect(screen.getAllByRole("link").map(el => el.getAttribute("href"))).toEqual([
    "/today",
    "/tasks",
    "/habits",
    "/calendar",
  ])
  fireEvent.click(screen.getByRole("button", { name: "Ещё" }))
  expect(screen.getByRole("link", { name: "Цели" }).getAttribute("href")).toBe("/goals")
  expect(screen.getByRole("link", { name: "Настроение" }).getAttribute("href")).toBe("/mood")
  expect(screen.getByRole("link", { name: "Матрица" }).getAttribute("href")).toBe("/matrix")
  const sleep = screen.getByRole("link", { name: "Сон" })
  expect(sleep.getAttribute("href")).toBe("/sleep")
  fireEvent.click(sleep)
  expect(await screen.findByRole("button", { name: "Ещё" })).toBeTruthy()
  expect(screen.queryByRole("dialog")).toBeNull()
})
