import type { Reminder } from "../model/reminder"

export function getReminderLink({ id, date }: Pick<Reminder, "id" | "date">): string {
  return "/calendar?" + new URLSearchParams({ date, view: "day", reminder: id })
}
