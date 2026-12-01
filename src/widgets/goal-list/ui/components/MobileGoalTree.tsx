import { useState } from "react"
import { Check, ChevronDown, Ellipsis, GitBranch, Plus } from "lucide-react"
import {
  getGoalItems,
  GoalProgressBar,
  subgoalFraction,
  useGoals,
  type Goal,
  type Milestone,
  type Subgoal,
} from "@/entities/goal"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Input } from "@/shared/ui/input"
import { PointerSortHandle, PointerSortList, sortRowClass } from "@/shared/ui/pointer-sort-list"

export type GoalTreeTarget =
  { kind: "step"; item: Milestone; subgoalId?: string } | { kind: "subgoal"; item: Subgoal }

function InlineAdd({
  label,
  onAdd,
  onCancel,
}: {
  label: string
  onAdd: (title: string) => void
  onCancel: () => void
}) {
  const { t } = useLanguage()
  const [title, setTitle] = useState("")
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={event => {
        event.preventDefault()
        if (title.trim()) onAdd(title.trim())
      }}
    >
      <Input
        autoFocus
        value={title}
        aria-label={label}
        placeholder={label}
        onChange={event => setTitle(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Escape") onCancel()
        }}
        className="min-w-0 h-11"
      />
      <Button type="submit" className="h-11" disabled={!title.trim()}>
        {t("common.add")}
      </Button>
      <Button type="button" className="h-11 px-2" variant="ghost" onClick={onCancel}>
        {t("common.cancel")}
      </Button>
    </form>
  )
}

function ItemTitle({
  title,
  editing,
  done,
  disabled,
  onEnd,
  onRename,
  onStart,
}: {
  title: string
  editing: boolean
  done?: boolean
  disabled: boolean
  onEnd: () => void
  onRename: (title: string) => void
  onStart: () => void
}) {
  if (!editing) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={onStart}
        className={
          "min-h-11 min-w-0 py-2 text-left text-sm font-semibold [overflow-wrap:anywhere] " +
          (done ? "text-tertiary line-through" : "")
        }
      >
        {title}
      </button>
    )
  }
  return (
    <Input
      autoFocus
      aria-label={title}
      defaultValue={title}
      onBlur={event => {
        const next = event.target.value.trim()
        if (next && next !== title) onRename(next)
        onEnd()
      }}
      onKeyDown={event => {
        if (event.key === "Enter") event.currentTarget.blur()
        if (event.key === "Escape") {
          event.currentTarget.value = title
          event.currentTarget.blur()
        }
      }}
      className="my-1 min-w-0 h-10"
    />
  )
}

