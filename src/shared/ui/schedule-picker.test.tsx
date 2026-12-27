import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import { Dialog, DialogContent, DialogTitle } from "./dialog"
import { TimePickerField } from "./schedule-picker"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each([true, false])("opens nested time input with mobile=%s and accepts manual entry", async mobile => {
  vi.stubGlobal("matchMedia", () => ({ matches: mobile }))
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  const change = vi.fn()
  render(
    <LanguageProvider>
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Sleep</DialogTitle>
          <TimePickerField label="Wake" value="07:00" onChange={change} />
        </DialogContent>
      </Dialog>
    </LanguageProvider>,
  )
  fireEvent.click(screen.getByRole("button", { name: /Wake/ }))
  const picker = await screen.findByRole("dialog", { name: "Wake" })
  const input = screen.getByRole("textbox", { name: "Wake" })
  expect(picker.parentElement?.hasAttribute("data-radix-popper-content-wrapper")).toBe(true)
  await waitFor(() => expect(document.activeElement).toBe(mobile ? picker : input))
  input.focus()
  fireEvent.change(input, { target: { value: "08:15" } })
  fireEvent.keyDown(input, { key: "Enter" })
  expect(change).toHaveBeenCalledWith("08:15")
})
