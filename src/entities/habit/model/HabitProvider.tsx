import { useCallback, useMemo, type ReactNode } from "react"
import { generateId } from "@/shared/lib/id"
import { reorderById } from "@/shared/lib/reorder"
import { overlayHabits, useCompletions, usePersistedCollection } from "@/shared/lib/storage"
import { habitRepository } from "../api/habitRepository"
import { HabitContext } from "./habitContext"
import type { Habit } from "./habit"

export function HabitProvider({ children }: { children: ReactNode }) {
  const {
    items: confirmedHabits,
    isLoaded,
    hasSnapshot,
    loadFailed,
    isSynced,
    create,
    update,
    remove,
    reorder,
    refresh,
  } = usePersistedCollection<Habit>(habitRepository, "habit")

  const queue = useCompletions()
  const pending = queue?.rows
  const habits = useMemo(() => pending ? overlayHabits(confirmedHabits, pending) : confirmedHabits, [confirmedHabits, pending])
  const enqueue = queue?.enqueue
  const addHabit = useCallback(
    (habit: Omit<Habit, "id" | "updatedAt" | "createdAt" | "completedDates">) => {
      // updatedAt/createdAt are placeholders here — usePersistedCollection.create
      // replaces them with the server's real values once the request resolves.
      const now = new Date().toISOString()
      const id = generateId()
      create({
        ...habit,
        id,
        completedDates: [],
        updatedAt: now,
        createdAt: now,
      })
      return id
    },
    [create],
  )

  const updateHabit = useCallback(
    (id: string, patch: Partial<Omit<Habit, "id" | "updatedAt">>) => update(id, patch),
    [update],
  )

  const deleteHabit = useCallback((id: string) => remove(id), [remove])

  const reorderHabitsInGroup = useCallback(
    (groupId: string, draggedId: string, targetId: string) => {
      const groupHabits = habits.filter(h => h.groupId === groupId)
      reorder(reorderById(groupHabits, draggedId, targetId))
    },
    [habits, reorder],
  )

  const moveHabitToGroup = useCallback(
    async (habitId: string, targetGroupId: string) => {
      const habit = habits.find(h => h.id === habitId)
      if (!habit || habit.groupId === targetGroupId) return
      // Awaited, not fired in parallel with reorder() below: update() and
      // reorder() are two separate request queues (see
      // usePersistedCollection.ts's pendingUpdates/pendingReorder), so
      // nothing serializes them against each other. Firing both at once let
      // reorder()'s server-side updatedAt bump land before update()'s PATCH
      // did, which then carried a now-stale expectedUpdatedAt and got a
      // false "changed elsewhere" conflict. Awaiting update() first means
      // reorder() only starts once this habit's updatedAt is settled.
      const movedHabit = await update(habitId, { groupId: targetGroupId })
      if (!movedHabit) return
      // Also re-sequences order so the moved habit lands at the end of its
      // new group instead of keeping whatever numeric order it had in its
      // old one (order is never exposed to the client as a raw number, so
      // "append" has to go through reorder() like this, not arithmetic).
      // Uses update()'s server-confirmed result, not the `habit` snapshot
      // from above — that snapshot's updatedAt is already stale by this
      // point, and feeding it into reorder()'s optimistic state would
      // silently overwrite the fresh value update() just applied, breaking
      // this same habit's *next* move with a real (not false) conflict.
      const targetGroupHabits = habits.filter(h => h.groupId === targetGroupId)
      reorder([...targetGroupHabits, movedHabit])
    },
    [habits, update, reorder],
  )

  const toggleHabit = useCallback(
    async (id: string, date: string) => {
      const habit = habits.find(h => h.id === id)
      if (!habit) return
      const hasDate = habit.completedDates.includes(date)
      if (enqueue) {
        await enqueue({ kind: "habit", id, day: date, completed: !hasDate, expectedUpdatedAt: habit.updatedAt })
        return
      }
      const completedDates = hasDate
        ? habit.completedDates.filter(d => d !== date)
        : [...habit.completedDates, date]
      await update(id, { completedDates })
    },
    [habits, update, enqueue],
  )

  const value = useMemo(
    () => ({
      habits,
      isLoaded,
      hasSnapshot,
      loadFailed,
      isSynced,
      addHabit,
      updateHabit,
      deleteHabit,
      reorderHabitsInGroup,
      moveHabitToGroup,
      toggleHabit,
      refreshHabits: refresh,
    }),
    [
      habits,
      isLoaded,
      hasSnapshot,
      loadFailed,
      isSynced,
      addHabit,
      updateHabit,
      deleteHabit,
      reorderHabitsInGroup,
      moveHabitToGroup,
      toggleHabit,
      refresh,
    ],
  )

  return <HabitContext.Provider value={value}>{children}</HabitContext.Provider>
}
