import { type CSSProperties, memo, useEffect, useState } from "react"
import { Sparkles, Waves, Wind, CircleDot } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/shared/ui/select"
import { names, type Scene, type useScene } from "./useScene"
import styles from "./Horizon.module.css"

const scenes = { waves: Waves, breath: CircleDot, flow: Wind, aurora: Sparkles }

export function ScenePicker({ scene, change }: ReturnType<typeof useScene>) {
  const { t } = useLanguage()
  const Icon = scenes[scene]
  const label = t("pomo.background") + " · " + t(`pomo.${scene}`)
  return (
    <Select value={scene} onValueChange={change}>
      <SelectTrigger
        title={label}
        aria-label={label}
        className="size-11 shrink-0 justify-center rounded-xl border-card-border bg-fill p-0 text-primary data-[size=default]:h-11 [&>svg:last-child]:hidden"
      >
        <Icon className="size-5" aria-hidden />
      </SelectTrigger>
      <SelectContent align="center" className="min-w-52">
        {names.map(key => {
          const Symbol = scenes[key]
          return (
            <SelectItem key={key} value={key} className="min-h-11">
              <Symbol aria-hidden /> {t(`pomo.${key}`)}
            </SelectItem>
          )
        })}
      </SelectContent>
    </Select>
  )
}

export function RollingTime({ clock }: { clock: string }) {
  return (
    <span className={styles.time} role="timer" aria-label={clock}>
      {Array.from(clock, (digit, index) => (
        <span key={clock.length - index + digit} aria-hidden="true">
          {digit}
        </span>
      ))}
    </span>
  )
}

type SceneProps = { scene: Scene; paused: boolean; done: boolean }

export const Horizon = memo(function Horizon({ scene, paused, done }: SceneProps) {
  const { t } = useLanguage()
  // The scene key changes only on selection, never on a clock tick or tap.
  const [phase] = useState(() => -2 * Math.random())
  const [hidden, setHidden] = useState(() => document.hidden)
  const [tap, setTap] = useState({ id: 0, x: 0, y: 0 })
  useEffect(() => {
    const sync = () => setHidden(document.hidden)
    document.addEventListener("visibilitychange", sync)
    return () => document.removeEventListener("visibilitychange", sync)
  }, [])
  return (
    <button
      type="button"
      aria-label={t("pomo.tap")}
      className={styles.sky}
      style={{ "--scene-phase": phase } as CSSProperties}
      data-scene={scene}
      data-paused={paused || hidden}
      data-done={done}
      onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        const x = event.detail ? event.clientX - rect.left : rect.width * 0.15
        const y = event.detail ? event.clientY - rect.top : rect.height / 2
        setTap(old => ({ id: old.id + 1, x, y }))
      }}
    >
      {scene === "waves" || scene === "flow" ? (
        <svg aria-hidden viewBox="0 0 360 160" preserveAspectRatio="none">
          {scene === "waves" ? (
            <>
              <path d="M-65 86 Q10 26 90 72 T240 70 T425 59 V180 H-65Z" />
              <path d="M-65 58 Q50 150 160 96 T425 90 V180 H-65Z" />
              <path d="M-65 130 Q40 85 160 124 T425 100 V180 H-65Z" />
            </>
          ) : (
            <g fill="none" stroke="currentColor" strokeWidth="1.25">
              {Array.from({ length: 18 }, (_, i) => {
                const y = 3 + i * 9
                const bend = 36 + i * 1.5
                return <path key={i} d={`M-60 ${y} c80 ${bend} 160 ${-bend} 240 0 s160 ${-bend} 240 0`} />
              })}
            </g>
          )}
        </svg>
      ) : (
        <>
          <span />
          <span />
          <span />
        </>
      )}
      {tap.id > 0 && (
        <i key={tap.id} className={styles.tap} style={{ left: tap.x, top: tap.y }} aria-hidden />
      )}
    </button>
  )
})
