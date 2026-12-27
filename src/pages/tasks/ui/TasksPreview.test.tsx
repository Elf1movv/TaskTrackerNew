import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import TasksPreview from "./TasksPreview"

afterEach(cleanup)

it("keeps optional metadata in fixed slots for tasks, children and archive pages", async () => {
  const { container } = render(<TasksPreview exit={vi.fn()} />)
  const archive = container.querySelector<HTMLElement>("#archive")!
  expect(archive.querySelectorAll(".entry")).toHaveLength(0)
  fireEvent.click(screen.getByLabelText("Подзадачи"))
  expect(container.querySelectorAll(".child")).toHaveLength(2)
  fireEvent.click(screen.getByText("Выполненные (27)"))
  await within(archive).findByText("1–10 из 27")
  expect(archive.querySelectorAll(".entry")).toHaveLength(10)
  for (const line of container.querySelectorAll(".line:not(.columns)")) {
    expect(
      Array.from(line.children)
        .slice(1)
        .map(cell => cell.className),
    ).toEqual([
      "preview-title",
      "preview-category",
      "preview-goal",
      "preview-date",
      "preview-priority",
      "preview-tools",
    ])
  }
  fireEvent.click(within(archive).getByLabelText("Далее"))
  expect(within(archive).getByText("11–20 из 27")).toBeTruthy()
  fireEvent.click(screen.getByText("Выполненные (27)"))
  expect(archive.querySelectorAll(".entry")).toHaveLength(0)
})
