import { ChevronDown, ChevronUp } from "lucide-react"
import { useId, useState } from "react"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { lengthInMinutes, type Scenario, type Action } from "./timer"

export function ScenarioForm({
  source,
  editing,
  busy,
  send,
  close,
}: {
  source: Scenario
  editing: boolean
  busy: boolean
  send: (a: Action) => Promise<boolean>
  close: () => void
}) {
  const { t } = useLanguage()
  const [draft, setDraft] = useState({ ...source, name: editing ? source.name : "" })
  const [confirm, setConfirm] = useState(false)
  const prefix = useId()
  const fields = ["work", "break", "cycles"] as const
  const valid = fields.every(
    k => Number.isInteger(draft[k]) && draft[k] >= 1 && draft[k] <= (k === "cycles" ? 12 : 180),
  )
  const total = lengthInMinutes(draft)
  return (
    <form
      className="space-y-3"
      onSubmit={async e => {
        e.preventDefault()
        if (!valid || !draft.name.trim() || busy) return
        if (await send({ type: "save", scenario: draft, id: editing ? source.id : undefined })) close()
      }}
    >
      <label className="grid gap-1 text-sm font-bold">
        {t("pomo.name")}
        <input
          className="h-10 min-w-0 rounded-lg border bg-input-background px-2 text-base"
          required
          maxLength={48}
          value={draft.name}
          onChange={e => setDraft({ ...draft, name: e.target.value })}
        />
      </label>
      {fields.map(k => {
        const max = k === "cycles" ? 12 : 180
        const label = t(`pomo.config.${k}`)
        const step = (delta: number) =>
          setDraft(previous => ({
            ...previous,
            [k]: Math.max(1, Math.min(max, Math.trunc(previous[k]) + delta)),
          }))
        const arrow = (direction: -1 | 1) => {
          const up = direction === 1
          const Icon = up ? ChevronUp : ChevronDown
          return (
            <button
              type="button"
              aria-label={t(up ? "pomo.increase" : "pomo.decrease", { field: label })}
              disabled={busy || (up ? draft[k] >= max : draft[k] <= 1)}
              onClick={() => step(direction)}
              className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground enabled:hover:bg-primary-soft enabled:hover:text-primary focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30 motion-safe:transition motion-safe:duration-150 motion-safe:enabled:active:scale-90 [@media(hover:hover)]:enabled:opacity-0 group-hover:enabled:opacity-100 group-focus-within:enabled:opacity-100"
            >
              <Icon size={18} strokeWidth={1.75} aria-hidden />
            </button>
          )
        }
        return (
          <div key={k} className="group flex items-center justify-between gap-2 text-sm">
            <label htmlFor={prefix + k}>{label}</label>
            <div className="flex shrink-0 items-center rounded-xl border border-card-border bg-fill p-0.5 focus-within:border-primary">
              {arrow(-1)}
              <input
                id={prefix + k}
                type="number"
                inputMode="numeric"
                min="1"
                max={max}
                required
                value={draft[k] || ""}
                onChange={e => setDraft({ ...draft, [k]: Number(e.target.value) })}
                className="h-10 w-11 appearance-none bg-transparent text-center text-base font-semibold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
              {arrow(1)}
            </div>
          </div>
        )
      })}
      {(["autoBreak", "autoWork", "quotes"] as const).map(k => (
        <label key={k} className="flex min-h-8 items-center gap-2 text-sm">
          <Checkbox checked={draft[k]} onCheckedChange={v => setDraft({ ...draft, [k]: v === true })} />
          {t(`pomo.config.${k}`)}
        </label>
      ))}
      <div className="rounded-lg bg-fill p-2 text-center text-sm font-bold">
        {valid ? t("pomo.total", { hours: Math.floor(total / 60), minutes: total % 60 }) : t("pomo.bounds")}
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={!valid || !draft.name.trim() || busy}>
          {t("common.save")}
        </Button>
      </div>
      {editing && (
        <Button
          type="button"
          disabled={busy}
          variant="ghost"
          className="w-full text-destructive"
          onClick={async () => {
            if (!confirm) {
              setConfirm(true)
              return
            }
            if (await send({ type: "delete", id: source.id })) close()
          }}
        >
          {confirm ? t("pomo.confirm") : t("common.delete")}
        </Button>
      )}
    </form>
  )
}
