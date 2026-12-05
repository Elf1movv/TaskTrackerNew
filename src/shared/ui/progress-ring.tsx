const VIEWBOX = 52
const RADIUS = 20
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

// Percent-complete ring with the number in the middle. Sized entirely by
// its parent (renders at 100%/100% via SVG's viewBox scaling) — wrap it in
// a container with an explicit size (e.g. `w-[52px] h-[52px]`, or let a
// CSS Grid cell size it) rather than passing a size prop here.
export function ProgressRing({
  progress,
  color,
  strokeWidth = 3,
  showLabel = true,
  trackColor = "var(--muted)",
  labelClassName = "text-caption",
  labelColor = color,
  animate = false,
}: {
  progress: number
  color: string
  strokeWidth?: number
  showLabel?: boolean
  /** Defaults to the neutral --muted track every existing caller expects
   * — pass a per-color tint (e.g. `color-mix(in srgb, ${color} 16%,
   * transparent)`) where the ring's own color should carry through even
   * when empty, like Goals' per-goal-colored rings. */
  trackColor?: string
  labelClassName?: string
  /** Defaults to the ring's own `color` (every existing caller's
   * behavior) — pass e.g. `var(--foreground)` where the percent text
   * should read as neutral instead, like the Habits year view. */
  labelColor?: string
  animate?: boolean
}) {
  return (
    <div className="relative w-full h-full">
      <svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}
        style={{ transform: "rotate(-90deg)" }}
      >
        <circle
          cx={VIEWBOX / 2}
          cy={VIEWBOX / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={strokeWidth}
          stroke={trackColor}
        />
        <circle
          cx={VIEWBOX / 2}
          cy={VIEWBOX / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={strokeWidth}
          stroke={color}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - progress / 100)}
          strokeLinecap="round"
          className={animate ? "motion-safe:transition-[stroke-dashoffset] motion-safe:duration-[190ms] motion-safe:ease-out" : undefined}
        />
      </svg>
      {showLabel && (
        <span
          className={`tabular-nums absolute inset-0 flex items-center justify-center ${labelClassName}`}
          style={{ color: labelColor }}
        >
          {progress}%
        </span>
      )}
    </div>
  )
}
