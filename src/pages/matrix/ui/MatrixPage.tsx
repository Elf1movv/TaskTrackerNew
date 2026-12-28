import { linkedHref } from "@/shared/lib/planner"
import { useMemo, useState } from "react"
import { useLocation, useNavigate } from "react-router"
import {
  ArrowLeft,
  ArrowRightLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Eye,
  GripVertical,
  Inbox,
  Play,
  Plus,
  Send,
  Zap,
} from "lucide-react"
import { useTasks } from "@/entities/task"
import { useGoals } from "@/entities/goal"
import { useLanguage } from "@/shared/lib/i18n"
import { useTracker } from "@/shared/lib/useTracker"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { useIsOffline } from "@/shared/lib/pwa"
import { openPomodoro } from "@/features/pomodoro"
import { useMatrixDrag } from "./useMatrixDrag"
import { Button } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { key, type Entry } from "@/entities/matrix"
import { catalog, groupCards, light, labels, type Card } from "@/widgets/matrix-summary"
import { Placement, type PlacementRequest, type Change } from "./Placement"
import { Details } from "./Details"
import styles from "./matrix.module.css"

const quadrants = [0, 1, 2, 3]
export function MatrixPage() {
  const { language } = useLanguage()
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
  const [completed, toggle] = useState(false)
  const ready = !!snapshot && tasks.isLoaded && goals.isLoaded
  const failed = tasks.loadFailed || goals.loadFailed
  const disabled = !ready || failed || offline || busy
  const groups = groupCards(cards, entries, completed)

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
      if (zone === 4) fold(false)
      if (zone !== null && zone < 4 && focus !== undefined) {
        setFocus(zone)
        pick(items[0] && key(items[0]))
      }
    }
  }

  const [focus, setFocus] = useState<number | undefined>(() =>
    quadrants.includes(source?.matrixZone) ? source.matrixZone : undefined,
  )
  const [picked, pick] = useState<string>()
  const [folded, fold] = useState(false)
  const drag = useMatrixDrag(
    disabled,
    names,
    ({ kind, id, version }, zone) => void save([{ kind, id, version }], zone),
  )
  const featured =
    focus === undefined ? undefined : (groups[focus].find(card => key(card) === picked) ?? groups[focus][0])
  function enter(q: number) {
    setFocus(q)
    pick(undefined)
    document.getElementById("matrix-heading")?.scrollIntoView?.({ block: "start" })
  }
  function visit(card: Card) {
    const id = encodeURIComponent(card.target.itemId)
    const { itemId, subgoalId, stepId } = card.target
    const row = subgoalId ?? stepId
    if (row) return void navigate(linkedHref(itemId, row, subgoalId ? stepId : undefined))
    void navigate(card.kind === "task" ? "/tasks?task=" + id : "/goals?goal=" + id)
  }
  function heading(q: number) {
    const Icon = [Zap, CalendarDays, Send, Eye, Inbox][q]
    return (
      <>
        <Icon />
        <span>{names[q]}</span>
        <span className={styles.count}>{groups[q].length}</span>
      </>
    )
  }
  function actions(card: Card, q: number, large = false) {
    return (
      <>
        {!card.completed && (
          <Button
            size={large ? "default" : "icon"}
            variant={large ? "default" : "ghost"}
            disabled={disabled}
            aria-label={"Pomodoro · " + card.title}
            onClick={() => openPomodoro(card.target)}
          >
            <Play />
            {large && "Pomodoro"}
          </Button>
        )}
        {large && (
          <Button variant="outline" disabled={disabled} onClick={() => visit(card)}>
            {ru ? "Открыть" : "Open"}
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={(ru ? "Переместить · " : "Move · ") + card.title}
          onClick={() => open({ card, entry: entries.get(key(card)), zone: q })}
        >
          <ArrowRightLeft />
        </Button>
      </>
    )
  }
  function row(card: Card, q: number) {
    const entry = entries.get(key(card))!
    const inFocus = focus === q
    return (
      <div
        key={key(card)}
        className={styles.card}
        data-matrix-row=""
        data-selected={inFocus && card === featured}
        {...drag.bind(entry, card.title)}
      >
        <span data-handle="" className={styles.handle} aria-hidden="true">
          <GripVertical size={18} />
        </span>
        <Button
          variant="ghost"
          disabled={disabled}
          data-body=""
          className={styles.body}
          aria-pressed={inFocus ? card === featured : undefined}
          onClick={() => (inFocus ? pick(key(card)) : visit(card))}
        >
          <Details card={card} />
        </Button>
        {actions(card, q)}
      </div>
    )
  }
  function panel(q: number) {
    const inbox = q === 4,
      overview = !inbox && focus === undefined
    return (
      <section
        key={q}
        className={styles.zone}
        data-matrix-zone={q}
        {...light}
        data-matrix-drop={q}
        data-over={drag.over === q}
        data-interactive={overview}
        onClick={e => {
          if (overview && !(e.target as Element).closest("button,[data-handle],[data-matrix-row]")) enter(q)
        }}
      >
        <div className="flex items-center justify-between gap-1">
          {overview || inbox ? (
            <Button
              className={styles.heading}
              variant="ghost"
              aria-expanded={inbox ? !folded : undefined}
              onClick={() => (inbox ? fold(!folded) : enter(q))}
            >
              {heading(q)}
              {inbox ? folded ? <ChevronDown /> : <ChevronUp /> : <ArrowUpRight />}
            </Button>
          ) : (
            <h2 className={styles.heading}>{heading(q)}</h2>
          )}
          <Button
            size="icon"
            variant="ghost"
            aria-label={(ru ? "Добавить · " : "Add · ") + names[q]}
            disabled={disabled}
            onClick={() => open({ zone: q })}
          >
            <Plus />
          </Button>
        </div>
        {overview && (
          <div className="mb-2 text-xs text-muted-foreground">
            {importance[Math.floor(q / 2)]} · {urgency[q % 2]}
          </div>
        )}
        {(!inbox || !folded) && (
          <div className={"grid min-w-0 grid-cols-1 gap-2 " + (inbox ? "md:grid-cols-2" : "")}>
            {groups[q].map(c => row(c, q))}
            {!groups[q].length && (
              <Button
                variant="outline"
                className="col-span-full min-h-14 rounded-xl border-dashed bg-card/60"
                disabled={disabled}
                onClick={() => open({ zone: q })}
              >
                <Plus />
                {ru ? "Добавить сюда" : "Add here"}
              </Button>
            )}
          </div>
        )}
      </section>
    )
  }
  function board() {
    if (focus === undefined)
      return <div className="grid grid-cols-1 gap-3 md:grid-cols-2">{quadrants.map(panel)}</div>
    return (
      <>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {quadrants.map(q => (
            <Button
              variant="ghost"
              key={q}
              className={styles.mini}
              data-matrix-zone={q}
              {...light}
              data-matrix-drop={q}
              data-over={drag.over === q}
              aria-pressed={q === focus}
              onClick={() => enter(q)}
            >
              {heading(q)}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          {featured && (
            <section
              className={styles.hero}
              data-matrix-zone={focus}
              {...light}
              data-matrix-drop={focus}
              data-over={drag.over === focus}
            >
              <div className={styles.heading}>{heading(focus)}</div>
              <Details card={featured} large />
              <div className="flex flex-wrap gap-2">{actions(featured, focus, true)}</div>
            </section>
          )}
          {panel(focus)}
        </div>
      </>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 pt-3 pb-10 md:px-10 md:pt-0">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2" id="matrix-heading">
          {focus !== undefined && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={ru ? "К квадрантам" : "Back to quadrants"}
              onClick={() => setFocus(undefined)}
            >
              <ArrowLeft />
            </Button>
          )}
          <h1>{focus !== undefined ? (ru ? "В фокусе" : "In focus") : ru ? "Матрица" : "Matrix"}</h1>
        </div>
        <Button className="h-10 rounded-xl" disabled={disabled} onClick={() => open({ zone: 4 })}>
          <Plus />
          {ru ? "Добавить" : "Add"}
        </Button>
      </header>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={completed} onCheckedChange={v => toggle(v === true)} />
        {ru ? "Показывать выполненные" : "Show completed"}
      </label>
      {offline && error ? (
        <OfflineNotice>{error}</OfflineNotice>
      ) : error || failed ? (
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
          {!entries.size && (
            <p className="text-sm text-muted-foreground">
              {ru ? "Добавьте задачи, подзадачи или цели." : "Add tasks, subtasks or goals."}
            </p>
          )}
          {board()}
          {panel(4)}
        </>
      )}
      {drag.overlay}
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
