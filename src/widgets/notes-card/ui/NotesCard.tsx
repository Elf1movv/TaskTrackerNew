import { useId, useState } from "react"
import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { useNavigate } from "react-router"
import {
  Archive,
  Check,
  ChevronDown,
  GripVertical,
  ListPlus,
  Pencil,
  RotateCcw,
  Notebook,
  Trash2,
} from "lucide-react"
import { moveNoteToTask, useNotes, type Note } from "@/entities/note"
import { useTasks } from "@/entities/task"
import { useIsOffline } from "@/shared/lib/pwa"
import { useCompletions, usePendingCreation } from "@/shared/lib/storage"
import { NoteForm } from "@/features/note-form"
import { TaskForm, type TaskDraftFields } from "@/features/task-form"
import { useLanguage } from "@/shared/lib/i18n"
import { generateId } from "@/shared/lib/id"
import { useDragReorder } from "@/shared/lib/dnd"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import { Button } from "@/shared/ui/button"
import { paginate, Pager } from "@/shared/ui/pager"
import { cn } from "@/shared/ui/utils"
import { useNoteConfirmation } from "../model/useNoteConfirmation"

const MOBILE_NOTES_PAGE_SIZE = 5

export function NoteSavedStatus({ noteId }: { noteId: string | null }) {
  const pending = usePendingCreation(noteId)
  const { t } = useLanguage()
  return (
    <span role="status" className="self-center text-meta font-medium text-muted-foreground">
      {noteId && (
        <span key={noteId} className="note-saved">
          {t(pending ? "offline.pending" : "notes.saved")}
        </span>
      )}
    </span>
  )
}

interface NotebookOptions {
  pageSize: number
  descriptionOpen: boolean
  onToggleDescription: () => void
  adding: boolean
  onAdd: () => void
  onCloseAdd: () => void
}

