import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/shared/lib/i18n"
import {
  clearAllCaches,
  readCache,
  readLastUser,
  saveLastUser,
  setCacheUser,
  writeCache,
} from "./collectionCache"
import type { Repository } from "./repository"
import { usePersistedCollection } from "./usePersistedCollection"

interface Item {
  id: string
  updatedAt: string
  value: string
}

const wrapper = ({ children }: { children: ReactNode }) => <LanguageProvider>{children}</LanguageProvider>

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>(r => (resolve = r))
  return { promise, resolve }
}

beforeEach(() => {
  localStorage.clear()
  clearAllCaches()
  setCacheUser("u1")
})
afterEach(() => localStorage.clear())

describe("collectionCache", () => {
  it("defers the plans request until the calendar is opened", async () => {
    const repo: Repository<Item> = {
      list: vi.fn().mockResolvedValue([]),
      create: vi.fn(), update: vi.fn(), remove: vi.fn(), reorder: vi.fn(),
    }
    const { result, rerender } = renderHook(
      (enabled: boolean) => usePersistedCollection(repo, "plan", enabled),
      { initialProps: false, wrapper },
    )
    await act(async () => result.current.refresh())
    expect(repo.list).not.toHaveBeenCalled()
    rerender(true)
    await waitFor(() => expect(result.current.isSynced).toBe(true))
    expect(repo.list).toHaveBeenCalledOnce()
  })

  it("keeps active tasks when history is large and skips identical writes", () => {
    const active = { id: "active", completed: false }
    const archive = Array.from({ length: 15 }, (_, id) => ({ id, completed: true }))
    const writes = vi.spyOn(Storage.prototype, "setItem")
    try {
      writeCache("task", [...archive, active])
      writeCache("task", [...archive, active])
      expect(writes).toHaveBeenCalledTimes(1)
      expect(readCache("task")).toEqual([...archive.slice(0, 10), active])
      writeCache("task", [{ ...archive[0], description: "x".repeat(1500001) }, active])
      expect(readCache("task")).toEqual([active])
    } finally {
      writes.mockRestore()
    }
  })

  it("keeps one person's copy and wipes another's", () => {
    writeCache("task", [{ id: "a" }])
    expect(readCache("task")).toEqual([{ id: "a" }])
    setCacheUser("u2")
    expect(readCache("task")).toBeNull()
    setCacheUser("u1")
    expect(readCache("task")).toBeNull() // u1's copy was wiped when u2 logged in
  })

  it("restores only the current account after a switch and nothing after logout", async () => {
    saveLastUser({ id: "u1", email: "first@example.test" })
    writeCache("task", [{ id: "first-task" }])
    const second = { id: "u2", email: "second@example.test" }
    saveLastUser(second)
    setCacheUser(second.id)
    writeCache("task", [{ id: "second-task" }])

    vi.resetModules()
    const reopened = await import("./collectionCache")
    expect(reopened.readLastUser()).toEqual(second)
    reopened.setCacheUser(second.id)
    expect(reopened.readCache("task")).toEqual([{ id: "second-task" }])
    reopened.clearAllCaches()

    vi.resetModules()
    const signedOut = await import("./collectionCache")
    expect(signedOut.readLastUser()).toBeNull()
    signedOut.setCacheUser(second.id)
    expect(signedOut.readCache("task")).toBeNull()
  })

  it("forgets everything on log out", () => {
    writeCache("task", [{ id: "a" }])
    clearAllCaches()
    setCacheUser("u1")
    expect(readCache("task")).toBeNull()
  })

  it("remembers the last person until log out, also when another logs in", () => {
    saveLastUser({ id: "u1", email: "a@example.com" })
    setCacheUser("u2")
    expect(readLastUser()).toEqual({ id: "u1", email: "a@example.com" })
    clearAllCaches()
    expect(readLastUser()).toBeNull()
  })

  it("ignores a copy that isn't a list", () => {
    localStorage.setItem("mytracker-cache:v1:u1:task", "{oops")
    expect(readCache("task")).toBeNull()
  })
})

