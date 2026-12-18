import { useCallback } from "react"
import { DeleteHabitButton } from "@/features/delete-habit"
import { EditHabitButton } from "@/features/edit-habit"
import { HabitListRow } from "@/features/habit-card"
import { type Habit } from "@/entities/habit"
import { DesktopHabitRow, HABIT_MOVE_TYPE } from "@/features/habit/group-dnd"
import { getTodayKey } from "@/shared/lib/date"
import { useDragItem, useDropTarget } from "@/shared/lib/dnd"
type TodayHabitRowProps = {
  habit: Habit
  onDropHabit: (draggedId: string, targetId: string) => void
  onEdit: () => void
}

export function TodayHabitRow({ desktop, ...props }: TodayHabitRowProps & { desktop: boolean }) {
  return desktop ? (
    <DesktopHabitRow {...props} dateKey={getTodayKey()} feedback />
  ) : (
    <MobileTodayHabitRow {...props} />
  )
}

function MobileTodayHabitRow({ habit, onDropHabit, onEdit }: TodayHabitRowProps) {
  const { ref: dragRef, isDragging } = useDragItem<HTMLDivElement>({ type: HABIT_MOVE_TYPE, id: habit.id })
  const { ref: dropRef, isOver } = useDropTarget<HTMLDivElement>({
    type: HABIT_MOVE_TYPE,
    onDrop: draggedId => onDropHabit(draggedId, habit.id),
  })
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      dragRef(node)
      dropRef(node)
    },
    [dragRef, dropRef],
  )

  return (
    <div
      ref={ref}
      // The onboarding's finale highlights the habit it just created.
      data-onboarding-habit={habit.id}
      className={`relative group cursor-grab active:cursor-grabbing select-none rounded-2xl ${isOver ? "ring-2 ring-primary/40" : ""}`}
      style={{ opacity: isDragging ? 0.4 : 1 }}
    >
      <HabitListRow habit={habit} />
      <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-0.5 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:hover)]:opacity-0 [&>button]:grid [&>button]:size-6 [&>button]:place-items-center">
        <EditHabitButton onClick={onEdit} />
        <DeleteHabitButton habitId={habit.id} />
      </div>
    </div>
  )
}
