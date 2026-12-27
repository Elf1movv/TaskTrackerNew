import styles from "./Horizon.module.css"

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

export function Horizon({ progress, paused }: { progress: number; paused: boolean }) {
  return (
    <div aria-hidden="true" className={styles.sky} data-paused={paused}>
      <div className={styles.stars} />
      <div
        className={styles.sun}
        style={{ left: (84 + 6 * progress) + "%", bottom: (17 + 56 * Math.sin(Math.PI * progress)) + "%" }}
      />
      <svg viewBox="0 0 360 70" preserveAspectRatio="none">
        <path d="M-50 37 Q10 -8 90 23 T240 28 T410 12 V70 H-50Z" />
        <path d="M-50 18 Q50 65 160 35 T410 48 V70 H-50Z" />
        <path d="M-50 53 Q40 22 160 49 T410 31 V70 H-50Z" />
      </svg>
    </div>
  )
}
