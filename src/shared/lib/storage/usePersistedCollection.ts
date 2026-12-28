import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { useLanguage, type TranslationKey } from "@/shared/lib/i18n"
import { isNetworkError, isOfflineMode, reportNetworkFailure } from "@/shared/lib/pwa"
import { isEditing, useSyncRefresh } from "../collectionSync"
import { collectionOwner, readCache, writeCache } from "./collectionCache"
import { ConflictError, type Repository } from "./repository"

const ENTITY_TRANSLATION_KEYS: Record<string, TranslationKey> = {
  task: "toast.entityTask",
  note: "notes.title",
  plan: "plans.title",
  goal: "toast.entityGoal",
  habit: "toast.entityHabit",
  habitGroup: "toast.entityHabitGroup",
  category: "toast.entityCategory",
  reminder: "toast.entityReminder",
}

// Loads a collection from a Repository on mount, then exposes granular
// create/update/remove/reorder actions instead of a raw setter — each one
// defaults to an optimistic change, fires exactly one network request, and
// rolls back (with a toast) if it fails. This is what replaced the old
// "mutate local array, resync the whole thing" pattern — see
// docs/ARCHITECTURE.md for why that pattern was replaced.
export function usePersistedCollection<T extends { id: string; updatedAt: string }>(
  repository: Repository<T>,
  entityLabel: string,
  enabled = true,
  cacheLabel = entityLabel,
) {
  const { t } = useLanguage()
  const entity = t(ENTITY_TRANSLATION_KEYS[entityLabel] ?? "toast.entityTask")
  // "Show at once, check at once" (2026-11-18, collectionCache.ts): start from
  // the copy kept on the phone, then replace it with the server's answer.
  // isLoaded = there is something to show (copy or server); isSynced = the
  // server has answered (use it before concluding a record doesn't exist).
  const [cached] = useState(() => readCache<T>(cacheLabel) ?? (cacheLabel!==entityLabel?readCache<T>(entityLabel):null))
  const [items, setItems] = useState<T[]>(() => cached ?? [])
  const [isLoaded, setIsLoaded] = useState(cached !== null)
  const [isSynced, setIsSynced] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  // The server-confirmed state - what goes into the phone's copy. Changes
  // still on their way (or rolled back) live only in `items`, never here.
  const confirmed = useRef<T[]>(cached ?? [])
  const owner = collectionOwner()
  const saveConfirmed = useCallback(
    (next: T[]) => {
      confirmed.current = next
      if (collectionOwner() === owner) writeCache(cacheLabel, next)
    },
    [cacheLabel, owner],
  )

  // Every create/update/remove/reorder bumps `edits` and sits in `inFlight`
  // until the server answers. A list() asked for BEFORE an edit may come back
  // without it: applying that answer would undo what the person just did on
  // the cached screen. Such an answer is dropped and asked for again once the
  // edits have reached the server.
  const edits = useRef(0)
  const inFlight = useRef(new Set<Promise<unknown>>())
  // Offline view (step 1, 2026-11-18): no queue of changes yet, so a change
  // made without a network is refused honestly instead of failing later.
  // Step 2 replaces this with a queue.
  const refuseOffline = useCallback(() => {
    if (!isOfflineMode()) return false
    toast.error(t("offline.readOnly"))
    return true
  }, [t])

  // A change that failed because the network is gone (phones often don't say
  // so themselves, 2026-11-19): switch to offline mode and say "no network"
  // instead of "couldn't save". The change itself is rolled back as before.
  const failureToast = useCallback(
    (err: unknown, message: string) => {
      if (isNetworkError(err)) {
        reportNetworkFailure()
        toast.error(t("offline.readOnly"))
      } else toast.error(message)
      console.error(err)
    },
    [t],
  )

  const track = useCallback(<P>(request: Promise<P>): Promise<P> => {
    edits.current++
    inFlight.current.add(request)
    void request.finally(() => inFlight.current.delete(request))
    return request
  }, [])

  // Initial loads and explicit refreshes compete for the same snapshot.
  // Only the most recent read may publish a result or report a failure.
  const pendingUpdates = useRef(new Map<string, Promise<T>>())
  const readId = useRef(0)
  const read = useCallback(async (background: boolean) => {
    if (!enabled) return false
    const id = ++readId.current
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        // A write already in progress won't bump edits again when it commits.
        // Wait for it before asking the server for a snapshot.
        if (inFlight.current.size) await Promise.allSettled([...inFlight.current])
        if (id !== readId.current || collectionOwner() !== owner) return false
        if (inFlight.current.size) continue

        const before = edits.current
        const snapshot = repository.snapshot ? await repository.snapshot(confirmed.current) : undefined
        const list = snapshot ? snapshot.items : await repository.list()
        if (id !== readId.current || collectionOwner() !== owner || (background && isEditing(entityLabel))) return false
        if (before !== edits.current) continue

        // A later edit must start from the freshly read server version.
        pendingUpdates.current.clear()
        snapshot?.commit()
        setItems(list)
        saveConfirmed(list)
        setIsLoaded(true)
        setIsSynced(true)
        setLoadFailed(false)
        return true
      }
      // Continuous edits prevented a stable read. Keep the current view.
      setIsLoaded(true)
      return false
    } catch (error) {
      if (id !== readId.current) return false
      setIsLoaded(true)
      setLoadFailed(true)
      if (isNetworkError(error)) reportNetworkFailure()
      throw error
    }
  }, [repository, saveConfirmed, owner, entityLabel, enabled])

  const refresh = useCallback(async () => {
    await read(false)
  }, [read])
  const sync = useCallback(() => read(true), [read])
  useSyncRefresh(entityLabel, sync, enabled)

  useEffect(() => {
    if (entityLabel !== "habit" && entityLabel !== "task" && entityLabel !== "note" && entityLabel !== "plan" && entityLabel !== "reminder") return
    const handler = (event: Event) => {
      const { kind, reads } = (event as CustomEvent).detail
      if (kind === entityLabel) reads.push(read(false))
    }
    window.addEventListener("completion-saved", handler)
    return () => window.removeEventListener("completion-saved", handler)
  }, [entityLabel, read])

  const cancelReads = useCallback(() => {
    readId.current++
  }, [])

  useEffect(() => {
    async function load() {
      await refresh()
    }
    void load().catch(console.error)
    return cancelReads
  }, [refresh, cancelReads])

  useEffect(() => {
    const handler = (event: Event) => {
      if ((event as CustomEvent<string[]>).detail.includes(entityLabel)) void refresh().catch(console.error)
    }
    window.addEventListener("collection-invalidated", handler)
    return () => window.removeEventListener("collection-invalidated", handler)
  }, [entityLabel, refresh])

  // Creates still on their way to the server, by id — remove() waits for
  // the matching one, so deleting a record right after making it (the
  // onboarding undoing what a skipped run created) can't send the DELETE
  // before the POST and get a 404.
  const pendingCreates = useRef(new Map<string, Promise<boolean>>())

  // `prepend` puts the new item first instead of last — for collections
  // whose server also gives new records the first place (goals, 2026-11-12).
  const create = useCallback(
    (item: T, { prepend = false, optimistic = true }: { prepend?: boolean; optimistic?: boolean } = {}) => {
      if (refuseOffline()) return Promise.resolve(false)
      if (optimistic) setItems(prev => (prepend ? [item, ...prev] : [...prev, item]))
      const request = (async () => {
        try {
          const saved = await repository.create(item)
          setItems(prev => {
            if (optimistic) return prev.map(i => (i.id === item.id ? saved : i))
            if (prev.some(i => i.id === saved.id)) return prev.map(i => (i.id === saved.id ? saved : i))
            return prepend ? [saved, ...prev] : [...prev, saved]
          })
          const rest = confirmed.current.filter(i => i.id !== saved.id)
          saveConfirmed(prepend ? [saved, ...rest] : [...rest, saved])
          return true
        } catch (err) {
          if (optimistic) setItems(prev => prev.filter(i => i.id !== item.id))
          failureToast(err, t("toast.createFailed", { entity }))
          return false
        } finally {
          pendingCreates.current.delete(item.id)
        }
      })()
      pendingCreates.current.set(item.id, request)
      return track(request)
    },
    [repository, t, entity, saveConfirmed, track, refuseOffline, failureToast],
  )

  // Keyed by item id — chains same-item update() calls one after another
  // instead of letting them race. Without this, dragging a goal's
  // milestones fires several update() calls in quick succession (one per
  // hover step); each one reads `expectedUpdatedAt` from React state
  // captured before any of the earlier calls' server responses land, so
  // the second call sends an already-stale timestamp and gets a false
  // "changed elsewhere" conflict — even though nothing outside this tab
  // touched the record. Chaining off the previous call's *server-confirmed*
  // result (not locally-captured state) closes that race for every caller
  // of update(), not just milestone reordering. create/remove/reorder don't
  // need this — they either have no server-side conflict check at all, or
  // (create) always target a brand-new id that can't collide with itself.


  const update = useCallback(
    async (id: string, patch: Partial<T>, onResult?: (saved: boolean) => void) => {
      const previous = items.find(i => i.id === id)
      if (!previous || refuseOffline()) {
        onResult?.(false)
        return previous
      }
      setItems(prev => prev.map(i => (i.id === id ? { ...i, ...patch } : i)))

      const priorChain = pendingUpdates.current.get(id) ?? Promise.resolve(previous)
      const thisUpdate = priorChain.then(async base => {
        try {
          const saved = await repository.update(id, patch, base.updatedAt)
          setItems(prev => prev.map(i => (i.id === id ? saved : i)))
          saveConfirmed(confirmed.current.map(i => (i.id === id ? saved : i)))
          return { item: saved, saved: true }
        } catch (err) {
          if (err instanceof ConflictError) {
            const current = err.current as T
            setItems(prev => prev.map(i => (i.id === id ? current : i)))
            saveConfirmed(confirmed.current.map(i => (i.id === id ? current : i)))
            toast.error(t("toast.conflict", { entity }))
            console.error(err)
            return { item: current, saved: false }
          }
          setItems(prev => prev.map(i => (i.id === id ? previous : i)))
          failureToast(err, t("toast.updateFailed", { entity }))
          return { item: base, saved: false }
        }
      })
      pendingUpdates.current.set(
        id,
        thisUpdate.then(result => result.item),
      )
      track(thisUpdate)
      // Returns the server-confirmed item (or, on conflict/failure, whatever
      // was actually applied locally) — a caller that needs to act on this
      // item right after (e.g. moveHabitToGroup building a reorder() list)
      // must use this return value, not a pre-update snapshot from its own
      // closure: that snapshot's updatedAt goes stale the moment this call
      // resolves, and feeding it back into another write reintroduces the
      // exact same false-conflict race this queuing was built to prevent.
      const result = await thisUpdate
      onResult?.(result.saved)
      return result.item
    },
    [items, repository, t, entity, saveConfirmed, track, refuseOffline, failureToast],
  )

  const removeConfirmed = useCallback(
    (id: string) => {
      if (refuseOffline()) return Promise.resolve(false)
      const previous = items
      setItems(prev => prev.filter(i => i.id !== id))
      return track(
        (async () => {
          const pendingCreate = pendingCreates.current.get(id)
          // A create that failed has already taken the item away — nothing to delete.
          if (pendingCreate && !(await pendingCreate)) return false
          try {
            await repository.remove(id)
            saveConfirmed(confirmed.current.filter(i => i.id !== id))
            return true
          } catch (err) {
            setItems(previous)
            failureToast(err, t("toast.deleteFailed", { entity }))
            return false
          }
        })(),
      )
    },
    [items, repository, t, entity, saveConfirmed, track, refuseOffline, failureToast],
  )

  const remove = useCallback(
    async (id: string) => {
      await removeConfirmed(id)
    },
    [removeConfirmed],
  )

  // Chains reorder() calls one after another instead of letting them race —
  // a single drag gesture can still call reorder() more than once (moving
  // across several targets), and without this each call fired its own
  // concurrent full-payload request racing all the others, which is what
  // let overlapping backend transactions deadlock (see LEARNING.md,
  // 2026-09-21). The optimistic setItems below still applies immediately
  // on every call, so dragging stays visually instant — only the actual
  // network round trips get serialized.
  const pendingReorder = useRef<Promise<void>>(Promise.resolve())

  const reorder = useCallback(
    (
      nextItems: T[],
      // Which network call to send the reordered {id, order}[] payload to
      // — defaults to this repository's own `reorder`. An entity with a
      // second, independent ordering axis could pass a different function
      // here and get the same optimistic-update/queue protection. (Habit's
      // todayOrder used this until audit batch 4 merged the two orders.)
      reorderRequest: (
        order: { id: string; order: number }[],
      ) => Promise<{ id: string; updatedAt: string }[]> = repository.reorder,
    ) => {
      if (refuseOffline()) return Promise.resolve()
      const previous = items
      // Most callers pass the whole collection in its new order, but some
      // (e.g. habits reordering within one group) pass only a subset —
      // replacing `items` outright would then wholesale-discard every item
      // that subset left out, until the next refresh/reload brought it
      // back. Keeping whatever the subset excluded, appended after it,
      // makes this safe either way: a full-collection call still ends up
      // as exactly `nextItems` (nothing left over to keep), and a subset
      // call keeps the rest of the collection intact.
      const nextIds = new Set(nextItems.map(i => i.id))
      setItems([...previous.filter(i => !nextIds.has(i.id)), ...nextItems])
      const thisReorder = pendingReorder.current.then(async () => {
        try {
          const updated = await reorderRequest(
            nextItems.map((item, index) => ({ id: item.id, order: index })),
          )
          const freshUpdatedAt = new Map(updated.map(u => [u.id, u.updatedAt]))
          setItems(prev =>
            prev.map(i => (freshUpdatedAt.has(i.id) ? { ...i, updatedAt: freshUpdatedAt.get(i.id)! } : i)),
          )
          // The server bumps updatedAt on every reordered row (it's an
          // @updatedAt column) even though only `order` changed — but
          // update()'s own per-id chain (pendingUpdates below) only ever
          // chains off a *previous update()'s* result, with no way to know
          // a reorder() touched this id too. Left alone, a follow-up
          // update() on one of these ids (e.g. moving the same habit to
          // yet another group right after) would send the pre-reorder
          // updatedAt and get a real conflict from the server — not a bug
          // in that update(), just a stale base it was never told about.
          // Seeding the chain here with the reorder-confirmed item closes
          // that gap for the common case (the next update() starts after
          // this reorder has resolved); a genuinely concurrent update() for
          // the same id, mid-flight right as this resolves, is the one
          // narrow case this doesn't cover.
          nextItems.forEach(item => {
            const updatedAt = freshUpdatedAt.get(item.id)
            if (updatedAt) pendingUpdates.current.set(item.id, Promise.resolve({ ...item, updatedAt }))
          })
          // Same new order in the confirmed copy, with each record's own
          // confirmed fields (not edits still on their way).
          const byId = new Map(confirmed.current.map(i => [i.id, i]))
          const moved = nextItems
            .map(n => byId.get(n.id))
            .filter((i): i is T => i !== undefined)
            .map(i => (freshUpdatedAt.has(i.id) ? { ...i, updatedAt: freshUpdatedAt.get(i.id)! } : i))
          saveConfirmed([...confirmed.current.filter(i => !nextIds.has(i.id)), ...moved])
        } catch (err) {
          setItems(previous)
          failureToast(err, t("toast.reorderFailed"))
        }
      })
      pendingReorder.current = thisReorder
      return track(thisReorder)
    },
    [items, repository, t, saveConfirmed, track, refuseOffline, failureToast],
  )

  return {
    items,
    isLoaded,
    isSynced,
    hasSnapshot: cached !== null || isSynced,
    loadFailed,
    create,
    update,
    remove,
    removeConfirmed,
    reorder,
    refresh,
  }
}
