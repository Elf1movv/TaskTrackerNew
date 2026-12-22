import { useEffect, useRef, useState } from "react"
import { ChevronLeft, CircleAlert, Ellipsis, Pencil, Plus, Target, Trash2, WifiOff } from "lucide-react"
import { toast } from "sonner"
import { GoalForm } from "@/features/goal-form"
import { AddToMatrixButton } from "@/entities/matrix"
import { GoalProgressBar, ProgressRing, useGoals } from "@/entities/goal"
import { formatDateKey } from "@/shared/lib/date"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { OfflineInfo } from "@/shared/ui/offline-info"
import { Button } from "@/shared/ui/button"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import { Sheet, SheetContent, SheetTitle } from "@/shared/ui/sheet"
import { PointerSortHandle, PointerSortList, sortRowClass } from "@/shared/ui/pointer-sort-list"
import { MobileGoalTree, type GoalTreeTarget } from "./components/MobileGoalTree"
import type { GoalListItem } from "./GoalList"

type Surface =
  | { kind: "form"; goal?: GoalListItem }
  | { kind: "goal-menu"; goal: GoalListItem }
  | { kind: "tree-menu"; target: GoalTreeTarget; goalId: string }
  | { kind: "delete-goal"; goal: GoalListItem }
  | { kind: "delete-subgoal"; target: Extract<GoalTreeTarget, { kind: "subgoal" }>; goalId: string }

const bottomConfirmation =
  "top-auto bottom-0 left-0 max-w-none sm:max-w-none translate-x-0 translate-y-0 rounded-t-2xl rounded-b-none pb-[max(1.25rem,env(safe-area-inset-bottom))] data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 [&_[data-slot=alert-dialog-header]]:text-left [&_[data-slot=alert-dialog-footer]]:grid [&_[data-slot=alert-dialog-footer]]:grid-cols-2"

function GoalListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" data-goals-loading className="space-y-2">
      <div aria-hidden="true" className="divide-y divide-border rounded-xl border border-border bg-card">
        {[1, 2, 3, 4].map(key => (
          <div className="space-y-2 p-4" key={key}>
            <div className="h-2 w-3/4 rounded-full bg-fill" />
            <div className="h-2 w-1/3 rounded-full bg-fill" />
            <div className="h-1 w-full rounded-full bg-fill" />
          </div>
        ))}
      </div>
      <p className="text-meta text-muted-foreground">{label}</p>
    </div>
  )
}

