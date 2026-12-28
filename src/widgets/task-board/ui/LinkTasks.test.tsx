import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react"
import { afterEach, it, expect, vi } from "vitest"
import { MemoryRouter } from "react-router"
import { LanguageProvider } from "@/shared/lib/i18n"
import { setCacheUser, clearAllCaches } from "@/shared/lib/storage"
import type { Task } from "@/entities/task"
import type { Goal } from "@/entities/goal"
import { LinkTasks } from "./LinkTasks"
vi.mock("@/shared/ui/use-mobile", () => ({ useIsMobile: () => false }))
vi.mock("@/features/goal-form", () => ({
  GoalForm: ({ onCreate }: { onCreate: (g: Partial<Goal>) => void }) => (
    <button onClick={() => onCreate({ title: "Trip" })}>Create</button>
  ),
}))
afterEach(() => {
  cleanup()
  clearAllCaches()
  localStorage.clear()
  vi.unstubAllGlobals()
})
it.each([true, false])(
  "submits a versioned selection once to an existing or new goal (%s)",
  async existing => {
    setCacheUser("current")
    localStorage.setItem("mytracker-language", "en")
    const api = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ id: "g" }))
    vi.stubGlobal("fetch", api)
    const tasks = [
      { id: "a", updatedAt: "1" },
      { id: "b", updatedAt: "2" },
    ]
    const goal = { id: "g", updatedAt: "3" }
    const close = vi.fn()
    render(
      <MemoryRouter>
        <LanguageProvider>
          <LinkTasks
            tasks={tasks as Task[]}
            goals={existing ? [goal as Goal] : []}
            close={close}
            pickMore={vi.fn()}
          />
        </LanguageProvider>
      </MemoryRouter>,
    )
    expect(api).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: existing ? "Link tasks" : "Create" }))
    await waitFor(() => expect(close).toHaveBeenCalled())
    expect(api).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(api.mock.calls[0][1].body))).toEqual({
      tasks,
      destination: existing ? goal : { title: "Trip" },
    })
  },
)