describe("usePersistedCollection with the phone's copy", () => {
  it("shows the copy at once, then the server's answer", async () => {
    writeCache("task", [{ id: "a", updatedAt: "t0", value: "old" }])
    const answer = deferred<Item[]>()
    const repo = { list: () => answer.promise } as unknown as Repository<Item>
    const { result } = renderHook(() => usePersistedCollection(repo, "task"), { wrapper })

    expect(result.current.items.map(i => i.value)).toEqual(["old"])
    expect(result.current.isLoaded).toBe(true)
    expect(result.current.isSynced).toBe(false)

    await act(async () => answer.resolve([{ id: "a", updatedAt: "t1", value: "new" }]))
    expect(result.current.items.map(i => i.value)).toEqual(["new"])
    expect(result.current.isSynced).toBe(true)
    expect(readCache<Item>("task")?.[0].value).toBe("new")
  })

  it("never stores a change that is still on its way or failed", async () => {
    const failing = deferred<Item>()
    const repo: Repository<Item> = {
      list: async () => [],
      create: () => failing.promise,
      update: async () => {
        throw new Error("no")
      },
      remove: async () => {},
      reorder: async () => [],
    }
    const { result } = renderHook(() => usePersistedCollection(repo, "task"), { wrapper })
    await waitFor(() => expect(result.current.isSynced).toBe(true))

    act(() => void result.current.create({ id: "b", updatedAt: "t0", value: "draft" }))
    expect(result.current.items).toHaveLength(1)
    expect(readCache("task")).toEqual([]) // not confirmed yet

    await act(async () => failing.resolve({ id: "b", updatedAt: "t1", value: "draft" }))
    expect(readCache<Item>("task")?.map(i => i.id)).toEqual(["b"]) // confirmed now
  })

  it.each(["read first", "write first"])("keeps a creation across refresh (%s)", async order => {
    const post = deferred<Item>()
    const stale = deferred<Item[]>()
    const item = { id: "a", updatedAt: "t1", value: "draft" }
    let stored: Item[] = []
    const repo: Repository<Item> = {
      list: vi.fn(async () => stored),
      create: async () => {
        stored = [await post.promise]
        return item
      },
      update: vi.fn(),
      remove: vi.fn(),
      reorder: vi.fn(),
    }
    const { result } = renderHook(() => usePersistedCollection(repo, "task"), { wrapper })
    await waitFor(() => expect(result.current.isSynced).toBe(true))
    repo.list = vi.fn(() => (stored.length ? Promise.resolve(stored) : stale.promise))
    let refresh!: Promise<void>
    act(() => {
      void result.current.create(item)
      refresh = result.current.refresh()
    })
    if (order === "read first") await act(async () => stale.resolve([]))
    await act(async () => post.resolve(item))
    await act(async () => {
      stale.resolve([])
      await refresh
    })
    expect(result.current.items).toEqual([item])
    expect(readCache("task")).toEqual([item])
    expect(repo.list).toHaveBeenCalledTimes(1)
  })

  it("ignores a late failure of a superseded read", async () => {
    const delayed = deferred<Item[]>()
    const repo: Repository<Item> = {
      list: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      reorder: vi.fn(),
    }
    const { result } = renderHook(() => usePersistedCollection(repo, "task"), { wrapper })
    await waitFor(() => expect(result.current.isSynced).toBe(true))
    vi.mocked(repo.list).mockImplementationOnce(async () => {
      await delayed.promise
      throw new Error("stale request")
    })
    await act(async () => {
      const older = result.current.refresh()
      await result.current.refresh()
      delayed.resolve([])
      await older
    })
    expect(result.current.loadFailed).toBe(false)
  })

  it("ignores an older initial response after a newer refresh", async () => {
    const initial = deferred<Item[]>()
    const latest = [{ id: "a", updatedAt: "t2", value: "latest" }]
    const repo: Repository<Item> = {
      list: vi.fn().mockReturnValueOnce(initial.promise).mockResolvedValue(latest),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      reorder: vi.fn(),
    }
    const { result } = renderHook(() => usePersistedCollection(repo, "task"), { wrapper })
    await act(async () => result.current.refresh())
    await act(async () => initial.resolve([]))
    expect(result.current.items).toEqual(latest)
    expect(readCache("task")).toEqual(latest)
  })

  it("doesn't let an answer asked for before an edit undo that edit", async () => {
    writeCache("task", [{ id: "a", updatedAt: "t0", value: "old" }])
    const answers = [deferred<Item[]>(), deferred<Item[]>()]
    let call = 0
    const repo: Repository<Item> = {
      list: () => answers[call++].promise,
      create: async i => i,
      update: async (_id, patch) => ({ id: "a", updatedAt: "t1", value: "old", ...patch }),
      remove: async () => {},
      reorder: async () => [],
    }
    const { result } = renderHook(() => usePersistedCollection(repo, "task"), { wrapper })

    // The person edits the cached record before the first answer arrives.
    await act(async () => void (await result.current.update("a", { value: "mine" })))
    // That first answer was asked for before the edit — it must not win.
    await act(async () => answers[0].resolve([{ id: "a", updatedAt: "t0", value: "old" }]))
    expect(result.current.items[0].value).toBe("mine")

    // It is asked again; the fresh answer already has the edit.
    await act(async () => answers[1].resolve([{ id: "a", updatedAt: "t1", value: "mine" }]))
    await waitFor(() => expect(result.current.isSynced).toBe(true))
    expect(result.current.items[0].value).toBe("mine")
    expect(readCache<Item>("task")?.[0].value).toBe("mine")
  })
})
