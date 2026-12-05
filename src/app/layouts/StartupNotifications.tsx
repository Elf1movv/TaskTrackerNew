import { useEffect, useState } from "react"
import { CriticalReminderAlert } from "@/widgets/critical-reminder-alert"
import { DueDateReminders } from "@/widgets/due-date-reminders"

export function StartupNotifications({ userId }: { userId: string }) {
  const [ready, setReady] = useState(() => !document.getElementById("splash"))
  const [blocking, setBlocking] = useState(true)
  useEffect(() => {
    if (ready) return
    const observer = new MutationObserver(check)
    function check() {
      if (document.getElementById("splash")) return
      observer.disconnect()
      setReady(true)
    }
    observer.observe(document.body, { childList: true })
    check()
    return () => observer.disconnect()
  }, [ready])

  if (!ready) return null
  return (
    <>
      <CriticalReminderAlert userId={userId} onBlockingChange={setBlocking} />
      {!blocking && <DueDateReminders userId={userId} />}
    </>
  )
}
