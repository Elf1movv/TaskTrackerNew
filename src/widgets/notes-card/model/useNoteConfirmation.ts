import { useEffect, useState } from "react"

export function useNoteConfirmation() {
  const [noteId, setNoteId] = useState<string | null>(null)
  useEffect(() => {
    if (!noteId) return
    const timer = window.setTimeout(() => setNoteId(null), 2540)
    return () => window.clearTimeout(timer)
  }, [noteId])
  return [noteId, setNoteId] as const
}
