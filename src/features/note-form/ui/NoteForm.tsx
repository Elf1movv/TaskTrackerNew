import { useEffect, useState } from "react"
import { useCompletions } from "@/shared/lib/storage"
import { useNotes, type Note } from "@/entities/note"
import { useHoldSync } from "@/shared/lib/collectionSync"
import { useLanguage } from "@/shared/lib/i18n"
import { Input } from "@/shared/ui/input"
import { Textarea } from "@/shared/ui/textarea"
import { Button } from "@/shared/ui/button"
// Notes are undated on purpose (iteration 3): a dated "don't forget" is a
// Reminder, so this form only asks for the text.
export function NoteForm({
  note,
  onDone,
  onCreated,
  onSavingChange,
  focusDescription = false,
}: {
  note?: Note
  onDone: () => void
  onCreated?: (id: string) => void
  onSavingChange?: (saving: boolean) => void
  focusDescription?: boolean
}) {
  useHoldSync("note")
  const { t } = useLanguage()
  const { addNote, updateNote } = useNotes()
  const queue = useCompletions()
  const [base] = useState(() => note && ({ title: note.title, description: note.description }))
  const [title, setTitle] = useState(note?.title ?? "")
  const [description, setDescription] = useState(note?.description ?? "")
  const [saving, setSaving] = useState(false)
  const [showSaving, setShowSaving] = useState(false)
  useEffect(() => {
    if (!saving) return
    const timer = window.setTimeout(() => setShowSaving(true), 300)
    return () => window.clearTimeout(timer)
  }, [saving])

  async function save() {
    if (!title.trim() || saving) return
    setSaving(true)
    const fields = { title: title.trim(), description: description.trim() || null }
    if (note && base && queue) {
      if (!(await queue.editQueued("note", note.id, base, fields))) {
        setSaving(false)
        setShowSaving(false)
        return
      }
    } else if (note) updateNote(note.id, fields)
    else {
      onSavingChange?.(true)
      const id = await addNote({ ...fields, archivedAt: null, completed: false })
      onSavingChange?.(false)
      if (!id) {
        setSaving(false)
        setShowSaving(false)
        return
      }
      onCreated?.(id)
    }
    onDone()
  }
  return (
    <div className="bg-card border border-primary/25 rounded-xl p-5 space-y-3 min-w-0">
      <Input
        autoFocus={!focusDescription}
        aria-label={t("notes.placeholder")}
        placeholder={t("notes.placeholder")}
        value={title}
        maxLength={500}
        readOnly={saving}
        onChange={e => setTitle(e.target.value)}
      />
      <Textarea
        autoFocus={focusDescription}
        maxLength={50000}
        aria-label={t("notes.description")}
        placeholder={t("notes.description")}
        value={description}
        readOnly={saving}
        onChange={e => {
          setDescription(e.target.value)
          e.target.style.height = "auto"
          e.target.style.height = `${e.target.scrollHeight}px`
        }}
        className="min-h-20 resize-none break-words"
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" disabled={saving} onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button size="sm" disabled={saving || !title.trim()} onClick={() => void save()}>
          {showSaving ? t("notes.saving") : t("common.save")}
        </Button>
      </div>
    </div>
  )
}
