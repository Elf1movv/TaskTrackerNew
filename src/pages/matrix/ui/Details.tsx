import { ChevronDown, Flag, Milestone, SquareCheckBig, Target } from "lucide-react"
import { GoalProgressBar } from "@/entities/goal"
import { PriorityDot, TaskDeadline } from "@/entities/task"
import { useLanguage } from "@/shared/lib/i18n"
import { labels, type Card } from "@/widgets/matrix-summary"

const icons = { task: SquareCheckBig, goal: Target, subgoal: Flag, milestone: Milestone }
export function Details({
  card,
  large,
  picker,
  expanded,
}: {
  card: Card
  large?: boolean
  picker?: boolean
  expanded?: boolean
}) {
  const { language, t } = useLanguage()
  const ru = language === "ru"
  const Icon = icons[card.kind]
  const { task, progress } = card
  return (
    <span className="grid min-w-0 flex-1 grid-cols-1 gap-1 text-left whitespace-normal [overflow-wrap:anywhere]">
      {(picker || card.completed) && (
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          {picker && (
            <>
              <Icon className="size-3.5" />
              {labels(ru).types[card.kind]}
            </>
          )}
          {card.completed && <span>{ru ? "Выполнено" : "Completed"}</span>}
        </span>
      )}
      <span className="flex items-center gap-1.5">
        {!picker && !task && <Icon className="size-4 shrink-0 text-muted-foreground" />}
        <span className={large ? "text-2xl font-bold tracking-tight md:text-3xl" : "text-sm font-semibold"}>
          {card.title}
        </span>
        {progress !== undefined && <span className="ml-auto text-xs text-muted-foreground">{progress}%</span>}
        {expanded !== undefined && <ChevronDown className={expanded ? "rotate-180" : ""} />}
      </span>
      {(picker || large) && card.parent && (
        <span className="text-xs text-muted-foreground">{card.parent}</span>
      )}
      {task && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <PriorityDot priority={task.priority} />
            {t(`taskForm.${task.priority}`)}
          </span>
          {task.category && <span className="min-w-0">{task.category}</span>}
          <TaskDeadline task={task} />
        </span>
      )}
      {progress !== undefined && (
        <GoalProgressBar percent={progress} color={card.color ?? "var(--primary)"} />
      )}
    </span>
  )
}
