import { useMemo, type ReactNode } from "react"
import { generateId } from "@/shared/lib/id"
import { reorderById } from "@/shared/lib/reorder"
import { createRestRepository, usePersistedCollection } from "@/shared/lib/storage"
import { NoteContext } from "./noteContext"
import type { Note } from "./note"
const repository = createRestRepository<Note>(`${import.meta.env.VITE_API_URL}/notes`)
export function NoteProvider({ children }: { children: ReactNode }) {
  const {
    items: notes,
    isLoaded,
    hasSnapshot,
    loadFailed,
    create,
    update,
    remove,
    reorder,
    refresh,
  } = usePersistedCollection(repository, "note")
  const value = useMemo(
    () => ({
      notes,
      isLoaded,
      hasSnapshot,
      loadFailed,
      updateNote: update,
      deleteNote: remove,
      reorderNotes: (draggedId: string, targetId: string) => reorder(reorderById(notes, draggedId, targetId)),
      refreshNotes: refresh,
      addNote: async (note: Omit<Note, "id" | "createdAt" | "updatedAt">) => {
        const now = new Date().toISOString()
        const id = generateId()
        const saved = await create({ ...note, id, createdAt: now, updatedAt: now }, { optimistic: false })
        return saved ? id : null
      },
    }),
    [notes, isLoaded, hasSnapshot, loadFailed, update, remove, reorder, refresh, create],
  )
  return <NoteContext.Provider value={value}>{children}</NoteContext.Provider>
}
