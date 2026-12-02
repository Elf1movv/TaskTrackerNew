import { useEffect, useState } from "react"
import { addDays, startOfDay } from "date-fns"
import { formatDateKey, getTodayKey } from "./date"

export function useLocalDay() {
  const [day, setDay] = useState(getTodayKey)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function refresh() {
      clearTimeout(timer)
      const now = new Date()
      setDay(formatDateKey(now))
      timer = setTimeout(refresh, +startOfDay(addDays(now, 1)) - +now + 50)
    }
    refresh()
    document.addEventListener("visibilitychange", refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", refresh)
    }
  }, [])
  return day
}