export function NotesCard({
  embedded = false,
  notebook,
  createdNoteId,
}: {
  embedded?: boolean
  notebook?: NotebookOptions
  createdNoteId?: string | null
}) {
  const { notes, isLoaded } = useNotes()
  const { t } = useLanguage()
  const [tab, setTab] = useState<"current" | "archive">("current")
  const [requestedPage, setPage] = useState<number | string>(1)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [seenNoteId, setSeenNoteId] = useState<string | null>(null)
  const [notebookSavedId, confirmNotebookNote] = useNoteConfirmation()
  const cardRef = useRef<HTMLElement>(null)
  const heightTimer = useRef<number | undefined>(undefined)
  const detailId = useId()
  const savedId = notebook ? notebookSavedId : createdNoteId
  if (createdNoteId && createdNoteId !== seenNoteId) {
    setSeenNoteId(createdNoteId)
    setTab("current")
    setPage(createdNoteId)
  }
  useEffect(() => () => window.clearTimeout(heightTimer.current), [])

  function showCreatedNote(id: string) {
    const card = cardRef.current
    if (card?.animate && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      // Preserve the notebook's height while the editor closes and the
      // confirmed row opens in the adjacent column.
      const height = card.getBoundingClientRect().height
      card.style.minHeight = `${height}px`
      window.clearTimeout(heightTimer.current)
      heightTimer.current = window.setTimeout(() => {
        card.style.removeProperty("min-height")
        const natural = card.getBoundingClientRect().height
        if (natural < height - 1) {
          card.animate([{ minHeight: `${height}px` }, { minHeight: `${natural}px` }], {
            duration: 185,
            easing: "cubic-bezier(.22,.62,.36,1)",
          })
        }
      }, 380)
    }
    setTab("current")
    setPage(id)
    setSelectedId(id)
    confirmNotebookNote(id)
  }
  const filtered = notes.filter(note => (tab === "archive" ? !!note.archivedAt : !note.archivedAt))
  const pageSize = notebook?.pageSize ?? MOBILE_NOTES_PAGE_SIZE
  const [previousSize, setPreviousSize] = useState(pageSize)
  if (previousSize !== pageSize) {
    setPreviousSize(pageSize)
    if (typeof requestedPage === "number") {
      const current = paginate(filtered, requestedPage, previousSize)
      const anchor = current.items.findIndex(note => note.id === selectedId)
      setPage(Math.floor((current.start + Math.max(0, anchor)) / pageSize) + 1)
    }
  }
  const pageNumber =
    typeof requestedPage === "number"
      ? requestedPage
      : Math.floor(filtered.findIndex(note => note.id === requestedPage) / pageSize) + 1
  const { page, pageCount, start, items: pageNotes } = paginate(filtered, pageNumber, pageSize)
  if (notebook && typeof requestedPage === "string" && pageNotes.some(note => note.id === requestedPage)) {
    setPage(page)
  }
  const selectedNote = pageNotes.find(note => note.id === selectedId) ?? pageNotes[0]

  const list = (
    <>
      {!isLoaded ? (
        <p className="p-6 text-muted-foreground">{t("notes.loading")}</p>
      ) : pageNotes.length > 0 ? (
        pageNotes.map((note, index) => (
          <div
            key={note.id}
            className={cn(
              !notebook && "border-b border-border last:border-0",
              savedId === note.id && "note-entry",
            )}
          >
            <div className="note-entry-content">
              <NoteRow
                note={note}
                previousId={filtered[start + index - 1]?.id}
                nextId={filtered[start + index + 1]?.id}
                onSelect={notebook ? () => setSelectedId(note.id) : undefined}
                selected={selectedNote?.id === note.id}
              />
            </div>
          </div>
        ))
      ) : (
        <p className="p-6 text-sm text-muted-foreground">{t("notes.empty")}</p>
      )}
      <Pager
        page={page}
        pageCount={pageCount}
        onPageChange={next => {
          setPage(next)
          setSelectedId(null)
        }}
        label={t("notes.title")}
        className="p-3 border-t border-border"
      />
    </>
  )

  return (
    <section
      ref={cardRef}
      className={
        embedded
          ? "min-w-0"
          : "min-w-0 bg-card border border-card-border rounded-xl shadow-card overflow-hidden"
      }
    >
      <div
        data-notes-header
        className={embedded ? "px-3 py-2 border-b border-border" : "p-4 border-b border-border space-y-3"}
      >
        {!embedded && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-lg flex gap-2 items-center">
              <Notebook size={18} className="text-primary" />
              {t("notes.title")}
              <NoteSavedStatus noteId={notebookSavedId} />
            </h2>
            {notebook && (
              <Button
                size="sm"
                variant="outline"
                aria-controls={detailId}
                aria-expanded={notebook.descriptionOpen}
                disabled={notebook.adding}
                onClick={notebook.onToggleDescription}
                data-note-pane-toggle
              >
                {t(notebook.descriptionOpen ? "notes.hideDescription" : "notes.showDescription")}
              </Button>
            )}
          </div>
        )}
        <div className="flex gap-2 flex-wrap">
          {(["current", "archive"] as const).map(value => (
            <Button
              key={value}
              variant={tab === value ? "secondary" : "ghost"}
              className="rounded-md font-semibold aria-pressed:bg-fill"
              size="sm"
              aria-pressed={tab === value}
              onClick={() => {
                setTab(value)
                setPage(1)
                setSelectedId(null)
              }}
            >
              {t(`notes.${value}`)}
              {(notebook || embedded) && value === "current" && <span aria-hidden> · {notes.filter(n => !n.archivedAt).length}</span>}
            </Button>
          ))}
        </div>
      </div>
      {notebook ? (
        <div className="@container/notebook mx-4 mb-4">
          <div
            className={cn(
              notebook.descriptionOpen &&
                "grid min-h-[290px] @min-[400px]/notebook:grid-cols-[minmax(145px,36%)_minmax(0,1fr)]",
            )}
          >
            <div className="min-w-0 pt-3 @min-[400px]/notebook:pr-2.5">{list}</div>
            <div
              id={detailId}
              hidden={!notebook.descriptionOpen}
              className="min-w-0 border-t border-border p-4 @min-[400px]/notebook:border-t-0 @min-[400px]/notebook:border-l"
            >
              {notebook.adding ? (
                <NoteForm onDone={notebook.onCloseAdd} onCreated={showCreatedNote} />
              ) : isLoaded && selectedNote ? (
                <NoteDetails key={selectedNote.id} note={selectedNote} />
              ) : isLoaded && tab === "current" ? (
                <Button size="sm" variant="outline" onClick={notebook.onAdd}>
                  {t("notes.add")}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        list
      )}
    </section>
  )
}

function NoteRow({
  note,
  previousId,
  nextId,
  onSelect,
  selected,
}: {
  note: Note
  previousId?: string
  nextId?: string
  onSelect?: () => void
  selected: boolean
}) {
  const { t } = useLanguage()
  const { updateNote, reorderNotes } = useNotes()
  const offline = useIsOffline()
  const pending = usePendingCreation(note.id)
  const { dropRef, handleRef, isDragging } = useDragReorder<HTMLElement>({
    type: "note",
    id: note.id,
    onHoverMove: reorderNotes,
    canDrag: !pending,
  })
  const [expanded, setExpanded] = useState(false)
  const [editing, setEditing] = useState(false)
  const [movingToTask, setMovingToTask] = useState(false)

  if (editing || movingToTask) {
    return (
      <div className="p-3">
        {editing ? (
          <NoteForm note={note} onDone={() => setEditing(false)} />
        ) : (
          <MoveNoteForm note={note} onDone={() => setMovingToTask(false)} />
        )}
      </div>
    )
  }

  return (
    <article
      ref={dropRef}
      data-note-id={note.id}
      className={cn(
        "group/note min-w-0",
        onSelect ? "relative rounded-md p-3" : "px-4 py-3",
        onSelect && selected && "bg-fill",
        isDragging && "opacity-40",
      )}
    >
      <div className={cn("flex items-start gap-x-2 gap-y-1", !onSelect && "flex-wrap md:flex-nowrap")}>
        <Button
          ref={handleRef}
          disabled={pending}
          variant="ghost"
          size="icon"
          className={cn(
            "size-7 shrink-0 cursor-grab touch-none",
            onSelect &&
              "absolute right-1 top-1 [@media(hover:hover)]:opacity-0 group-hover/note:opacity-100 focus-visible:opacity-100",
          )}
          aria-label={t("notes.reorder")}
          title={t("notes.reorder")}
          onKeyDown={event => {
            const target =
              event.key === "ArrowUp" ? previousId : event.key === "ArrowDown" ? nextId : undefined
            if (target) {
              event.preventDefault()
              reorderNotes(note.id, target)
            }
          }}
        >
          <GripVertical size={15} />
        </Button>
        <button
          type="button"
          role="checkbox"
          aria-checked={note.completed}
          disabled={pending || offline}
          aria-label={t(note.completed ? "notes.undo" : "notes.complete")}
          onClick={() => updateNote(note.id, { completed: !note.completed })}
          className={cn(
            onSelect &&
              "absolute bottom-1 right-1 [@media(hover:hover)]:opacity-0 group-hover/note:opacity-100 focus-visible:opacity-100",
            "size-6 mt-0.5 rounded-full border-2 shrink-0 flex items-center justify-center",
            note.completed
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border hover:border-primary",
          )}
        >
          {note.completed && <Check size={14} strokeWidth={3} />}
        </button>
        <button
          type="button"
          className={cn("flex-1 min-w-0 text-left",onSelect && "pr-5")}
          onClick={onSelect ?? (() => note.description && setExpanded(value => !value))}
          aria-pressed={onSelect ? selected : undefined}
          aria-expanded={!onSelect && note.description ? expanded : undefined}
          aria-controls={!onSelect && note.description ? `note-description-${note.id}` : undefined}
          data-note-select={onSelect ? "" : undefined}
        >
          <span
            className={cn(
              "font-semibold [overflow-wrap:anywhere]",
              note.completed && "line-through text-muted-foreground",
            )}
          >
            {note.title}
          </span>
          {onSelect && (
            <small className="block mt-1 text-xs text-muted-foreground">
              {new Date(note.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
            </small>
          )}
          {!onSelect && note.description && (
            <ChevronDown
              size={14}
              className={cn("inline ml-2 transition-transform", expanded && "rotate-180")}
            />
          )}
        </button>
        {!onSelect && (
          <div className="md:[@media(hover:hover)]:opacity-0 md:[@media(hover:hover)]:group-hover/note:opacity-100 md:[@media(hover:hover)]:focus-within:opacity-100 transition-opacity duration-150 ease-out flex items-center justify-end gap-1 w-full md:w-auto md:-my-1">
            <NoteActions note={note} onEdit={() => setEditing(true)} onMove={() => setMovingToTask(true)} />
          </div>
        )}
      </div>
      {!onSelect && note.description && expanded && (
        <p
          id={`note-description-${note.id}`}
          className="text-sm text-muted-foreground mt-2 whitespace-pre-wrap [overflow-wrap:anywhere]"
        >
          {note.description}
        </p>
      )}
    </article>
  )
}

function NoteDetails({ note }: { note: Note }) {
  const pending = usePendingCreation(note.id)
  const { t } = useLanguage()
  const [form, setForm] = useState<"edit" | "description" | "move" | null>(null)
  return (
    <div data-note-detail={note.id} className="space-y-3">
      {form === "move" ? (
        <MoveNoteForm note={note} onDone={() => setForm(null)} />
      ) : form ? (
        <NoteForm note={note} focusDescription={form === "description"} onDone={() => setForm(null)} />
      ) : (
        <>
          <h3 className="font-bold text-[19px] [overflow-wrap:anywhere]">{note.title}</h3>
          <small className="block text-muted-foreground">
            {new Date(note.updatedAt).toLocaleString(undefined, {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </small>
          {note.description ? (
            <p className="max-w-[65ch] leading-6 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
              {note.description}
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">{t("notes.noDescription")}</p>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setForm("description")}>
                {t("notes.addDescription")}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5 border-t border-border pt-2">
            <NoteActions
              note={note}
              showLabels
              onEdit={() => setForm("edit")}
              onMove={() => setForm("move")}
            />
          </div>
        </>
      )}
    </div>
  )
}

function NoteActions({
  note,
  onEdit,
  onMove,
  showLabels = false,
}: {
  note: Note
  onEdit: () => void
  onMove: () => void
  showLabels?: boolean
}) {
  const { t } = useLanguage()
  const { updateNote, deleteNote } = useNotes()
  const queue = useCompletions()
  const [target, setTarget] = useState<Note | null>(null)
  const offline = useIsOffline()
  if (usePendingCreation(note.id)) return <span className="text-meta">{t("offline.pending")}</span>
  const archiveLabel = t(note.archivedAt ? "notes.restore" : "notes.archiveAction")
  const variant = showLabels ? "outline" : "ghost"
  const size = showLabels ? "sm" : "icon"
  const className = showLabels ? "h-auto min-h-8 whitespace-normal" : "size-8 shrink-0"
  return (
    <>
      <Button
        variant={variant}
        size={size}
        className={className}
        aria-label={t("notes.edit")}
        onClick={onEdit}
      >
        {showLabels ? t("notes.edit") : <Pencil size={14} />}
      </Button>
      {!offline && (
        <>
          <Button
            variant={variant}
            size={size}
            className={className}
            aria-label={t("notes.toTask")}
            title={t("notes.toTask")}
            onClick={onMove}
          >
            {showLabels ? t("notes.toTask") : <ListPlus size={14} />}
          </Button>
          <Button
            variant={variant}
            size={size}
            className={className}
            aria-label={archiveLabel}
            onClick={() =>
              updateNote(note.id, { archivedAt: note.archivedAt ? null : new Date().toISOString() })
            }
          >
            {showLabels ? archiveLabel : note.archivedAt ? <RotateCcw size={14} /> : <Archive size={14} />}
          </Button>
        </>
      )}
      <ConfirmAction
        open={!!target}
        onOpenChange={open => setTarget(open ? note : null)}
        title={t("notes.deleteTitle")}
        description={t("notes.deleteBody")}
        onConfirm={() => target && (queue ? queue.deleteQueued("note", target) : deleteNote(target.id))}
      >
        <Button
          variant={variant}
          size={size}
          className={cn(className, "text-muted-foreground hover:text-destructive")}
          aria-label={t("notes.delete")}
        >
          {showLabels ? t("notes.delete") : <Trash2 size={14} />}
        </Button>
      </ConfirmAction>
    </>
  )
}

function MoveNoteForm({ note, onDone }: { note: Note; onDone: () => void }) {
  const { t } = useLanguage()
  const navigate = useNavigate()
  const { refreshNotes } = useNotes()
  const { refreshTasks } = useTasks()

  // Creating the task and removing this note are atomic on the server.
  async function moveToTask(fields: TaskDraftFields) {
    const id = generateId()
    const moved = await moveNoteToTask(note, { ...fields, id, completedAt: null })
    if (!moved) {
      toast.error(t("notes.moveFailed"))
      await refreshNotes()
      return false
    }
    await Promise.allSettled([refreshNotes(), refreshTasks()])
    toast.success(t("notes.movedToTask"), {
      action: {
        label: t("notifications.open"),
        onClick: () => navigate("/tasks?task=" + encodeURIComponent(id)),
      },
    })
    return true
  }

  return (
    <TaskForm
      draft={{ title: note.title, description: note.description }}
      onCreate={moveToTask}
      onDone={onDone}
    />
  )
}
