import { useState } from "react"
import { Folder, Plus, SquareCheck } from "lucide-react"
import { useGoals } from "@/entities/goal"
import { useLanguage } from "@/shared/lib/i18n"
import { Input } from "@/shared/ui/input"
import { cn } from "@/shared/ui/utils"

// Inline "add a step" field — for the goal's own steps, a subgoal's steps
// (`subgoalId`), or, with `kind="subgoal"`, a new subgoal of the goal.
// `placement="header"`: the goal-level fields sit right under the goal's
// title and counts. Each has a solid outline and its own leading icon.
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
  const inHeader = placement === "header"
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
        "flex h-11 min-w-0 items-center gap-2 rounded-md pr-1.5",
        inHeader
          ? "border border-primary/35 pl-3 focus-within:border-primary/65 focus-within:ring-2 focus-within:ring-ring"
          : "mt-1.5 border border-dashed border-border-strong pl-3.5",
        inHeader && (isSubgoal ? "bg-primary/8" : "bg-card"),
      )}
    >
      {inHeader && <FieldIcon size={15} className="shrink-0 text-primary" aria-hidden />}
      <Input
        value={title}
        onChange={e => setTitle(e.target.value)}
        onKeyDown={e => e.key === "Enter" && handleSubmit()}
        placeholder={placeholder}
        aria-label={inHeader ? placeholder : undefined}
        className={cn(
          "h-8 flex-1 border-0 bg-transparent px-0 text-sm shadow-none",
          inHeader && "font-semibold placeholder:text-primary/85 focus-visible:ring-0 dark:bg-transparent",
        )}
      />
      <button
        onClick={handleSubmit}
        disabled={!title.trim()}
        className={cn(
          "flex size-8 shrink-0 items-center justify-center text-primary transition",
          inHeader
            ? "rounded-sm border border-primary/30 enabled:border-primary enabled:bg-primary enabled:text-primary-foreground enabled:hover:bg-primary/85 disabled:cursor-default disabled:text-primary/60"
            : "rounded-lg bg-primary-soft disabled:opacity-40",
          inHeader && (isSubgoal ? "bg-primary/10" : "bg-sunken"),
        )}
        aria-label={isSubgoal ? "Add subgoal" : "Add milestone"}
      >
        <Plus size={16} />
      </button>
    </div>
  )
}
