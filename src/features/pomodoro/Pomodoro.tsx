import { useEffect, useState, useRef } from "react"
import { Pause, Play, Volume2, VolumeX, Settings2, Plus, RotateCw } from "lucide-react"
import { openRequest } from "./model/openPomodoro"
import { InfoPopover } from "@/shared/ui/offline-info"
import { Horizon, RollingTime, ScenePicker } from "./Horizon"
import { useScene } from "./useScene"
import styles from "./Horizon.module.css"
import { LinkPicker } from "./LinkPicker"
import { useTargets } from "./useTargets"
import { useLanguage } from "@/shared/lib/i18n"
import { Select, SelectTrigger, SelectValue, SelectItem, SelectContent } from "@/shared/ui/select"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/shared/ui/dialog"
import { Statistics } from "./Statistics"
import { useChime, type IntervalCue } from "./useChime"
import { usePomodoro } from "./usePomodoro"
import { scenarioName, left, sections, type Target, type Action, type Interval, type Scenario } from "./timer"
import { ScenarioForm } from "./ScenarioForm"
import { TomatoClock } from "./TomatoClock"
import { breakMessage } from "./messages"

function endingCue(timer: Interval): IntervalCue {
  if (timer.rest) return "focus"
  return timer.cycle === timer.scenario.cycles ? "finish" : "rest"
}

function TimerSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { id: string; title: string }[]
}) {
  return (
    <Select value={"item:" + value} onValueChange={key => onChange(key.slice(5))}>
      <SelectTrigger
        aria-label={label}
        className="min-w-0 flex-1 rounded-xl border-card-border bg-fill text-left font-medium data-[size=default]:h-11 [&>span]:truncate"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="w-[var(--radix-select-trigger-width)] rounded-xl border-card-border bg-card shadow-raised">
        {options.map(o => (
          <SelectItem
            key={o.id}
            value={"item:" + o.id}
            className="min-h-10 rounded-lg [overflow-wrap:anywhere]"
          >
            {o.title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function Pomodoro({ userId, path }: { userId: string; path: string }) {
  const { t, language } = useLanguage()
  const section = path === "/matrix" ? "tasks" : sections.find(name => path.split("/")[1] === name)

  const { snapshot, busy, error, send, offset, refresh, reload } = usePomodoro(userId)
  const { blocked, cue, unlock, finish } = useChime()
  const state = snapshot?.state
  const timer = state?.timer
  const sound = state?.sound ?? true
  const background = useScene()
  const [open, setOpen] = useState(false)
  const [stats, setStats] = useState(false)
  const [editor, setEditor] = useState<{ source: Scenario; editing: boolean } | null>(null)
  const [choice, setChoice] = useState("")
  const { catalog, habits } = useTargets(open, stats || timer?.section === "tasks", userId)
  const [linked, setLinked] = useState(false)
  const [target, setTarget] = useState<Target>()
  const picked = target ? catalog.find(target) : undefined
  const selected = picked?.available ? picked : undefined
  const [now, setNow] = useState(Date.now)
  const notified = useRef("")
  const scenarios = snapshot ? [...snapshot.presets, ...snapshot.state.custom] : []
  const scenario =
    timer?.scenario ?? scenarios.find(s => s.id === (choice || state?.selected)) ?? scenarios[0]
  const end = timer?.end
  const timerId = timer?.id
  const running = !!end
  const previous = useRef<typeof timer>(undefined)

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
    function notify(id: string, deadline: number, kind: IntervalCue, time: number) {
      if (notified.current === id || time < deadline) return false
      notified.current = id
      if (sound && time - deadline < 5000) finish(id, kind)
      return true
    }
    // A server refresh can replace the interval before the local timeout fires.
    const prior = previous.current
    previous.current = timer
    if (prior?.end && timer && (
      (timer.id === prior.id && timer.waiting) ||
      (timer.id !== prior.id && timer.rest !== prior.rest && timer.end === prior.end + timer.planned)
    )) {
      notify(prior.id, prior.end, endingCue(prior), Date.now() + offset)
    }
    if (!end || !timerId || !timer) return
    const intervalCue = endingCue(timer)
    function tick() {
      const time = Date.now() + offset
      setNow(time)
      if (time < end!) return
      window.clearInterval(id)
      if (notify(timerId!, end!, intervalCue, time)) void refresh()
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
  }, [timer, end, timerId, offset, sound, finish, refresh])

  function show(request?: Target) {
    if (sound && timer) void unlock()
    const habit = habits.find(h => path === "/habits/" + h.id)
    const next = request ?? (habit ? { section: "habits" as const, itemId: habit.id } : undefined)
    setTarget(timer ? undefined : next)
    setLinked(!timer && !!next)
    setStats(false)
    setEditor(null)
    setChoice("")
    void refresh()
    setOpen(true)
  }
  useEffect(() => {
    if (path !== "/matrix") return
    function handle(event: Event) {
      show((event as CustomEvent<Target>).detail)
    }
    window.addEventListener(openRequest, handle)
    return () => window.removeEventListener(openRequest, handle)
  })
  if (!section) return null
  const startTarget = linked ? selected?.target : { section, itemId: "" }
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
  const editable = state?.custom.some(s => s.id === scenario?.id) ?? false
  async function command(action: Action) {
    if (sound) void unlock()
    const ok = await send(action)
    if (!ok) return
    if (sound) {
      if (action.type === "start") void cue("start")
      if (action.type === "next") void cue(timer?.rest ? "focus" : "rest")
      if (action.type === "pause" || action.type === "resume") void cue(action.type)
      if (action.type === "stop" && remaining > 0) void cue("stop")
    }
    if (["start", "next", "stop"].includes(action.type)) setOpen(false)
  }
  return (
    <Dialog open={open} onOpenChange={value => (value ? show() : setOpen(false))}>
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
          <TomatoClock size={timer ? 21 : 24} />
          {paused && <Pause size={12} />}
          {timer && <RollingTime clock={clock} />}
        </button>
      </DialogTrigger>
      {open && (
        <DialogContent className="max-w-[min(374px,calc(100%-1.5rem))] flex h-[668px] flex-col overflow-hidden gap-3 [&>button:last-child]:grid [&>button:last-child]:size-9 [&>button:last-child]:place-items-center [&>button:last-child]:rounded-md p-4 sm:max-w-[374px]">
          <div className="flex items-center shrink-0 justify-between border-b pb-2 pr-10">
            <DialogTitle className="flex items-center gap-2 text-[17px] font-bold">
              <TomatoClock />
              {t("pomo.title")}
            </DialogTitle>
            {scenario && !editor && (
              <InfoPopover label={t("pomo.details")}>
                {stats ? (
                  t("pomo.historyNote")
                ) : (
                  <>
                    <p>{t("pomo.schedule", { work: scenario.work, rest: scenario.break })}</p>
                    {timer?.rest && scenario.quotes && !timer.waiting && (
                      <p className="mt-2">{breakMessage(timer.id, language)}</p>
                    )}
                  </>
                )}
              </InfoPopover>
            )}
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
              <div className="min-h-0 overflow-y-auto px-1 py-1">
                <ScenarioForm
                  {...editor}
                  busy={busy}
                  send={send}
                  close={() => {
                    setEditor(null)
                    setChoice("")
                  }}
                />
              </div>
            ) : (
              <>
                <div className="relative grid shrink-0 grid-cols-2 rounded-xl bg-fill p-1">
                  <span
                    aria-hidden="true"
                    className={
                      "absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-card shadow-card motion-safe:transition-transform motion-safe:duration-200 " +
                      (stats ? "translate-x-full" : "")
                    }
                  />
                  {[false, true].map(value => (
                    <button
                      type="button"
                      key={String(value)}
                      aria-pressed={stats === value}
                      onClick={() => setStats(value)}
                      className="relative min-h-9 rounded-lg text-sm font-bold text-muted-foreground transition-colors aria-pressed:text-foreground"
                    >
                      {t(value ? "pomo.stats" : "pomo.timer")}
                    </button>
                  ))}
                </div>
                <div
                  key={stats ? "stats" : "timer"}
                  className={
                    (stats ? "" : timer?.rest ? styles.rest + " " : styles.focus + " ") +
                    "flex min-h-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto px-1 py-1 [&>*]:shrink-0 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200 " +
                    (stats ? "motion-safe:slide-in-from-right-2" : "motion-safe:slide-in-from-left-2")
                  }
                >
                  {stats ? (
                    <Statistics userId={userId} catalog={catalog} version={snapshot.version} />
                  ) : (
                    <>
                      {!timer ? (
                        <div className="grid gap-1.5">
                          <span className="text-sm font-bold">{t("pomo.profile")}</span>
                          <div className="flex min-w-0 items-center gap-1.5">
                            <TimerSelect
                              label={t("pomo.profile")}
                              value={scenario.id}
                              onChange={setChoice}
                              options={scenarios.map(s => ({ id: s.id, title: scenarioName(s, language) }))}
                            />
                            <ScenePicker {...background} />
                            <Button
                              size="icon"
                              variant="outline"
                              className="size-11 shrink-0 rounded-xl border-card-border"
                              title={t("pomo.configure")}
                              aria-label={t("pomo.configure")}
                              disabled={!editable}
                              onClick={() => setEditor({ source: scenario, editing: true })}
                            >
                              <Settings2 size={19} />
                            </Button>
                            <Button
                              size="icon"
                              variant="outline"
                              className="size-11 shrink-0 rounded-xl border-card-border"
                              title={t("pomo.create")}
                              aria-label={t("pomo.create")}
                              onClick={() => setEditor({ source: scenario, editing: false })}
                            >
                              <Plus size={19} />
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex min-w-0 items-center gap-2">
                          <p className="flex-1 truncate text-center text-sm font-bold">
                            {scenarioName(scenario, language)}
                          </p>
                          <ScenePicker {...background} />
                        </div>
                      )}
                      <div className="relative grid place-items-center py-1">
                        <Horizon
                          key={background.scene}
                          scene={background.scene}
                          paused={!!timer && !running}
                          done={!!done}
                        />
                        <div
                          className={
                            "pointer-events-none relative mx-auto grid rounded-full bg-card place-content-center text-center " +
                            (linked && !timer ? "size-[136px]" : "size-[158px]")
                          }
                        >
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
                              className="stroke-primary motion-safe:transition-[stroke-dashoffset] motion-safe:duration-1000 motion-safe:ease-linear"
                              key={timer?.id}
                              pathLength="100"
                              strokeDasharray={timer && remaining < timer.planned ? "100 100" : undefined}
                              strokeDashoffset={timer ? 100 * (1 - remaining / timer.planned) : 0}
                            />
                          </svg>
                          <strong className="text-4xl font-bold tracking-tight tabular-nums text-primary">
                            <RollingTime clock={clock} />
                          </strong>
                          <span role="status" className="mx-auto max-w-32 text-xs text-muted-foreground">
                            {status}
                          </span>
                        </div>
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
                      </div>
                      {timer ? (
                        <p className="text-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
                          {timer.itemId
                            ? (catalog.find(timer)?.title ?? t("pomo.unavailable"))
                            : t("pomo.none")}
                        </p>
                      ) : (
                        <LinkPicker
                          catalog={catalog}
                          linked={linked}
                          selected={selected}
                          toggle={setLinked}
                          recent={state.recent}
                          onPick={setTarget}
                        />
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
                            disabled={pending || (!timer && !startTarget)}
                            onClick={() => {
                              if (timer)
                                void command({ type: timer.waiting ? "next" : paused ? "resume" : "pause" })
                              else if (startTarget)
                                void command({ type: "start", ...startTarget, scenario: scenario.id })
                            }}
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
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="self-center rounded-full border-border bg-transparent text-xs text-muted-foreground hover:bg-fill hover:text-foreground active:bg-primary-soft"
                          onClick={() => void cue("finish")}
                        >
                          <Volume2 className="size-3.5" aria-hidden />
                          {t("pomo.test")}
                        </Button>
                      )}
                      {sound && blocked && (
                        <p role="alert" className="text-xs text-destructive">
                          {t("pomo.blocked")}
                        </p>
                      )}
                    </>
                  )}
                </div>{" "}
              </>
            ))}
        </DialogContent>
      )}
    </Dialog>
  )
}
