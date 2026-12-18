import { useEffect, useState, useRef } from "react"
import { Pause, Play, Volume2, VolumeX, Settings2, Plus, RotateCw } from "lucide-react"
import { useGoals } from "@/entities/goal"
import { useHabits } from "@/entities/habit"
import { useNotes } from "@/entities/note"
import { useTasks } from "@/entities/task"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/shared/ui/dialog"
import { Statistics } from "./Statistics"
import { useChime } from "./useChime"
import { usePomodoro } from "./usePomodoro"
import { scenarioName, left, sections, type Action, type Scenario } from "./timer"
import { ScenarioForm } from "./ScenarioForm"
import { TomatoClock } from "./TomatoClock"
import { breakMessage } from "./messages"

export function Pomodoro({ userId, path }: { userId: string; path: string }) {
  const { t, language } = useLanguage()
  const { notes } = useNotes()
  const { tasks } = useTasks()
  const { goals } = useGoals()
  const { habits } = useHabits()
  const section = sections.find(name => path.split("/")[1] === name)
  const items = { today: notes, tasks, goals, habits }
  const { snapshot, busy, error, send, offset, refresh, reload } = usePomodoro(userId)
  const { blocked, cue, unlock, finish } = useChime()
  const state = snapshot?.state
  const timer = state?.timer
  const sound = state?.sound ?? true
  const [open, setOpen] = useState(false)
  const [stats, setStats] = useState(false)
  const [editor, setEditor] = useState<{ source: Scenario; editing: boolean } | null>(null)
  const [choice, setChoice] = useState("")
  const [itemId, setItemId] = useState("")
  const [now, setNow] = useState(Date.now)
  const notified = useRef("")
  const scenarios = snapshot ? [...snapshot.presets, ...snapshot.state.custom] : []
  const scenario =
    timer?.scenario ?? scenarios.find(s => s.id === (choice || state?.selected)) ?? scenarios[0]
  const end = timer?.end
  const timerId = timer?.id
  const running = !!end

  // After a reload, the next user gesture can unlock audio even on a different screen.
  useEffect(() => {
    if (!running || !sound) return
    const enable = () => {
      void unlock()
    }
    window.addEventListener("pointerdown", enable, { once: true })
    window.addEventListener("keydown", enable, { once: true })
    return () => {
      window.removeEventListener("pointerdown", enable)
      window.removeEventListener("keydown", enable)
    }
  }, [running, sound, unlock, timerId])

  useEffect(() => {
    if (!end || !timerId) return
    function tick() {
      const time = Date.now() + offset
      setNow(time)
      if (time < end!) return
      window.clearInterval(id)
      if (notified.current !== timerId) {
        notified.current = timerId!
        if (sound && time - end! < 5000) finish(timerId!)
      }
      void refresh()
    }
    const id = window.setInterval(tick, 1000)
    const deadline = window.setTimeout(tick, Math.max(0, end - Date.now() - offset))
    document.addEventListener("visibilitychange", tick)
    tick()
    return () => {
      window.clearInterval(id)
      window.clearTimeout(deadline)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [end, timerId, offset, sound, finish, refresh])

  if (!section) return null
  const remaining = timer ? left(timer, now) : (scenario?.work ?? 25) * 60000
  const seconds = Math.ceil(remaining / 1000)
  const clock = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":")
  const done = timer?.waiting && !timer.rest && timer.cycle === timer.scenario.cycles
  const paused = timer && timer.end === null && !timer.waiting
  const status = done
    ? t("pomo.complete")
    : timer?.waiting
      ? t("pomo.finished")
      : paused
        ? t("pomo.paused")
        : t(timer?.rest ? "pomo.rest" : "pomo.focus")
  const pending = busy || !state || !!(end && !remaining)
  const selectClass = "h-11 w-full min-w-0 rounded-lg border bg-input-background px-2 text-base font-normal"
  async function command(action: Action) {
    if (sound) void unlock()
    const ok = await send(action)
    if (!ok) return
    if (sound) {
      if (action.type === "start" || action.type === "next") void cue("start")
      if (action.type === "pause") void cue("pause")
      if (action.type === "stop" && remaining > 0) void cue("stop")
    }
    if (["start", "next", "stop"].includes(action.type)) setOpen(false)
  }
  return (
    <Dialog
      open={open}
      onOpenChange={value => {
        if (value) {
          if (sound && timer) void unlock()
          setItemId(section === "habits" ? (habits.find(h => path === "/habits/" + h.id)?.id ?? "") : "")
          setStats(false)
          setEditor(null)
          setChoice("")
          void refresh()
        }
        setOpen(value)
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          data-pomodoro-active={timer ? "" : undefined}
          aria-label={timer ? t("pomo.title") + " · " + status + " " + clock : t("pomo.title")}
          title={t("pomo.title")}
          className={
            "inline-flex h-11 shrink-0 items-center justify-center gap-1 rounded-full border shadow-card " +
            (timer
              ? "border-primary bg-primary-soft px-2.5 text-sm font-bold tabular-nums text-primary"
              : "w-11 border-border bg-card hover:bg-fill")
          }
        >
          <TomatoClock size={timer ? 21 : 26} />
          {paused && <Pause size={12} />}
          {timer && clock}
        </button>
      </DialogTrigger>
      {open && (
        <DialogContent className="max-w-[min(374px,calc(100%-1.5rem))] max-h-[90dvh] overflow-y-auto gap-3 rounded-xl p-4 sm:max-w-[374px]">
          <div className="flex items-center justify-between border-b pb-2 pr-8">
            <DialogTitle className="flex items-center gap-2 text-[17px] font-bold">
              <TomatoClock />
              {t("pomo.title")}
            </DialogTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("pomo.sound")}
              title={t("pomo.sound")}
              aria-pressed={sound}
              disabled={busy || !state}
              onClick={() => {
                if (!sound) void cue("start")
                void send({ type: "sound", enabled: !sound })
              }}
            >
              {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </Button>
          </div>
          <DialogDescription className="sr-only">{t("pomo.description")}</DialogDescription>
          {error && (
            <div role="alert" className="flex items-center justify-between gap-2 text-sm text-destructive">
              {t(`pomo.error.${error}`)}
              <Button
                size="icon"
                variant="ghost"
                aria-label={t("pomo.retry")}
                onClick={reload}
                disabled={busy}
              >
                <RotateCw size={17} />
              </Button>
            </div>
          )}
          {!state && !error && <p role="status">{t("pomo.loading")}</p>}
          {state &&
            scenario &&
            (editor ? (
              <ScenarioForm
                {...editor}
                busy={busy}
                send={send}
                close={() => {
                  setEditor(null)
                  setChoice("")
                }}
              />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-fill p-1">
                  {[false, true].map(value => (
                    <button
                      type="button"
                      key={String(value)}
                      aria-pressed={stats === value}
                      onClick={() => setStats(value)}
                      className="min-h-9 rounded-md text-sm font-bold text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-card"
                    >
                      {t(value ? "pomo.stats" : "pomo.timer")}
                    </button>
                  ))}
                </div>
                {stats ? (
                  <Statistics userId={userId} items={items} version={snapshot.version} />
                ) : (
                  <>
                    {!timer ? (
                      <div className="flex min-w-0 items-center gap-1">
                        <select
                          aria-label={t("pomo.profile")}
                          className={selectClass}
                          value={scenario.id}
                          onChange={e => setChoice(e.target.value)}
                        >
                          {scenarios.map(s => (
                            <option key={s.id} value={s.id}>
                              {scenarioName(s, language)}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="icon"
                          variant="ghost"
                          title={t("pomo.configure")}
                          aria-label={t("pomo.configure")}
                          onClick={() =>
                            setEditor({
                              source: scenario,
                              editing: state.custom.some(s => s.id === scenario.id),
                            })
                          }
                        >
                          <Settings2 size={19} />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          title={t("pomo.create")}
                          aria-label={t("pomo.create")}
                          onClick={() => setEditor({ source: scenario, editing: false })}
                        >
                          <Plus size={19} />
                        </Button>
                      </div>
                    ) : (
                      <p className="truncate text-center text-sm font-bold">
                        {scenarioName(scenario, language)}
                      </p>
                    )}
                    <div className="relative mx-auto grid size-[158px] place-content-center text-center">
                      <svg
                        className="absolute inset-0 -rotate-90"
                        viewBox="0 0 172 172"
                        fill="none"
                        strokeWidth="7"
                        aria-hidden="true"
                      >
                        <circle cx="86" cy="86" r="79" stroke="var(--fill)" />
                        <circle
                          cx="86"
                          cy="86"
                          r="79"
                          className="stroke-primary"
                          pathLength="100"
                          strokeDasharray="100"
                          strokeDashoffset={timer ? 100 * (1 - remaining / timer.planned) : 0}
                        />
                      </svg>
                      <strong className="text-4xl font-bold tracking-tight tabular-nums">{clock}</strong>
                      <span role="status" className="mx-auto max-w-32 text-xs text-muted-foreground">
                        {status}
                      </span>
                    </div>
                    <div className="space-y-1.5 text-center">
                      <div aria-hidden="true" className="flex justify-center gap-1.5">
                        {Array.from({ length: scenario.cycles }, (_, i) => (
                          <span
                            key={i}
                            className={
                              "size-2 rounded-full border border-primary " +
                              (i < (timer?.cycle ?? 1) ? "bg-primary" : "")
                            }
                          />
                        ))}
                      </div>
                      <p className="text-sm font-bold">
                        {t("pomo.cycle", { cycle: timer?.cycle ?? 1, count: scenario.cycles })}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t("pomo.schedule", { work: scenario.work, rest: scenario.break })}
                      </p>
                    </div>
                    {timer?.rest && scenario.quotes && !timer.waiting && (
                      <p className="rounded-lg bg-fill p-3 text-center text-sm">
                        {breakMessage(timer.id, language)}
                      </p>
                    )}
                    {timer ? (
                      <p className="text-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
                        {items[timer.section].find(item => item.id === timer.itemId)?.title ?? t("pomo.none")}
                      </p>
                    ) : (
                      <label className="grid min-w-0 gap-1.5 text-sm font-bold">
                        {t(`pomo.${section}`)}
                        <select
                          value={itemId}
                          onChange={e => setItemId(e.target.value)}
                          className={selectClass}
                        >
                          <option value="">{t("pomo.none")}</option>
                          {(section === "today"
                            ? notes.filter(note => !note.archivedAt)
                            : items[section]
                          ).map(item => (
                            <option key={item.id} value={item.id}>
                              {item.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {timer && (
                        <Button
                          variant="outline"
                          className="min-h-11 flex-1"
                          disabled={pending}
                          onClick={() => void command({ type: "stop" })}
                        >
                          {t(done ? "pomo.close" : "pomo.stop")}
                        </Button>
                      )}
                      {!done && (
                        <Button
                          className="min-h-11 flex-1"
                          disabled={pending}
                          onClick={() =>
                            void command(
                              !timer
                                ? { type: "start", section, itemId, scenario: scenario.id }
                                : { type: timer.waiting ? "next" : paused ? "resume" : "pause" },
                            )
                          }
                        >
                          {timer && !timer.waiting && !paused ? <Pause size={16} /> : <Play size={16} />}
                          {!timer
                            ? t("pomo.start")
                            : timer.waiting
                              ? t(timer.rest ? "pomo.next" : "pomo.break")
                              : t(paused ? "pomo.resume" : "pomo.pause")}
                        </Button>
                      )}
                    </div>
                    {timer?.rest && !timer.waiting && (
                      <Button
                        variant="ghost"
                        disabled={pending}
                        onClick={() => void command({ type: "next" })}
                      >
                        {t("pomo.skip")}
                      </Button>
                    )}
                    {sound && (
                      <button
                        type="button"
                        className="mx-auto flex min-h-8 items-center gap-2 text-xs text-muted-foreground"
                        onClick={() => void cue("finish")}
                      >
                        <Volume2 size={15} />
                        {t("pomo.test")}
                      </button>
                    )}
                    {sound && blocked && (
                      <p role="alert" className="text-xs text-destructive">
                        {t("pomo.blocked")}
                      </p>
                    )}
                  </>
                )}
              </>
            ))}
        </DialogContent>
      )}
    </Dialog>
  )
}
