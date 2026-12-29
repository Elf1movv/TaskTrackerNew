import { linkedHref } from "@/shared/lib/planner"
import { useEffect, useMemo, useRef, useState } from "react"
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
import { TaskToggleCheckbox } from "@/features/toggle-task"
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
  const source = location.state
  const cards = useMemo(() => catalog(tasks.tasks, goals.goals), [tasks.tasks, goals.goals])
  const entries = useMemo(() => new Map(snapshot?.entries.map(e => [key(e), e])), [snapshot])
  const [manual, open] = useState<PlacementRequest>()
  const [completed, toggle] = useState(source?.matrixCompleted === true)
  const ready = !!snapshot && tasks.isLoaded && goals.isLoaded
  const failed = tasks.loadFailed || goals.loadFailed
  const disabled = !ready || failed || offline || busy
  const groups = groupCards(cards, entries, completed)
  const branches = useMemo(() => {
    const result = new Map<string, { goal: Card; children: Card[] }>()
    for (const card of cards) {
      if (card.kind === "goal") result.set(card.id, { goal: card, children: [] })
      else if (!card.task && (completed || !card.completed))
        result.get(card.target.itemId)?.children.push(card)
    }
    return result
  }, [cards, completed])

  const [undo, setUndo] = useState<{ entry: Entry; from: number; title: string }>()
  const inboxRef = useRef<HTMLElement>(null)
  const heroRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (ready && source?.matrixZone === 4) inboxRef.current?.scrollIntoView?.({ block: "start" })
  }, [ready, source])
  const linked =
    ready && !failed && source?.id ? cards.find(c => c.kind === source.kind && c.id === source.id) : undefined
  const original = linked && entries.get(key(linked))
  const request =
    manual ?? (linked ? { card: linked, entry: original, zone: original?.zone ?? 4 } : undefined)
  function close() {
    open(undefined)
    if (source?.id) void navigate("/matrix", { replace: true, state: null })
  }

  async function save(items: Change[], zone: number | null, restoring = false) {
    if (disabled) return
    const item = items.length === 1 ? items[0] : undefined
    const before = item && entries.get(key(item))
    const body = { items, zone }
    const moved = before && zone !== null && !restoring
    const ok = moved
      ? await write("PUT", "", body, next => {
          const entry = next.entries.find(e => key(e) === key(before))
          const card = cards.find(c => key(c) === key(before))
          if (entry && card) setUndo({ entry, from: before.zone, title: card.title })
        })
      : await write("PUT", "", body)
    if (ok) {
      if (!moved) setUndo(undefined)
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
  const [picked, pick] = useState<string | undefined>(source?.matrixPicked)
  const [folded, fold] = useState(source?.matrixFolded === true)
  const [expanded, expand] = useState<string[]>(source?.matrixExpanded ?? [])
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
    void navigate("/matrix", {
      replace: true,
      state: {
        matrixZone: focus,
        matrixPicked: picked,
        matrixFolded: folded,
        matrixCompleted: completed,
        matrixExpanded: expanded,
      },
    })
    const id = encodeURIComponent(card.target.itemId)
    const { itemId, subgoalId, stepId } = card.target
    const row = subgoalId ?? stepId
    if (row) return void navigate(linkedHref(itemId, row, subgoalId ? stepId : undefined))
    void navigate(card.kind === "task" ? "/tasks?linked=" + id : "/goals?goal=" + id)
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
  function completion(card: Card) {
    if (!card.task) return null
    const action = card.completed ? (ru ? "Вернуть в работу" : "Reopen") : ru ? "Завершить" : "Complete"
    return (
      <TaskToggleCheckbox
        taskId={card.id}
        completed={card.completed}
        disabled={disabled}
        label={action + " · " + card.title}
        className="grid size-10 place-items-center"
      />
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
            {card.task ? (ru ? "К задаче" : "Open task") : ru ? "К цели" : "Open goal"}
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
  function row(card: Card, q: number, disclosure?: { open: boolean; toggle: () => void }) {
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
        {completion(card)}
        <Button
          variant="ghost"
          disabled={disabled}
          data-body=""
          className={styles.body}
          aria-expanded={disclosure?.open}
          aria-pressed={inFocus && !disclosure ? card === featured : undefined}
          onClick={() => {
            if (disclosure) {
              disclosure.toggle()
              if (inFocus) pick(key(card))
              return
            }
            if (!inFocus) return visit(card)
            pick(key(card))
            requestAnimationFrame(() => heroRef.current?.scrollIntoView?.({ block: "nearest" }))
          }}
        >
          <Details card={card} expanded={disclosure?.open} />
        </Button>
        {actions(card, q)}
      </div>
    )
  }
  function rows(q: number) {
    const seen = new Set<string>()
    return groups[q].map(card => {
      if (card.task) return row(card, q)
      const id = card.target.itemId
      if (seen.has(id)) return null
      const branch = branches.get(id)
      if (!branch) return row(card, q)
      seen.add(id)
      const { goal } = branch
      const placed = card === goal
      const children = placed ? branch.children : branch.children.filter(c => entries.get(key(c))?.zone === q)
      if (!children.length) return row(card, q)
      const group = q + ":" + id
      const open = expanded.includes(group)
      const toggle = () => expand(old => (open ? old.filter(k => k !== group) : [...old, group]))
      return (
        <div key={group} className="grid min-w-0 content-start gap-1" data-matrix-group="">
          {placed ? (
            row(goal, q, { open, toggle })
          ) : (
            <Button
              className="h-auto justify-start whitespace-normal text-left"
              variant="outline"
              aria-expanded={open}
              onClick={toggle}
            >
              {open ? <ChevronUp /> : <ChevronDown />}
              <span className="min-w-0 [overflow-wrap:anywhere]">{goal.title}</span>
            </Button>
          )}
          {open && (
            <div className="ml-2 grid min-w-0 gap-1 border-l border-card-border pl-2">
              {children.map((child, index) => {
                const zone = entries.get(key(child))?.zone
                const nested = child.target.subgoalId && child.target.stepId
                const showParent = nested && children[index - 1]?.target.subgoalId !== child.target.subgoalId
                return (
                  <div key={key(child)} className={nested ? "ml-3 min-w-0" : "min-w-0"}>
                    {showParent && (
                      <p className="mb-1 text-xs font-medium text-muted-foreground [overflow-wrap:anywhere]">
                        {child.subgoalTitle}
                      </p>
                    )}
                    {zone === q ? (
                      row(child, q)
                    ) : (
                      <Button
                        variant="ghost"
                        className="h-auto w-full justify-between whitespace-normal text-left"
                        onClick={() => visit(child)}
                      >
                        <span className="min-w-0 [overflow-wrap:anywhere]">{child.title}</span>
                        <span className="text-xs text-muted-foreground">
                          {zone === undefined ? (ru ? "Вне матрицы" : "Off board") : names[zone]}
                        </span>
                      </Button>
                    )}
                  </div>
                )
              })}
              <Button variant="ghost" className="justify-self-start text-primary" onClick={() => visit(goal)}>
                <ArrowUpRight />
                {ru ? "К цели" : "Open goal"}
              </Button>
            </div>
          )}
        </div>
      )
    })
  }
  function panel(q: number) {
    const inbox = q === 4,
      overview = !inbox && focus === undefined
    return (
      <section
        key={q}
        ref={inbox ? inboxRef : undefined}
        className={styles.zone}
        data-matrix-zone={q}
        {...light}
        data-matrix-drop={q}
        data-over={drag.over === q}
        data-interactive={overview}
        onClick={e => {
          if (
            overview &&
            !(e.target as Element).closest("button,[data-handle],[data-matrix-row],[data-matrix-group]")
          )
            enter(q)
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
          <div
            className={
              "grid min-w-0 grid-cols-1 gap-2 [container-type:inline-size] " + (inbox ? "md:grid-cols-2" : "")
            }
          >
            {rows(q)}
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
              ref={heroRef}
              className={styles.hero}
              data-matrix-zone={focus}
              {...light}
              data-matrix-drop={focus}
              data-over={drag.over === focus}
            >
              <div className={styles.heading}>{heading(focus)}</div>
              <Details card={featured} large />
              <div className="flex flex-wrap items-center gap-2">
                {completion(featured)}
                {actions(featured, focus, true)}
              </div>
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
          {focus === undefined && panel(4)}
          {board()}
          {focus !== undefined && panel(4)}
        </>
      )}
      {drag.overlay}
      {undo && entries.get(key(undo.entry))?.version === undo.entry.version && (
        <div
          role="status"
          className="sticky bottom-4 z-10 mx-auto flex max-w-lg items-center gap-2 rounded-xl border border-card-border bg-card p-2 text-sm shadow-raised"
        >
          <span className="min-w-0 flex-1 truncate">
            {undo.title} → {names[undo.entry.zone]}
          </span>
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => {
              const { kind, id, version } = undo.entry
              void save([{ kind, id, version }], undo.from, true)
            }}
          >
            {ru ? "Отменить" : "Undo"}
          </Button>
          <Button variant="ghost" onClick={() => setUndo(undefined)}>
            {ru ? "Закрыть" : "Close"}
          </Button>
        </div>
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
