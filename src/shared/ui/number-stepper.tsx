import { ChevronDown, ChevronUp } from "lucide-react"
import { useId } from "react"
import { useLanguage } from "@/shared/lib/i18n"

export function NumberStepper({
  label,
  value,
  min,
  max,
  busy,
  onChange,
}: {
  label: string
  value: number | null
  min: number
  max: number
  busy: boolean
  onChange: (value: number | null) => void
}) {
  const id = useId()
  const { t } = useLanguage()
  function step(delta: number) {
    onChange(Math.max(min, Math.min(max, Math.trunc(value ?? 0) + delta)))
  }
  const arrow = (direction: -1 | 1) => {
    const up = direction === 1
    const Icon = up ? ChevronUp : ChevronDown
    return (
      <button
        type="button"
        aria-label={t(up ? "common.increase" : "common.decrease", { field: label })}
        disabled={busy || (up ? (value ?? min) >= max : (value ?? min) <= min)}
        onClick={() => step(direction)}
        className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground enabled:hover:bg-primary-soft enabled:hover:text-primary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30 motion-safe:transition motion-safe:duration-150 motion-safe:enabled:active:scale-90 [@media(hover:hover)]:enabled:opacity-0 group-hover:enabled:opacity-100 group-focus-within:enabled:opacity-100"
      >
        <Icon size={18} strokeWidth={1.75} aria-hidden />
      </button>
    )
  }
  return (
    <div className="group flex items-center justify-between gap-2 text-sm">
      <label htmlFor={id}>{label}</label>
      <div className="flex shrink-0 items-center rounded-xl border border-card-border bg-fill p-0.5 focus-within:border-primary">
        {arrow(-1)}
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          required
          value={value ?? ""}
          disabled={busy}
          onChange={e => onChange(e.target.value === "" ? null : Number(e.target.value))}
          className="h-10 w-11 appearance-none bg-transparent text-center text-base font-semibold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        {arrow(1)}
      </div>
    </div>
  )
}
