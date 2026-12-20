import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { type MoodEntry, type MoodInput } from "@/entities/mood"
import { LanguageProvider } from "@/shared/lib/i18n"
import { MoodForm } from "./MoodForm"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

function show(initialScore?: unknown, entry?: MoodEntry) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  localStorage.setItem("mytracker-language", "en")
  const save = vi.fn<(value: MoodInput) => Promise<boolean>>().mockResolvedValue(true)
  render(
    <LanguageProvider>
      <MoodForm disabled={false} initialScore={initialScore} entry={entry} onSave={save} />
    </LanguageProvider>,
  )
  return save
}

const button = (name: string) => screen.getByRole("button", { name })

it("prefills without submitting and resets factors, rating and comment after saving", async () => {
  const save = show(4)
  expect(save).not.toHaveBeenCalled()
  expect(button("Rating 4/5").getAttribute("aria-pressed")).toBe("true")
  fireEvent.click(button("Work"))
  fireEvent.click(button("Sleep"))
  fireEvent.change(screen.getByLabelText("Comment"), { target: { value: "  Great day  " } })
  fireEvent.click(button("Add mood"))
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ score: 4, factors: ["work", "sleep"], comment: "Great day" }),
  )
  await screen.findByText("Mood saved")
  expect(button("Sleep").getAttribute("aria-pressed")).toBe("false")
  expect((button("Add mood") as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByLabelText("Comment") as HTMLTextAreaElement).value).toBe("")
})

it("rejects invalid presets and preserves a failed quick entry for retry without factors", async () => {
  const save = show(6).mockResolvedValueOnce(false)
  expect((button("Add mood") as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(button("Rating 2/5"))
  fireEvent.click(button("Add mood"))
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
  fireEvent.click(button("Add mood"))
  await screen.findByText("Mood saved")
  expect(save.mock.calls[0][0]).toMatchObject({ score: 2, factors: [], comment: "" })
  expect(save.mock.calls[1]).toEqual(save.mock.calls[0])
})

it("retains the original zone and instant while removing a factor", async () => {
  const entry: MoodEntry = {
    id: "id",
    score: 3,
    recordedAt: "2025-02-02T00:45:12.123Z",
    updatedAt: "2025-02-02T00:46:12.123Z",
    timeZone: "Pacific/Auckland",
    comment: "",
    factors: ["work", "rest"],
  }
  const save = show(undefined, entry)
  fireEvent.click(button("Work"))
  fireEvent.click(button("Save"))
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      recordedAt: entry.recordedAt,
      timeZone: entry.timeZone,
      factors: ["rest"],
      score: 3,
      comment: "",
    }),
  )
})
