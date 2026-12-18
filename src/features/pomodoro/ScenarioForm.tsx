import { useState } from "react"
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
      {fields.map(k => (
        <label key={k} className="flex items-center justify-between gap-2 text-sm">
          {t(`pomo.config.${k}`)}
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max={k === "cycles" ? 12 : 180}
            required
            value={draft[k] || ""}
            onChange={e => setDraft({ ...draft, [k]: Number(e.target.value) })}
            className="h-10 w-20 rounded-lg border bg-input-background px-2 text-center text-base"
          />
        </label>
      ))}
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
