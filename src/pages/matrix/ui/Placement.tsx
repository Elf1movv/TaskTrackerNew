import { useState } from "react"
import { Check, Search, Timer, MinusCircle } from "lucide-react"
import { openPomodoro } from "@/features/pomodoro"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { Button } from "@/shared/ui/button"
import { Input } from "@/shared/ui/input"
import { Checkbox } from "@/shared/ui/checkbox"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/dialog"
import { key, kinds, type Kind, type Entry } from "@/entities/matrix"
import { labels, type Card } from "@/widgets/matrix-summary"
import { Details } from "./Details"
import styles from "./matrix.module.css"

export type PlacementRequest = { card?: Card; entry?: Entry; zone: number }
export type Change = { kind: Kind; id: string; version: string | null }
type Props = {
  request: PlacementRequest
  cards: Card[]
  entries: Map<string, Entry>
  unavailable: boolean
  busy: boolean
  error: string | null
  close: () => void
  save: (items: Change[], zone: number | null) => void
}

export function Placement({ request, cards, entries, busy, unavailable, error, close, save }: Props) {
  const offline = useIsOffline()
  const { language } = useLanguage()
  const ru = language === "ru"
  const { names, types, importance, urgency } = labels(ru)
  // Freeze the version the user opened even when the page refreshes on focus.
  const [{ card, entry }] = useState(request)
  const [to, setTo] = useState(request.zone)
  const [query, setQuery] = useState("")
  const [type, setType] = useState<Kind>()
  const [picked, setPicked] = useState<string[]>([])
  const options = cards.filter(c => !c.completed)
  const results = options.filter(
    c =>
      (!type || type === c.kind) &&
      [c.title, c.parent, c.task?.category].some(title =>
        title?.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  )
  const chosen = card ? [card] : options.filter(c => picked.includes(key(c)))
  const changes = chosen.map(({ kind, id }) => ({ kind, id, version: entry?.version ?? null }))
  const changed =
    chosen.some(
      c => entries.get(key(c))?.version !== entry?.version || !cards.some(next => key(next) === key(c)),
    ) ||
    (!card && chosen.length !== picked.length)
  return (
    <Dialog
      open
      onOpenChange={v => {
        if (!v && !busy) close()
      }}
    >
      <DialogContent className="grid-cols-[minmax(0,1fr)] auto-rows-max content-start gap-3 p-4 sm:p-6 sm:max-w-xl">
        <DialogTitle className="pr-8">
          {entry ? (ru ? "Переместить" : "Move") : ru ? "Добавить в матрицу" : "Add to matrix"}
        </DialogTitle>
        <DialogDescription>
          {card
            ? ru
              ? "Срок и приоритет останутся прежними."
              : "Due date and priority stay the same."
            : ru
              ? "Выберите до 100 элементов. Задачи и подзадачи добавляются отдельно."
              : "Select up to 100 items. Add tasks and subtasks separately."}
        </DialogDescription>
        {card ? (
          <div className="rounded-xl bg-fill p-3">
            <Details card={card} picker />
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder={ru ? "Поиск по названию или категории" : "Search by title or category"}
                aria-label={ru ? "Поиск" : "Search"}
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {[undefined, ...kinds].map(k => (
                <Button
                  key={k ?? "all"}
                  variant={type === k ? "secondary" : "ghost"}
                  size="sm"
                  className="px-2 text-xs"
                  aria-pressed={type === k}
                  onClick={() => setType(k)}
                >
                  {k ? types[k] : ru ? "Все" : "All"}
                </Button>
              ))}
            </div>
            <div className="max-h-[min(30dvh,18rem)] min-h-20 divide-y overflow-y-auto overscroll-contain rounded-xl border border-card-border">
              {results.map(c => {
                const id = key(c),
                  added = entries.has(id),
                  checked = picked.includes(id)
                return (
                  <label
                    key={id}
                    className="flex cursor-pointer items-center gap-3 p-3 hover:bg-fill has-disabled:opacity-60"
                  >
                    <Checkbox
                      checked={added || checked}
                      disabled={added || (!checked && picked.length >= 100)}
                      onCheckedChange={v => setPicked(old => (v ? [...old, id] : old.filter(x => x !== id)))}
                    />
                    <Details card={c} picker />
                    {added && (
                      <Check
                        className="size-4 shrink-0"
                        aria-label={ru ? "Уже добавлено" : "Already added"}
                      />
                    )}
                  </label>
                )
              })}
              {!results.length && (
                <p className="p-3 text-sm text-muted-foreground">
                  {options.length
                    ? ru
                      ? "Ничего не найдено"
                      : "No matches"
                    : ru
                      ? "Сначала создайте задачу или цель."
                      : "Create a task or goal first."}
                </p>
              )}
            </div>
          </>
        )}
        <div className="grid grid-cols-2 gap-2">
          {names.map((name, q) => (
            <Button
              key={q}
              variant="outline"
              aria-pressed={to === q}
              data-matrix-zone={q}
              className={styles.choice}
              disabled={!!entry && (unavailable || changed || entry.zone === q)}
              onClick={() => (entry ? save(changes, q) : setTo(q))}
            >
              <span className={styles.dot} />
              <span className="min-w-0 flex-1 text-left [overflow-wrap:anywhere]">
                {name}
                {q < 4 && (
                  <span className="block text-xs font-normal text-muted-foreground">
                    {importance[Math.floor(q / 2)]} · {urgency[q % 2]}
                  </span>
                )}
              </span>
              {to === q && <Check />}
            </Button>
          ))}
        </div>
        {offline && error && !changed ? (
          <OfflineNotice>{error}</OfflineNotice>
        ) : (
          (error || changed) && (
            <p role="alert" className="text-sm text-destructive">
              {changed
                ? ru
                  ? "Список изменился. Откройте окно заново."
                  : "The list changed. Reopen this dialog."
                : error}
            </p>
          )
        )}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
          <Button variant="outline" disabled={busy} onClick={close}>
            {ru ? "Отмена" : "Cancel"}
          </Button>
          {!entry && (
            <Button disabled={unavailable || changed || !chosen.length} onClick={() => save(changes, to)}>
              {(ru ? "Добавить" : "Add") + " · " + chosen.length}
            </Button>
          )}
        </div>
        {entry && card && (
          <div className="flex flex-wrap justify-between gap-1">
            {!card.completed && (
              <Button
                variant="ghost"
                disabled={unavailable || changed}
                onClick={() => {
                  close()
                  openPomodoro(card.target)
                }}
              >
                <Timer />
                Pomodoro
              </Button>
            )}
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={unavailable || changed}
              onClick={() => save(changes, null)}
            >
              <MinusCircle />
              {ru ? "Убрать из матрицы" : "Remove from matrix"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