export function MobileGoals({
  goals,
  goalId,
  onOpen,
  onBack,
}: {
  goals: GoalListItem[]
  goalId: string | null
  onOpen: (id: string) => void
  onBack: () => void
}) {
  const { t } = useLanguage()
  const {
    isLoaded,
    isSynced,
    hasSnapshot,
    loadFailed,
    refresh,
    reorderGoals,
    deleteGoal,
    deleteMilestone,
    deleteSubgoal,
  } = useGoals()
  const offline = useIsOffline()
  const wasOffline = useRef(offline)
  const [surface, setSurface] = useState<Surface | null>(null)
  const [saving, setSaving] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [editing, setEditing] = useState<{ goalId: string; itemId: string } | null>(null)
  const [deleting, setDeleting] = useState<GoalListItem | null>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const sheetTitleRef = useRef<HTMLHeadingElement>(null)
  const goal = goals.find(item => item.id === goalId) ?? (deleting?.id === goalId ? deleting : null)
  const todayKey = formatDateKey(new Date())
  const locked = offline || Boolean(deleting)
  const loading =
    retrying || (!offline && (!isLoaded || (Boolean(goalId) && !goal && !isSynced && !loadFailed)))

  useEffect(() => {
    if (wasOffline.current && !offline && loadFailed) void refresh().catch(() => undefined)
    wasOffline.current = offline
  }, [offline, loadFailed, refresh])

  useEffect(() => {
    if (goalId) titleRef.current?.focus({ preventScroll: true })
  }, [goalId])

  async function retry() {
    setRetrying(true)
    try {
      await refresh()
    } catch {
      // The collection records the error and keeps the last saved copy.
    } finally {
      setRetrying(false)
    }
  }

  function closeSurface() {
    if (!saving) setSurface(null)
  }

  async function confirmGoalDeletion(item: GoalListItem) {
    setDeleting(item)
    const saved = await deleteGoal(item.id)
    if (saved) {
      toast.success(t("goals.deleted"))
      if (goalId === item.id) onBack()
    }
    setDeleting(null)
  }

  function renderGoalRow(item: GoalListItem) {
    const completed = item.progress === 100
    const overdue = !completed && Boolean(item.targetDate && item.targetDate < todayKey)
    return (
      <div
        key={item.id}
        data-goal-id={item.id}
        data-sort-row={item.id}
        data-sort-title={item.title}
        className={sortRowClass + " flex min-w-0 items-center gap-1 border-b border-border last:border-b-0"}
      >
        <PointerSortHandle label={t("goals.reorderGoal") + " · " + item.title} disabled={locked} />
        <button
          type="button"
          className="min-w-0 flex-1 space-y-1 py-3 text-left"
          onClick={() => onOpen(item.id)}
        >
          <span className="flex items-start gap-1.5 text-sm font-bold">
            <span
              className="mt-1.5 size-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">{item.title}</span>
          </span>
          <span className="flex flex-wrap gap-x-1.5 text-meta text-muted-foreground">
            <span className={overdue ? "text-destructive" : undefined}>
              {item.dueLabel ?? t("goalForm.noTargetDate")}
              {overdue && " · " + t("goals.overdue")}
            </span>
            <span className="tabular-nums">
              · {item.progress}%{completed && " · " + t("goals.completed")}
            </span>
          </span>
          <GoalProgressBar percent={item.progress} color={item.color} />
        </button>
        <Button
          type="button"
          variant="ghost"
          className="size-11 shrink-0"
          disabled={locked}
          aria-label={t("goals.actions") + " · " + item.title}
          onClick={() => setSurface({ kind: "goal-menu", goal: item })}
        >
          <Ellipsis size={18} />
        </Button>
      </div>
    )
  }

  function renderList() {
    if (goals.length > 0) {
      return (
        <>
          {loadFailed && !offline && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg bg-fill p-2 text-sm"
            >
              <span>{t("goals.loadFailed")}</span>
              <Button variant="ghost" disabled={retrying} onClick={retry}>
                {t(retrying ? "offline.checking" : "offline.retry")}
              </Button>
            </div>
          )}
          <PointerSortList className="rounded-xl border border-border bg-card" onMove={reorderGoals}>
            {goals.map(renderGoalRow)}
          </PointerSortList>
        </>
      )
    }
    if (loading) return <GoalListSkeleton label={t("goals.loading")} />
    if ((offline && !hasSnapshot) || (loadFailed && !offline)) return renderLoadError()
    return (
      <div className="grid justify-items-center gap-3 rounded-xl border border-border bg-card px-4 py-8 text-center">
        <Target size={23} className="text-primary" aria-hidden="true" />
        <p className="font-bold">{t("goals.noGoalsYet")}</p>
        <p className="text-sm text-muted-foreground">{t("goals.emptyHint")}</p>
        <Button
          type="button"
          className="min-h-11"
          disabled={locked}
          onClick={() => setSurface({ kind: "form" })}
        >
          <Plus size={16} /> {t("goals.addGoal")}
        </Button>
      </div>
    )
  }

  function renderLoadError() {
    return (
      <div
        role="status"
        className="grid justify-items-center gap-3 rounded-xl border border-border bg-card px-4 py-8 text-center"
      >
        {offline ? <WifiOff size={23} aria-hidden="true" /> : <CircleAlert size={23} aria-hidden="true" />}
        <p className="font-bold">{t(offline ? "goals.notAvailableOffline" : "goals.loadFailed")}</p>
        {offline && <OfflineInfo>{t("goals.offlineHint")}</OfflineInfo>}
        <Button type="button" variant="outline" className="min-h-11" disabled={retrying} onClick={retry}>
          {t(retrying ? "offline.checking" : "offline.retry")}
        </Button>
      </div>
    )
  }

  function renderDetail() {
    if (!goal) {
      if (loading) return <GoalListSkeleton label={t("goals.loading")} />
      if (offline || loadFailed) return renderLoadError()
      return (
        <div className="grid justify-items-center gap-3 rounded-xl border border-border bg-card px-4 py-8 text-center">
          <CircleAlert size={23} aria-hidden="true" />
          <p className="font-bold">{t("goals.notFound")}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={onBack}>
            {t("goals.backToList")}
          </Button>
        </div>
      )
    }
    const overdue = goal.progress < 100 && Boolean(goal.targetDate && goal.targetDate < todayKey)
    return (
      <>
        <section
          className="space-y-2.5 rounded-xl border border-border bg-card p-3"
          aria-busy={Boolean(deleting)}
        >
          <div className="flex items-center justify-between gap-2">
            <h1
              ref={titleRef}
              tabIndex={-1}
              className="min-w-0 text-lg font-bold leading-snug [overflow-wrap:anywhere]"
            >
              {goal.title}
            </h1>
            <ProgressRing progress={goal.progress} color={goal.color} />
          </div>
          {goal.description && (
            <p className="whitespace-pre-wrap text-sm text-muted-foreground [overflow-wrap:anywhere]">
              {goal.description}
            </p>
          )}
          <p className="text-meta text-muted-foreground">
            <span className={overdue ? "text-destructive" : undefined}>
              {goal.dueLabel ?? t("goalForm.noTargetDate")}
              {overdue && " · " + t("goals.overdue")}
            </span>
            {" · " +
              t("goals.milestonesCount", {
                completed: goal.milestones.filter(item => item.completed).length,
                total: goal.milestones.length,
              })}
            {goal.subgoals.length > 0 && " · " + t("goals.subgoalsCount", { count: goal.subgoals.length })}
          </p>
          {goal.progress === 100 && (
            <p className="text-sm font-semibold text-primary">✓ {t("goals.completed")}</p>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={locked}
              onClick={() => setSurface({ kind: "form", goal })}
            >
              <Pencil size={15} />
              {t("goals.editAction")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={locked}
              onClick={() => setSurface({ kind: "goal-menu", goal })}
            >
              <Ellipsis size={17} />
              {t("goals.actions")}
            </Button>
          </div>
        </section>
        <MobileGoalTree
          key={goal.id}
          goal={goal}
          offline={locked}
          editingId={editing?.goalId === goal.id ? editing.itemId : null}
          onEdit={itemId => setEditing(itemId ? { goalId: goal.id, itemId } : null)}
          onMenu={target => setSurface({ kind: "tree-menu", target, goalId: goal.id })}
        />
      </>
    )
  }

  const sheet =
    surface && (surface.kind === "form" || surface.kind === "goal-menu" || surface.kind === "tree-menu")
      ? surface
      : null
  const confirm =
    surface && (surface.kind === "delete-goal" || surface.kind === "delete-subgoal") ? surface : null

  return (
    <div data-mobile-goals={goalId ? "detail" : "list"} className="mx-auto max-w-lg space-y-3 px-3 py-3">
      <div className="flex min-h-11 items-center justify-between gap-2">
        {goalId ? (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 px-1 text-muted-foreground"
            onClick={onBack}
          >
            <ChevronLeft size={17} />
            {t("goals.title")}
          </Button>
        ) : (
          <h1 className="text-page-sm">{t("goals.title")}</h1>
        )}
        <Button
          type="button"
          className="min-h-11"
          disabled={locked}
          onClick={() => setSurface({ kind: "form" })}
        >
          <Plus size={17} />
          {t("goals.shortAdd")}
        </Button>
      </div>
      {goalId ? renderDetail() : renderList()}
      <Sheet
        open={sheet !== null}
        onOpenChange={open => {
          if (!open) closeSurface()
        }}
      >
        {sheet && (
          <SheetContent
            side="center"
            aria-describedby={undefined}
            onOpenAutoFocus={event => {
              event.preventDefault()
              sheetTitleRef.current?.focus()
            }}
            className="mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] data-[state=open]:duration-200 data-[state=closed]:duration-150 motion-reduce:animate-none"
          >
            <SheetTitle ref={sheetTitleRef} tabIndex={-1} className="pr-8 text-lg [overflow-wrap:anywhere]">
              {sheet.kind === "form"
                ? t(sheet.goal ? "goals.edit" : "goals.new")
                : sheet.kind === "goal-menu"
                  ? sheet.goal.title
                  : sheet.target.item.title}
            </SheetTitle>
            {sheet.kind === "form" ? (
              <GoalForm
                key={sheet.goal?.id ?? "new"}
                mobile
                goal={sheet.goal}
                onSavingChange={setSaving}
                onDone={() => setSurface(null)}
              />
            ) : sheet.kind === "goal-menu" ? (
              <div className="grid gap-1">
                <Button
                  type="button"
                  disabled={locked}
                  variant="ghost"
                  className="min-h-11 justify-start"
                  onClick={() => setSurface({ kind: "form", goal: sheet.goal })}
                >
                  <Pencil size={16} />
                  {t("goals.editAction")}
                </Button>
                <AddToMatrixButton
                  kind="goal"
                  id={sheet.goal.id}
                  completed={sheet.goal.progress >= 100}
                  mobile
                  disabled={locked}
                />
                <Button
                  type="button"
                  disabled={locked}
                  variant="ghost"
                  className="min-h-11 justify-start text-destructive"
                  onClick={() => setSurface({ kind: "delete-goal", goal: sheet.goal })}
                >
                  <Trash2 size={16} />
                  {t("goals.delete")}
                </Button>
              </div>
            ) : (
              <div className="grid gap-1">
                <Button
                  type="button"
                  disabled={locked}
                  variant="ghost"
                  className="min-h-11 justify-start"
                  onClick={() => {
                    setSurface(null)
                    setEditing({ goalId: sheet.goalId, itemId: sheet.target.item.id })
                  }}
                >
                  <Pencil size={16} />
                  {t("goals.rename")}
                </Button>
                <Button
                  type="button"
                  disabled={locked}
                  variant="ghost"
                  className="min-h-11 justify-start text-destructive"
                  onClick={() => {
                    if (sheet.target.kind === "subgoal")
                      setSurface({ kind: "delete-subgoal", target: sheet.target, goalId: sheet.goalId })
                    else {
                      deleteMilestone(sheet.goalId, sheet.target.item.id, sheet.target.subgoalId)
                      setSurface(null)
                    }
                  }}
                >
                  <Trash2 size={16} />
                  {t(sheet.target.kind === "step" ? "goals.deleteStep" : "goals.deleteSubgoal")}
                </Button>
              </div>
            )}
          </SheetContent>
        )}
      </Sheet>
      {confirm && (
        <ConfirmAction
          open
          onOpenChange={open => {
            if (!open) setSurface(null)
          }}
          title={t(confirm.kind === "delete-goal" ? "goals.deleteTitle" : "goals.deleteSubgoalTitle")}
          description={t(confirm.kind === "delete-goal" ? "goals.deleteBody" : "goals.deleteSubgoalBody", {
            title: confirm.kind === "delete-goal" ? confirm.goal.title : confirm.target.item.title,
          })}
          contentClassName={bottomConfirmation}
          onConfirm={() => {
            if (confirm.kind === "delete-goal") void confirmGoalDeletion(confirm.goal)
            else deleteSubgoal(confirm.goalId, confirm.target.item.id)
          }}
        />
      )}
    </div>
  )
}
