import { createContext, useContext } from "react"
import type { Note } from "./note"
export interface NoteContextValue {
  notes: Note[]
  isLoaded: boolean
  hasSnapshot: boolean
  loadFailed: boolean
  addNote: (note: Omit<Note, "id" | "createdAt" | "updatedAt">) => Promise<string | null>
  updateNote: (id: string, patch: Partial<Note>) => void
  deleteNote: (id: string) => void
  reorderNotes: (draggedId: string, targetId: string) => void
  refreshNotes: () => Promise<void>
}
export const NoteContext = createContext<NoteContextValue | null>(null)
export function useNotes() {
  const value = useContext(NoteContext)
  if (!value) throw new Error("NoteProvider required")
  return value
}
