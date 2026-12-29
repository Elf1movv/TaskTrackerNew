import { sendEmail } from "./email.js"

const windowMs = 10 * 60_000
const silenceMs = 30 * 60_000

// One sample per connection. Never include a connection identifier or upstream
// error body in logs or in the optional operations email.
export function createCalendarMonitor() {
  const failures = new Map<string, number>()
  let mutedUntil = 0
  return (sourceId: string, now = Date.now()) => {
    if (now < mutedUntil) return
    for (const [id, at] of failures) if (now - at >= windowMs) failures.delete(id)
    failures.set(sourceId, now)
    if (failures.size < 5) return
    failures.clear()
    mutedUntil = now + silenceMs
    console.warn("calendar.sync.degraded: 5 distinct connections failed in 10 minutes")
    const to = process.env.CALENDAR_ALERT_EMAIL?.trim()
    if (to) void sendEmail({
      to, subject: "MyTracker · Сбои синхронизации Google Календаря",
      html: "<p>За 10 минут не удалось обновить 5 разных подключений. Проверьте доступность Google Calendar API, квоты и настройки OAuth.</p>",
    }).catch(() => console.warn("calendar.sync.alert.delivery_failed"))
  }
}

export const reportCalendarFailure = createCalendarMonitor()