export function MobileGoalTree({
  goal,
  offline,
  editingId,
  onEdit,
  onMenu,
}: {
  goal: Goal
  offline: boolean
  editingId: string | null
  onEdit: (id: string | null) => void
  onMenu: (target: GoalTreeTarget) => void
}) {
  const { t } = useLanguage()
  const {
    addMilestone,
    addSubgoal,
    toggleMilestone,
    updateMilestone,
    renameSubgoal,
    reorderMilestones,
    reorderGoalItems,
  } = useGoals()
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const [adding, setAdding] = useState<string | null>(null)
  const items = getGoalItems(goal)
  const cancelAdd = () => setAdding(null)
  const endEdit = () => onEdit(null)

  function renderStep(milestone: Milestone, subgoalId?: string) {
    return (
      <div
        key={milestone.id}
        data-sort-row={milestone.id}
        data-sort-title={milestone.title}
        className={sortRowClass + " flex min-h-11 items-center gap-1 border-b border-border last:border-b-0"}
      >
        <PointerSortHandle label={t("goals.reorderStep")} disabled={offline} />
        <button
          type="button"
          disabled={offline}
          aria-pressed={milestone.completed}
          aria-label={t(milestone.completed ? "goals.markStepUndone" : "goals.markStepDone")}
          className="grid size-9 shrink-0 place-items-center"
          onClick={() => toggleMilestone(goal.id, milestone.id, subgoalId)}
        >
          <span
            className={
              "grid size-[19px] place-items-center rounded-full border " +
              (milestone.completed
                ? "border-primary bg-primary text-primary-foreground"
                : "border-muted-foreground")
            }
          >
            {milestone.completed && <Check size={12} strokeWidth={3} />}
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <ItemTitle
            title={milestone.title}
            done={milestone.completed}
            disabled={offline}
            editing={editingId === milestone.id && !offline}
            onEnd={endEdit}
            onStart={() => onEdit(milestone.id)}
            onRename={title => updateMilestone(goal.id, milestone.id, title, subgoalId)}
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          disabled={offline}
          className="size-10 shrink-0"
          aria-label={t("goals.actions") + " · " + milestone.title}
          onClick={() => onMenu({ kind: "step", item: milestone, subgoalId })}
        >
          <Ellipsis size={17} />
        </Button>
      </div>
    )
  }

  function renderSubgoal(subgoal: Subgoal) {
    const expanded = open.has(subgoal.id)
    const progress = Math.round(subgoalFraction(subgoal) * 100)
    return (
      <div
        key={subgoal.id}
        data-subgoal-id={subgoal.id}
        data-sort-row={subgoal.id}
        data-sort-title={subgoal.title}
        className={sortRowClass + " border-b border-border last:border-b-0"}
      >
        <div className="flex items-center gap-1">
          <PointerSortHandle label={t("goals.reorderSubgoal")} disabled={offline} />
          <GitBranch size={16} className="mx-1.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0 flex-1 space-y-1 py-2">
            <ItemTitle
              title={subgoal.title}
              disabled={offline}
              editing={editingId === subgoal.id && !offline}
              onEnd={endEdit}
              onStart={() => onEdit(subgoal.id)}
              onRename={title => renameSubgoal(goal.id, subgoal.id, title)}
            />
            <p className="text-meta text-muted-foreground">
              {t("goals.milestonesCount", {
                completed: subgoal.milestones.filter(step => step.completed).length,
                total: subgoal.milestones.length,
              })}{" "}
              · {progress}%
            </p>
            <GoalProgressBar percent={progress} color={goal.color} />
          </div>
          <Button
            type="button"
            variant="ghost"
            className="size-10 shrink-0"
            aria-expanded={expanded}
            aria-label={t(expanded ? "goals.collapseSubgoal" : "goals.expandSubgoal") + " · " + subgoal.title}
            onClick={() =>
              setOpen(previous => {
                const next = new Set(previous)
                if (next.has(subgoal.id)) next.delete(subgoal.id)
                else next.add(subgoal.id)
                return next
              })
            }
          >
            <ChevronDown size={16} className={expanded ? "rotate-180" : undefined} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={offline}
            className="size-10 shrink-0"
            aria-label={t("goals.actions") + " · " + subgoal.title}
            onClick={() => onMenu({ kind: "subgoal", item: subgoal })}
          >
            <Ellipsis size={17} />
          </Button>
        </div>
        {expanded && (
          <div className="mb-2 ml-6 mr-2 space-y-2 border-l border-border pl-1.5">
            <PointerSortList onMove={(from, to) => reorderMilestones(goal.id, from, to, subgoal.id)}>
              {subgoal.milestones.map(milestone => renderStep(milestone, subgoal.id))}
            </PointerSortList>
            {subgoal.milestones.length === 0 && (
              <p className="pl-2 text-meta text-muted-foreground">{t("goals.noMilestonesYet")}</p>
            )}
            {adding === subgoal.id && !offline ? (
              <InlineAdd
                label={t("goals.addMilestonePlaceholder")}
                onCancel={cancelAdd}
                onAdd={title => {
                  addMilestone(goal.id, title, subgoal.id)
                  cancelAdd()
                }}
              />
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                disabled={offline}
                onClick={() => setAdding(subgoal.id)}
              >
                <Plus size={16} /> {t("goals.step")}
              </Button>
            )}
          </div>
        )}
      </div>
    )
  }

  const addingAtTop = adding === "step" || adding === "subgoal"
  return (
    <>
      {addingAtTop && !offline ? (
        <InlineAdd
          label={t(adding === "step" ? "goals.addMilestonePlaceholder" : "goals.addSubgoalPlaceholder")}
          onCancel={cancelAdd}
          onAdd={title => {
            if (adding === "step") addMilestone(goal.id, title)
            else addSubgoal(goal.id, title)
            cancelAdd()
          }}
        />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={offline}
            onClick={() => setAdding("step")}
          >
            <Plus size={16} /> {t("goals.step")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={offline}
            onClick={() => setAdding("subgoal")}
          >
            <Plus size={16} /> {t("goals.subgoal")}
          </Button>
        </div>
      )}
      {items.length > 0 ? (
        <PointerSortList
          className="rounded-xl border border-border bg-card"
          onMove={(from, to) => reorderGoalItems(goal.id, from, to)}
        >
          {items.map(entry => (entry.kind === "step" ? renderStep(entry.item) : renderSubgoal(entry.item)))}
        </PointerSortList>
      ) : (
        <p className="rounded-xl border border-dashed border-border bg-card p-5 text-center text-sm text-muted-foreground">
          {t("goals.emptyTree")}
        </p>
      )}
    </>
  )
}
