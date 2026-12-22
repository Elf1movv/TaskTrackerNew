import { useMemo, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import { ChevronRight, GripVertical, Plus } from "lucide-react"
import { useTasks } from "@/entities/task"
import { useGoals } from "@/entities/goal"
import { useLanguage } from "@/shared/lib/i18n"
import { useTracker } from "@/shared/lib/useTracker"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { useIsOffline } from "@/shared/lib/pwa"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { Button } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { key, type Entry } from "@/entities/matrix"
import { catalog, labels, type Card } from "../lib/catalog"
import { Placement, type PlacementRequest, type Change } from "./Placement"
import { Details } from "./Details"
import styles from "./matrix.module.css"

export function MatrixPage() {
  const { language } = useLanguage()
  const mobile = useIsMobile()
  const ru = language === "ru"
  const { names, importance, urgency } = labels(ru)
  const tasks = useTasks(),
    goals = useGoals()
  const { snapshot, busy, error, refresh, write } = useTracker<{ entries: Entry[] }>("matrix")
  const offline = useIsOffline()
  const location = useLocation(),
    navigate = useNavigate()
  const cards = useMemo(() => catalog(tasks.tasks, goals.goals), [tasks.tasks, goals.goals])
  const entries = useMemo(() => new Map(snapshot?.entries.map(e => [key(e), e])), [snapshot])
  const [manual, open] = useState<PlacementRequest>()
  const [selected, select] = useState(0)
  const [completed, toggle] = useState(false)
  const [over, setOver] = useState<number>()
  const dragged = useRef<Entry>()
  const ready = !!snapshot && tasks.isLoaded && goals.isLoaded
  const failed = tasks.loadFailed || goals.loadFailed
  const disabled = !ready || failed || offline || busy
  const groups: Card[][] = names.map(() => [])
  for (const card of cards) {
    const entry = entries.get(key(card))
    if (entry && (!card.completed || completed)) groups[entry.zone].push(card)
  }

  const source = location.state
  const linked =
    ready && !failed && source?.id ? cards.find(c => c.kind === source.kind && c.id === source.id) : undefined
  const original = linked && entries.get(key(linked))
  const request =
    manual ?? (linked ? { card: linked, entry: original, zone: original?.zone ?? 4 } : undefined)
  function close() {
    open(undefined)
    if (source?.id) void navigate("/matrix", { replace: true, state: null })
  }

  async function save(items: Change[], zone: number | null) {
    if (disabled) return
    if (await write("PUT", "", { items, zone })) {
      close()
      if (zone !== null) select(zone)
    }
  }

  function zone(q: number, mini = false) {
    const list = groups[q]
    const head = (
      <>
        <span className={styles.dot} />
        <span className="min-w-0 text-left font-semibold [overflow-wrap:anywhere]">{names[q]}</span>
        <span className="rounded-full bg-card px-2 py-0.5 text-xs tabular-nums">{list.length}</span>
      </>
    )
    if (mini)
      return (
        <Button
          key={q}
          aria-pressed={selected === q}
          variant="ghost"
          data-zone={q}
          className={styles.mini}
          onClick={() => select(q)}
        >
          {head}
        </Button>
      )
    return (
      <section
        key={q}
        data-zone={q}
        data-over={over === q}
        className={styles.zone}
        onDragOver={e => {
          if (dragged.current && !disabled) {
            e.preventDefault()
            setOver(q)
          }
        }}
        onDragLeave={e => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))
            setOver(undefined)
        }}
        onDrop={e => {
          e.preventDefault()
          const row = dragged.current
          dragged.current = undefined
          setOver(undefined)
          if (row && row.zone !== q) void save([{ id: row.id, kind: row.kind, version: row.version }], q)
        }}
      >
        <div className="flex items-center gap-2 pb-2">
          {head}
          <Button
            size="icon"
            variant="ghost"
            className="ml-auto"
            aria-label={(ru ? "Добавить · " : "Add · ") + names[q]}
            disabled={disabled}
            onClick={() => open({ zone: q })}
          >
            <Plus />
          </Button>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-2">
          {list.map(card => (
            <Button
              key={key(card)}
              className={styles.card}
              variant="outline"
              disabled={disabled}
              draggable={!disabled && !mobile}
              onDragStart={e => {
                dragged.current = entries.get(key(card))
                e.dataTransfer.effectAllowed = "move"
                e.dataTransfer.setData("application/x-mytracker-matrix", "move")
              }}
              onDragEnd={() => {
                dragged.current = undefined
                setOver(undefined)
              }}
              onClick={() => open({ card, entry: entries.get(key(card)), zone: q })}
            >
              <GripVertical className="hidden text-muted-foreground md:block" />
              <Details card={card} />
              <ChevronRight className="text-muted-foreground" />
            </Button>
          ))}
          {!list.length && (
            <Button
              variant="outline"
              className="h-auto min-h-16 rounded-xl border-dashed bg-card/60 whitespace-normal text-muted-foreground"
              disabled={disabled}
              onClick={() => open({ zone: q })}
            >
              <Plus />
              {ru ? "Добавить сюда" : "Add here"}
            </Button>
          )}
        </div>
      </section>
    )
  }
  function board(mini: boolean) {
    return (
      <>
        <div className={styles.grid}>
          <span />
          <span>{urgency[0]}</span>
          <span>{urgency[1]}</span>
          <span className={styles.axis}>{importance[0]}</span>
          {zone(0, mini)}
          {zone(1, mini)}
          <span className={styles.axis}>{importance[1]}</span>
          {zone(2, mini)}
          {zone(3, mini)}
        </div>
        <div className="mt-3 md:ml-9">{zone(4, mini)}</div>
      </>
    )
  }
  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 pt-3 pb-10 md:px-10 md:pt-0">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1>{ru ? "Матрица" : "Matrix"}</h1>
        <Button className="h-10 rounded-xl" disabled={disabled} onClick={() => open({ zone: 4 })}>
          <Plus />
          {ru ? "Добавить" : "Add"}
        </Button>
      </header>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={completed} onCheckedChange={v => toggle(v === true)} />
        {ru ? "Показывать выполненные" : "Show completed"}
      </label>
      {offline && error ? <OfflineNotice>{error}</OfflineNotice> : error || failed ? (
        <div role="alert">
          {error ?? (ru ? "Не удалось загрузить задачи или цели" : "Could not load tasks or goals")}{" "}
          <Button
            variant="outline"
            disabled={busy || offline}
            onClick={() => {
              void refresh()
              void tasks.refreshTasks()
              void goals.refresh()
            }}
          >
            {ru ? "Обновить" : "Refresh"}
          </Button>
        </div>
      ) : !ready ? (
        <p>{ru ? "Загрузка…" : "Loading…"}</p>
      ) : null}
      {ready && (
        <>
          <p className="text-sm text-muted-foreground">
            {!entries.size
              ? ru
                ? "Добавьте задачи, цели, подцели или этапы. Вы сами выбираете, что будет в матрице."
                : "Choose which tasks, goals, subgoals or steps to add."
              : ru
                ? "Нажмите на карточку, чтобы изменить расположение или открыть Pomodoro."
                : "Select a card to move it or open Pomodoro."}
          </p>
          {mobile ? (
            <div className="space-y-3">
              {board(true)}
              {zone(selected)}
            </div>
          ) : (
            board(false)
          )}
        </>
      )}
      {request && (
        <Placement
          request={request}
          cards={cards}
          entries={entries}
          busy={busy}
          unavailable={disabled}
          error={error}
          close={close}
          save={save}
        />
      )}
    </div>
  )
}
