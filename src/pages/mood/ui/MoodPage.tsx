import { useRef, useState } from "react"
import { useLocation } from "react-router"
import { Pencil, Trash2, ChevronDown } from "lucide-react"
import { type MoodEntry, factorLabel, ratingLabel, useMood } from "@/entities/mood"
import { useLanguage } from "@/shared/lib/i18n"
import { OfflineNotice, InfoPopover } from "@/shared/ui/offline-info"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { RatingFace } from "@/shared/ui/rating-face"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/dialog"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/shared/ui/alert-dialog"
import { MoodAnalytics } from "./MoodAnalytics"
import { MoodHero } from "./MoodHero"
import { MoodForm } from "./MoodForm"

const panel = "rounded-2xl border border-border bg-card p-4 md:p-5 space-y-4"
type Selection = { ids: Set<string>; title: string; version: string; scope: string }

export function MoodPage() {
  const { language } = useLanguage()
  const ru = language === "ru"
  const location = useLocation()
  const { entries, loaded, loading, busy, error, refresh, showToday, setShowToday, create, update, remove } =
    useMood()
  const preset = location.state?.score
  const [draft, setDraft] = useState<{ key: string; score: number | null } | null>(null)
  const score =
    draft?.key === location.key
      ? draft.score
      : typeof preset === "number" && Number.isInteger(preset) && preset >= 1 && preset <= 5
        ? preset
        : null
  const pick = (value: number | null) => setDraft({ key: location.key, score: value })
  const [expanded, setExpanded] = useState(true)
  const [saved, setSaved] = useState(false)
  const offline = useIsOffline()
  const disabled = offline || busy || !loaded
  const [editing, setEditing] = useState<MoodEntry | null>(null)
  const [deleting, setDeleting] = useState<MoodEntry | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [limit, setLimit] = useState(10)
  const history = useRef<HTMLElement>(null)
  // An edit can remove an entry from a factor or move it to another period.
  // Drop the selection when the dataset changes, even on another device.
  const version = language + entries.map(e => e.id + ":" + e.updatedAt).join(",")
  const latest = entries.reduce<MoodEntry | undefined>(
    (last, e) => (!last || Date.parse(e.recordedAt) > Date.parse(last.recordedAt) ? e : last),
    undefined,
  )
  function date(entry: MoodEntry) {
    return new Date(entry.recordedAt).toLocaleString(ru ? "ru-RU" : "en-GB", {
      timeZone: entry.timeZone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    })
  }
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 pt-3 pb-10 md:px-10 md:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1>{ru ? "Настроение" : "Mood"}</h1>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={showToday} onCheckedChange={value => setShowToday(value === true)} />
          {ru ? "Показывать на «Сегодня»" : "Show on Today"}
        </label>
      </div>
      {offline && error ? (
        <OfflineNotice>{error}</OfflineNotice>
      ) : error && !editing && score === null ? (
        <div role="alert">
          {error}{" "}
          <Button variant="outline" disabled={loading || busy} onClick={() => void refresh()}>
            {ru ? "Повторить" : "Retry"}
          </Button>
        </div>
      ) : null}
      {loading && !loaded && <p>{ru ? "Загрузка…" : "Loading…"}</p>}
      {loaded && (
        <>
          <MoodHero
            entry={latest}
            date={latest ? date(latest) : ""}
            disabled={disabled}
            onPick={n => {
              setSaved(false)
              pick(n)
            }}
          />
          {saved && <p role="status">{ru ? "Отметка добавлена" : "Mood saved"}</p>}
          <MoodAnalytics
            entries={entries}
            onSelect={(items, title, scope) => {
              setSelection({ ids: new Set(items.map(e => e.id)), title, version, scope })
              setLimit(10)
              setExpanded(true)
              requestAnimationFrame(() => history.current?.scrollIntoView({ block: "start" }))
            }}
            history={(items, scope) => {
              const filter = selection?.version === version && selection.scope === scope ? selection : null
              const records = items
                .filter(e => !filter || filter.ids.has(e.id))
                .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))
              return (
                <section ref={history} className={panel + " scroll-mt-20"}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2>
                      <Button variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                        {ru ? "История" : "History"} · {records.length}
                        <ChevronDown className={expanded ? "rotate-180" : ""} />
                      </Button>
                    </h2>
                    {filter && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setSelection(null)
                          setLimit(10)
                        }}
                      >
                        {ru ? "Весь период" : "Entire period"}
                      </Button>
                    )}
                  </div>
                  {expanded && (
                    <>
                      {filter && <p className="text-sm text-muted-foreground">{filter.title}</p>}
                      {!records.length && <p>{ru ? "Нет отметок" : "No entries"}</p>}
                      {records.slice(0, limit).map(entry => (
                        <div key={entry.id} className="flex items-start justify-between gap-2 border-t pt-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <RatingFace value={entry.score} />
                              <strong>
                                {ratingLabel(entry.score, language)} · {entry.score}/5
                              </strong>
                              <time className="text-sm text-muted-foreground" dateTime={entry.recordedAt}>
                                {date(entry)}
                              </time>
                            </div>
                            {entry.factors.length > 0 && (
                              <p className="text-sm text-muted-foreground">
                                {entry.factors.map(f => factorLabel(f, language)).join(" · ")}
                              </p>
                            )}
                            {entry.comment && (
                              <p className="whitespace-pre-wrap wrap-anywhere">{entry.comment}</p>
                            )}
                          </div>
                          <div className="flex">
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={disabled}
                              aria-label={ru ? "Изменить" : "Edit"}
                              onClick={() => setEditing(entry)}
                            >
                              <Pencil />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={disabled}
                              aria-label={ru ? "Удалить" : "Delete"}
                              onClick={() => setDeleting(entry)}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        </div>
                      ))}
                      {records.length > limit && (
                        <Button variant="outline" onClick={() => setLimit(limit + 10)}>
                          {ru ? "Показать ещё" : "Show more"}
                        </Button>
                      )}
                    </>
                  )}
                </section>
              )
            }}
          />
          {score !== null && (
            <Dialog
              open
              onOpenChange={open => {
                if (!open && !busy) pick(null)
              }}
            >
              <DialogContent className="max-h-[90dvh] overflow-y-auto">
                <div className="flex items-center">
                  <DialogTitle>{ru ? "Как вы сейчас?" : "How are you feeling?"}</DialogTitle>
                  <InfoPopover label={ru ? "Как сохранить оценку" : "Saving a rating"}>
                    {ru
                      ? "Проверьте оценку перед сохранением. Можно добавить факторы, время и комментарий."
                      : "Check the rating before saving. You can add factors, a time and a comment."}
                  </InfoPopover>
                </div>
                <DialogDescription className="sr-only">
                  {ru ? "Подтверждение оценки" : "Confirm rating"}
                </DialogDescription>
                {error && <p role="alert">{error}</p>}
                <MoodForm
                  key={location.key}
                  quick
                  initialScore={score}
                  disabled={disabled}
                  onSave={async data => {
                    const ok = await create(data)
                    if (ok) {
                      pick(null)
                      setSaved(true)
                      setSelection(null)
                      setExpanded(true)
                    }
                    return ok
                  }}
                />
              </DialogContent>
            </Dialog>
          )}
        </>
      )}
      {editing && (
        <Dialog
          open
          onOpenChange={open => {
            if (!open && !busy) setEditing(null)
          }}
        >
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogTitle>{ru ? "Изменить отметку" : "Edit mood"}</DialogTitle>
            <DialogDescription>{date(editing)}</DialogDescription>
            {offline && error ? <OfflineNotice>{error}</OfflineNotice> : error && <p role="alert">{error}</p>}
            <MoodForm
              entry={editing}
              disabled={disabled}
              onSave={async data => {
                const ok = await update(editing, data)
                if (ok) setEditing(null)
                return ok
              }}
            />
          </DialogContent>
        </Dialog>
      )}
      <AlertDialog
        open={!!deleting}
        onOpenChange={open => {
          if (!open) setDeleting(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{ru ? "Удалить отметку?" : "Delete mood entry?"}</AlertDialogTitle>
          <AlertDialogDescription>
            {deleting && date(deleting)} · {ru ? "Это действие нельзя отменить." : "This cannot be undone."}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{ru ? "Отмена" : "Cancel"}</AlertDialogCancel>
            <AlertDialogAction
              disabled={disabled}
              onClick={() => {
                if (deleting) void remove(deleting)
              }}
            >
              {ru ? "Удалить" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
