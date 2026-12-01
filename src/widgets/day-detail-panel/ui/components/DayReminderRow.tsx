import { Pencil } from "lucide-react"
import { ReminderPriorityIcon, type Reminder } from "@/entities/reminder"
import { DeleteReminderButton } from "@/features/delete-reminder"
import { ReminderToggleCheckbox } from "@/features/toggle-reminder"

export function DayReminderRow({ reminder, onEdit }: { reminder: Reminder; onEdit: () => void }) {
  return (
    <div className="w-full flex items-center gap-2.5 text-left group">
      <ReminderToggleCheckbox reminderId={reminder.id} completed={reminder.completed} size={22} />
      {reminder.time && (
        <span className="tabular-nums text-xs font-bold text-muted-foreground shrink-0">{reminder.time}</span>
      )}
      <span className="w-4 shrink-0 flex justify-center">
        <ReminderPriorityIcon priority={reminder.priority} size={13} />
      </span>
      <span
        className={`text-sm font-semibold flex-1 text-left leading-snug ${
          reminder.completed ? "line-through text-tertiary" : ""
        }`}
      >
        {reminder.title}
      </span>
      <button
        onClick={onEdit}
        className="md:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded text-muted-foreground hover:text-foreground transition"
        aria-label="Edit reminder"
      >
        <Pencil size={13} />
      </button>
      <DeleteReminderButton reminderId={reminder.id} reminderTitle={reminder.title} />
    </div>
  )
}
