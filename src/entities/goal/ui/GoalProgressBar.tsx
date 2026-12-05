export function GoalProgressBar({ percent, color }: { percent: number; color: string }) {
  return (
    <div className="h-1.5 bg-muted rounded-full overflow-hidden">
      {/* width and color come from data, so they stay inline styles */}
      <div
        className="h-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-[190ms] motion-safe:ease-out"
        style={{ backgroundColor: color, transform: `scaleX(${percent / 100})` }}
      />
    </div>
  )
}
