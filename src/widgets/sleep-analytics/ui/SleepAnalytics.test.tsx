import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { SleepAnalytics } from "./SleepAnalytics"

vi.mock("@/shared/lib/i18n", () => ({ useLanguage: () => ({ language: "en" }) }))
vi.mock("@/shared/lib/date", async importOriginal => ({
  ...(await importOriginal<typeof import("@/shared/lib/date")>()),
  useLocalDay: () => "2026-12-31",
}))
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it.each([238, 740, 1060])("keeps every data point selectable on a %i px chart", width => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private notify: (entries: { contentRect: { width: number } }[]) => void) {}
      observe() {
        this.notify([{ contentRect: { width } }])
      }
      disconnect() {}
    },
  )
  const select = vi.fn()
  const { container } = render(<SleepAnalytics entries={[]} onSelect={select} />)
  const choose = (label: string) => fireEvent.click(screen.getByText(label))
  for (const view of ["Duration", "Schedule", "Quality", "Calendar"]) {
    choose(view)
    choose("Year")
    const buttons = () => container.querySelectorAll("button[title]")
    expect(buttons()).toHaveLength(12)
    fireEvent.click(buttons()[11])
    expect(buttons()).toHaveLength(31)
    expect(container.querySelector(".overflow-x-auto, [style*='min-width']")).toBeNull()
    fireEvent.click(buttons()[30])
    expect(select).toHaveBeenLastCalledWith("2026-12-31")
    if (view !== "Calendar") {
      expect(screen.getByRole("combobox", { name: "Select day" })).toBeTruthy()
      expect(container.querySelector("select")).toBeNull()
    }
    choose("Week")
    expect(buttons()).toHaveLength(7)
    choose("Day")
    expect(buttons()).toHaveLength(1)
    expect(buttons()[0].textContent).toContain("View history")
    expect(container.querySelector(".h-40")).toBeNull()
    fireEvent.click(buttons()[0])
    expect(select).toHaveBeenLastCalledWith("2026-12-01")
  }
})
