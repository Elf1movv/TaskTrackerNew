import { useState } from "react"
import { toast } from "sonner"
import { useGoogleCalendar, type Source } from "@/entities/google-calendar"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import { Input } from "@/shared/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select"

function SourceName({ source, save, busy }: { source: Source; save: (name: string) => void; busy: boolean }) {
  const { t } = useLanguage()
  const [name, setName] = useState(source.name)
  return <div className="space-y-2">
    <label className="block text-sm">{t("gcal.name")}
      <Input value={name} onChange={e => setName(e.target.value)} maxLength={64} />
    </label>
    {name.trim() !== source.name && <Button size="sm" disabled={busy || !name.trim()}
      onClick={() => save(name.trim())}>{t("common.save")}</Button>}
  </div>
}

export function CalendarSettings() {
  const calendar = useGoogleCalendar()
  const { t, language } = useLanguage()
  const [syncing, setSyncing] = useState(false)
  if (!calendar) return null
  const { settings, save, refresh, connect, error } = calendar
  const busy = syncing || calendar.busy
  const active = settings?.sources.find(s => s.id === settings.active)
  const failed = () => toast.error(t("gcal.failure"))
  const update = (patch: object) => active && save(active.id, patch).catch(failed)
  async function sync() {
    setSyncing(true)
    try { await refresh(); toast.success(t("gcal.synced")) }
    catch { failed() }
    finally { setSyncing(false) }
  }
  return <div className="space-y-4 pb-4">
    <h3 className="font-semibold">{t("gcal.title")}</h3>
    <p className="text-sm text-muted-foreground">{t("gcal.read")}</p>
    {error && <div role="status">{t("gcal.failure")} <Button variant="outline" onClick={calendar.reload}>{t("gcal.retry")}</Button></div>}
    {!settings ? <p role="status">{t(error ? "gcal.failure" : "sessions.loading")}</p>
      : !settings.enabled ? <p className="text-sm">{t("gcal.disabled")}</p> : <>
        {settings.sources.map(s => (
          <Button key={s.id} variant="outline" aria-pressed={s === active} disabled={busy}
            className="w-full h-auto py-3 justify-start text-left whitespace-normal aria-pressed:border-primary"
            onClick={() => { if (s !== active) void save(s.id, { activate: true }).catch(failed) }}>
            <span className="size-3 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{s.name}
              {s.name !== s.email && <small className="block">{s.email}</small>}</span>
            <small>{t(s === active ? "gcal.active" : "gcal.choose")}</small>
          </Button>
        ))}
        <Button className="w-full" disabled={busy} onClick={() => void connect().catch(failed)}>{t("gcal.add")}</Button>
        {active && <div className="space-y-4 rounded-xl bg-muted p-4 text-sm">
          {active.reconnect && (
            <div className="space-y-2">
              <p role="status" className="[overflow-wrap:anywhere]">{t("gcal.expired", { email: active.email })}</p>
              <Button disabled={busy} onClick={() => void connect(active.id).catch(failed)}>{t("gcal.reconnect")}</Button>
            </div>
          )}
          <SourceName key={active.id + active.name} source={active} busy={busy} save={name => update({ name })} />
          <Select value={active.color} disabled={busy} onValueChange={color => update({ color })}>
            <SelectTrigger aria-label={t("gcal.color")}><SelectValue /></SelectTrigger>
            <SelectContent>
              {(["#8054ce","#2563eb","#168363","#cc6041"] as const).map((color, i) =>
                <SelectItem key={color} value={color}>
                  <span className="inline-block size-3 rounded-full mr-2" style={{ backgroundColor: color }} />
                  {t((["gcal.purple","gcal.blue","gcal.green","gcal.orange"] as const)[i])}
                </SelectItem>)}
            </SelectContent>
          </Select>
          {(["visible","today"] as const).map(key => (
            <label key={key} className="flex items-center gap-2">
              <Checkbox checked={active[key]} disabled={busy || (key === "today" && !active.visible)}
                onCheckedChange={v => update({ [key]: v === true })} />
              {t(key === "today" ? "gcal.today" : "gcal.visible")}
            </label>
          ))}
          <fieldset className="space-y-2">
            <legend className="font-medium">{t("gcal.calendars")}</legend>
            {active.calendars.map(c => {
              const checked = active.selected.includes(c.id)
              return <label key={c.id} className="flex gap-2 items-center [overflow-wrap:anywhere]">
                <Checkbox checked={checked} disabled={busy || (checked ? active.selected.length === 1 : active.selected.length >= 10)}
                  onCheckedChange={() => update({ selected: checked ? active.selected.filter(id => id !== c.id) : [...active.selected, c.id] })} />
                {c.summary}
              </label>
            })}
          </fieldset>
          <p className="text-xs text-muted-foreground">{t("gcal.auto")}<br />
            {active.last && t("gcal.last", { date: new Date(active.last).toLocaleString(language) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy || !active.visible || active.reconnect} onClick={sync}>{t("sessions.refresh")}</Button>
            <ConfirmAction title={t("gcal.disconnectTitle")} description={t("gcal.disconnectBody", { email: active.email })}
              confirmLabel={t("gcal.disconnect")} onConfirm={() => void save(active.id).then(ok => {
                if (!ok) toast.error(t("gcal.revoke"))
              }).catch(failed)}>
              <Button size="sm" disabled={busy} variant="ghost" className="text-destructive">{t("gcal.disconnect")}</Button>
            </ConfirmAction>
          </div>
        </div>}
      </>}
  </div>
}
