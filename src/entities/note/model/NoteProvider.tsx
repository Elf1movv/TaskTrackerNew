import { useMemo, type ReactNode } from "react"
import { generateId } from "@/shared/lib/id"
import { reorderById } from "@/shared/lib/reorder"
import { createRestRepository, overlayEdits, useCompletions, usePersistedCollection } from "@/shared/lib/storage"
import { NoteContext } from "./noteContext"
import type { Note } from "./note"
const repository = createRestRepository<Note>(`${import.meta.env.VITE_API_URL}/notes`)
export function NoteProvider({ children }: { children: ReactNode }) {
  const {
    items: confirmedNotes,
    isLoaded,
    hasSnapshot,
    loadFailed,
    create,
    update,
    remove,
    reorder,
    refresh,
  } = usePersistedCollection(repository, "note")
  const queue = useCompletions()
  const pending = queue?.rows
  const createQueued = queue?.createQueued
  const moveQueued = queue?.moveQueued
  const notes = useMemo(() => {
    if (!pending?.length) return confirmedNotes
    const local: Note[] = []
    for (const { creation, occurredAt } of pending) {
      if (creation && "archivedAt" in creation && !confirmedNotes.some(note => note.id === creation.id))
        local.push({ ...creation, createdAt: occurredAt, updatedAt: occurredAt })
    }
    return overlayEdits([...confirmedNotes, ...local], pending, "note")
  }, [pending, confirmedNotes])
  const value = useMemo(
    () => ({
      notes,
      isLoaded,
      hasSnapshot,
      loadFailed,
      updateNote: update,
      deleteNote: remove,
      reorderNotes: (draggedId: string, targetId: string) => {
        if (moveQueued) {
          const archived = !!notes.find(note => note.id === draggedId)?.archivedAt
          const ids = notes.filter(note => !!note.archivedAt === archived).map(note => note.id)
          return moveQueued({ kind: "note", category: null, archived, ids, from: draggedId, to: targetId })
        }
        return reorder(reorderById(notes, draggedId, targetId))
      },
      refreshNotes: refresh,
      addNote: async (note: Omit<Note, "id" | "createdAt" | "updatedAt">) => {
        const now = new Date().toISOString()
        const id = generateId()
        if (createQueued) return await createQueued({ ...note, id, archivedAt: null }) ? id : null
        const saved = await create({ ...note, id, createdAt: now, updatedAt: now }, { optimistic: false })
        return saved ? id : null
      },
    }),
    [notes, isLoaded, hasSnapshot, loadFailed, update, remove, reorder, refresh, create, createQueued, moveQueued],
  )
  return <NoteContext.Provider value={value}>{children}</NoteContext.Provider>
}
