import { useEffect, useRef, useState } from "react"
import { Bell, BellOff, Send } from "lucide-react"
import { toast } from "sonner"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { Input } from "@/shared/ui/input"
import { TimePickerField } from "@/shared/ui/schedule-picker"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group"
import {
  fetchNotificationSettings,
  saveNotificationSettings,
  sendTestPush,
  type NotificationSettings,
} from "../api/pushApi"
import { usePushNotifications } from "../model/usePushNotifications"

// Settings → "Notifications" (2026-11-12): on/off, the morning time (untimed
// reminders and the digest), the digest itself, and a test notification.
export function NotificationsSection() {
  const { t } = useLanguage()
  const mobile = useIsMobile()
  const { status, busy, enable, disable } = usePushNotifications()
  const [settings, setSettings] = useState<NotificationSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const pending = useRef(false)

  useEffect(() => {
    if (status !== "on") return
    fetchNotificationSettings()
      .then(setSettings)
      .catch(err => console.error(err))
  }, [status])

  async function save(patch: Partial<NotificationSettings>) {
    if (!settings || pending.current) return
    pending.current = true
    setSaving(true)
    const previous = settings
    setSettings({ ...settings, ...patch })
    try {
      setSettings(await saveNotificationSettings(patch))
    } catch (err) {
      console.error(err)
      setSettings(previous)
      toast.error(t("push.saveFailed"))
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  async function test() {
    try {
      const { result } = await sendTestPush()
      if (result === "delivered") toast.success(t("push.testSent"))
      else toast.error(t("push.testFailed"))
    } catch (err) {
      console.error(err)
      toast.error(t("push.testFailed"))
    }
  }

  if (status === "loading") return null

  const note = (key: Parameters<typeof t>[0]) => <p className="text-meta text-muted-foreground">{t(key)}</p>

  return (
    <div className="space-y-5">
      <p className="text-meta text-muted-foreground">{t("push.description")}</p>

      {status === "unsupported" && note("push.unsupported")}
      {status === "needs-install" && note("push.needsInstall")}
      {status === "unavailable" && note("push.unavailable")}
      {status === "denied" && note("push.denied")}

      {(status === "on" || status === "off") && (
        <>
          <ToggleGroup
            type="single"
            variant="outline"
            value={status}
            disabled={busy}
            onValueChange={async v => {
              if (v === "on" && status !== "on") {
                const ok = await enable()
                if (!ok) toast.error(t("push.enableFailed"))
              }
              if (v === "off" && status !== "off") await disable()
            }}
            className="w-full"
          >
            <ToggleGroupItem value="off" className="flex-1">
              <BellOff size={14} />
              {t("push.off")}
            </ToggleGroupItem>
            <ToggleGroupItem value="on" className="flex-1">
              <Bell size={14} />
              {t("push.on")}
            </ToggleGroupItem>
          </ToggleGroup>

          {status === "on" && settings && (
            <fieldset disabled={saving} className="min-w-0 space-y-4">
              <div className="flex flex-col gap-2">
                <label htmlFor="notification-morning-time" className="text-meta font-semibold text-tertiary">
                  {t("push.morningTime")}
                </label>
                {mobile ? (
                  <Input
                    id="notification-morning-time"
                    type="time"
                    value={settings.notifyTime}
                    onChange={e => e.target.value && save({ notifyTime: e.target.value })}
                    className="h-10 w-32 rounded-md bg-sunken"
                  />
                ) : (
                  <div className="w-36">
                    <TimePickerField
                      id="notification-morning-time"
                      label={t("push.morningTime")}
                      value={settings.notifyTime}
                      clearable={false}
                      onChange={value => {
                        if (value) void save({ notifyTime: value })
                      }}
                    />
                  </div>
                )}
                <span className="text-meta text-muted-foreground">{t("push.morningTimeHint")}</span>
              </div>
              <label className="flex items-center gap-2.5 text-sm">
                <Checkbox
                  checked={settings.notifyDigest}
                  onCheckedChange={checked => save({ notifyDigest: checked === true })}
                />
                {t("push.digest")}
              </label>
              <label className="flex items-start gap-2.5 text-sm">
                <Checkbox
                  aria-describedby="notify-habits-hint"
                  checked={settings.notifyHabits}
                  onCheckedChange={checked => save({ notifyHabits: checked === true })}
                />
                <span>
                  {t("push.habitPrompt")}
                  <span id="notify-habits-hint" className="block text-meta text-muted-foreground">
                    {t("push.habitPromptHint")}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2.5 text-sm">
                <Checkbox
                  aria-describedby="notify-return-hint"
                  checked={settings.notifyReturn}
                  onCheckedChange={checked => save({ notifyReturn: checked === true })}
                />
                <span>
                  {t("push.returnPrompt")}
                  <span id="notify-return-hint" className="block text-meta text-muted-foreground">
                    {t("push.returnPromptHint")}
                  </span>
                </span>
              </label>
              <Button variant="outline" className="h-auto min-h-9 w-full whitespace-normal py-2 text-center" onClick={test}>
                <Send size={14} />
                {t("push.test")}
              </Button>
            </fieldset>
          )}
        </>
      )}
    </div>
  )
}
