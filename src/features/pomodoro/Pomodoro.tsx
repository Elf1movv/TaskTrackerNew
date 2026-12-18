import { useEffect, useState } from "react"
import { Pause, Play, Timer, Volume2, VolumeX } from "lucide-react"
import { useGoals } from "@/entities/goal"
import { useHabits } from "@/entities/habit"
import { useNotes } from "@/entities/note"
import { useTasks } from "@/entities/task"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/shared/ui/dialog"
import { useChime } from "./useChime"
import { advance, duration, left, readTimer, sections, start, type Interval } from "./timer"

export function Pomodoro({ userId, path }: { userId: string; path: string }) {
  const { t } = useLanguage()
  const { notes } = useNotes()
  const { tasks } = useTasks()
  const { goals } = useGoals()
  const { habits } = useHabits()
  const section = sections.find(name => path.split("/")[1] === name)
  const key = "mytracker:pomodoro:" + userId
  const { sound, toggle, arm, finish } = useChime(key)
  const [timer, setTimer] = useState(() => readTimer(key))
  const [now, setNow] = useState(Date.now)
  const [openPath, setOpenPath] = useState("")
  const open = path === openPath
  const setOpen = (value: boolean) => setOpenPath(value ? path : "")
  const [itemId, setItemId] = useState("")
  const [localOnly, setLocalOnly] = useState(false)

  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key !== key && event.key !== null) return
      setTimer(readTimer(key))
      setNow(Date.now())
    }
    window.addEventListener("storage", refresh)
    return () => window.removeEventListener("storage", refresh)
  }, [key])

  useEffect(() => {
    if (!timer?.end) return
    const end = timer.end
    function update() {
      const current = Date.now()
      setNow(current)
      if (current >= end) {
        window.clearInterval(id)
        finish(end)
      }
    }
    const id = window.setInterval(update, 1000)
    document.addEventListener("visibilitychange", update)
    update()
    return () => {
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", update)
    }
  }, [timer, finish])

  if (!section) return null
  const rest = timer?.rest ?? false
  const remaining = timer ? left(timer, now) : duration(false)
  const seconds = Math.ceil(remaining / 1000)
  const clock = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":")
  const paused = timer?.end === null
  const status = !remaining
    ? t("pomo.finished")
    : paused
      ? t("pomo.paused")
      : t(rest ? "pomo.rest" : "pomo.focus")
  const items = { today: notes, tasks, goals, habits }
  const action = !timer
    ? t("pomo.start")
    : !remaining
      ? t(rest ? "pomo.next" : "pomo.break")
      : t(paused ? "pomo.resume" : "pomo.pause")

  function save(next: Interval | null) {
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next))
      else localStorage.removeItem(key)
      setLocalOnly(false)
    } catch {
      setLocalOnly(true)
    }
    setTimer(next)
    setNow(Date.now())
  }

  return (
    <Dialog
      open={open}
      onOpenChange={value => {
        if (value)
          setItemId(section === "habits" ? (habits.find(h => path === "/habits/" + h.id)?.id ?? "") : "")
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
            "inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border shadow-card hover:text-foreground " +
            (timer
              ? "border-primary bg-primary-soft px-3 text-sm font-bold tabular-nums text-primary"
              : "w-11 border-border bg-card text-muted-foreground")
          }
        >
          {paused ? <Pause size={18} /> : <Timer size={18} />}
          {timer && clock}
        </button>
      </DialogTrigger>
      {open && (
        <DialogContent className="max-w-[min(350px,calc(100%-2rem))] gap-3 rounded-xl p-4 sm:max-w-[350px]">
          <div className="flex items-center justify-between border-b pb-2 pr-8">
            <DialogTitle className="text-[17px] font-bold">{t("pomo.title")}</DialogTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("pomo.sound")}
              title={t("pomo.sound")}
              aria-pressed={sound}
              onClick={() => toggle(timer?.end ?? null)}
            >
              {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </Button>
          </div>
          <DialogDescription className="sr-only">{t("pomo.description")}</DialogDescription>
          <div className="relative mx-auto grid size-[172px] place-content-center text-center">
            <svg
              aria-hidden="true"
              className="absolute inset-0 -rotate-90"
              viewBox="0 0 172 172"
              fill="none"
              strokeWidth="7"
            >
              <circle cx="86" cy="86" r="79" stroke="var(--fill)" />
              <circle
                cx="86"
                cy="86"
                r="79"
                className="stroke-primary"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={100 * (1 - remaining / duration(rest))}
              />
            </svg>
            <strong className="text-4xl font-bold tracking-tight tabular-nums">{clock}</strong>
            <span className="text-sm text-muted-foreground" role="status">
              {status}
            </span>
          </div>
          {timer ? (
            <p className="text-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {items[timer.section].find(item => item.id === timer.itemId)?.title ?? t("pomo.none")}
            </p>
          ) : (
            <label className="grid min-w-0 gap-1.5 text-sm font-bold">
              {t(`pomo.${section}`)}
              <select
                value={itemId}
                onChange={event => setItemId(event.target.value)}
                className="h-11 w-full min-w-0 rounded-lg border bg-input-background px-2 text-base font-normal"
              >
                <option value="">{t("pomo.none")}</option>
                {(section === "today" ? notes.filter(note => !note.archivedAt) : items[section]).map(item => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {localOnly && (
            <p role="alert" className="text-sm text-muted-foreground">
              {t("pomo.localOnly")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {timer && (
              <Button
                variant="outline"
                className="min-h-11 flex-1"
                onClick={() => {
                  arm(null, false)
                  save(null)
                  setOpen(false)
                }}
              >
                {t("pomo.stop")}
              </Button>
            )}
            <Button
              className="min-h-11 flex-1"
              onClick={() => {
                const time = Date.now()
                if (timer && remaining > 0 && !left(timer, time)) {
                  setNow(time)
                  return
                }
                const next = timer ? advance(timer, time) : start(section, itemId, false, time)
                arm(next.end, !timer || !remaining)
                save(next)
                if (!timer || !remaining) setOpen(false)
              }}
            >
              {timer && remaining && !paused ? <Pause size={16} /> : <Play size={16} />}
              {action}
            </Button>
          </div>
        </DialogContent>
      )}
    </Dialog>
  )
}
