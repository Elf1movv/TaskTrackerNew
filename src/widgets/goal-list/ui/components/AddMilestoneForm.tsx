import { useState } from "react"
import { Folder, Plus, SquareCheck } from "lucide-react"
import { useGoals } from "@/entities/goal"
import { useLanguage } from "@/shared/lib/i18n"
import { Input } from "@/shared/ui/input"
import { cn } from "@/shared/ui/utils"

// Inline "add a step" field — for the goal's own steps, a subgoal's steps
// (`subgoalId`), or, with `kind="subgoal"`, a new subgoal of the goal.
// The same field is used in the goal header and at the end of a subgoal.
export function AddMilestoneForm({
  goalId,
  subgoalId,
  kind = "step",
  placement = "list",
}: {
  goalId: string
  subgoalId?: string
  kind?: "step" | "subgoal"
  placement?: "list" | "header"
}) {
  const { addMilestone, addSubgoal } = useGoals()
  const { t } = useLanguage()
  const [title, setTitle] = useState("")
  const isSubgoal = kind === "subgoal"
  const FieldIcon = isSubgoal ? Folder : SquareCheck
  const placeholder = t(isSubgoal ? "goals.addSubgoalPlaceholder" : "goals.addMilestonePlaceholder")

  function handleSubmit() {
    if (!title.trim()) return
    if (isSubgoal) addSubgoal(goalId, title.trim())
    else addMilestone(goalId, title.trim(), subgoalId)
    setTitle("")
  }

  return (
    <div
      className={cn(
        "flex h-11 min-w-0 items-center gap-2 rounded-md border border-primary/35 pr-1.5 pl-3 focus-within:border-primary/65 focus-within:ring-2 focus-within:ring-ring",
        isSubgoal ? "bg-primary/8" : "bg-card",
        placement === "list" && "mt-1.5",
      )}
    >
      <FieldIcon size={15} className="shrink-0 text-primary" aria-hidden />
      <Input
        value={title}
        onChange={e => setTitle(e.target.value)}
        onKeyDown={e => e.key === "Enter" && handleSubmit()}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-8 flex-1 border-0 bg-transparent px-0 text-sm font-semibold shadow-none placeholder:text-primary/85 focus-visible:ring-0 dark:bg-transparent"
      />
      <button
        onClick={handleSubmit}
        disabled={!title.trim()}
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-sm border border-primary/30 text-primary transition enabled:border-primary enabled:bg-primary enabled:text-primary-foreground enabled:hover:bg-primary/85 disabled:cursor-default disabled:text-primary/60",
          isSubgoal ? "bg-primary/10" : "bg-sunken",
        )}
        aria-label={isSubgoal ? "Add subgoal" : "Add milestone"}
      >
        <Plus size={16} />
      </button>
    </div>
  )
}
