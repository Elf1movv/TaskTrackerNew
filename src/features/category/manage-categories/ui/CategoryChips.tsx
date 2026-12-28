import { useState } from "react"
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react"
import { useCategories, type Category } from "@/entities/category"
import { useTasks } from "@/entities/task"
import { PALETTE_COLORS } from "@/shared/lib/colors"
import { useDragReorder } from "@/shared/lib/dnd"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import { Input } from "@/shared/ui/input"
import { CategorySettingsPopover } from "./CategorySettingsPopover"

const ALL = "all"

// The category block of the Tasks page (audit Д4 + Л4): filter chips plus
// full management — add, rename, recolor (the colored dot), delete (×, with
// the task count) and drag a chip to a new place. Categories belong to tasks
// only since 2026-11-12 (owner decision; goals had them from iteration 3).
// `value` is the selected filter: "all" or a category name.
export function CategoryChips({
  value,
  onChange,
  manageOnly = false,
  desktopManager = false,
  onDeleted,
}: {
  value: string
  onChange: (value: string) => void
  manageOnly?: boolean
  desktopManager?: boolean
  onDeleted?: (id: string) => void
}) {
  const { categories, addCategory, deleteCategory, reorderCategories } = useCategories()
  const { tasks, omittedCount, summary } = useTasks()
  const { t } = useLanguage()
  const [isAdding, setIsAdding] = useState(false)
  const [newName, setNewName] = useState("")
  const [newColor, setNewColor] = useState(PALETTE_COLORS[0])
  const [pendingDelete, setPendingDelete] = useState<Category | null>(null)

  function create() {
    const name = newName.trim()
    if (!name || (desktopManager && categories.some(category => category.name === name))) return
    addCategory(name, newColor)
    setNewName("")
    setNewColor(PALETTE_COLORS[0])
    setIsAdding(false)
  }

  const taskCount = pendingDelete
    ? summary?.planner
      ? (summary.planner.categoryCounts?.find(c => c.category === pendingDelete.name)?.count ?? 0)
      : tasks.filter(task => task.category === pendingDelete.name).length + (omittedCount?.(pendingDelete.name) ?? 0)
    : 0

  async function confirmDelete() {
    if (!pendingDelete) return
    const { id, name } = pendingDelete
    setPendingDelete(null)
    const saved = await deleteCategory(id)
    if (saved) onDeleted?.(id)
    if (value === name) onChange(ALL)
    // The server deletes the category's tasks; the repository's
    // invalidateRelated reloads the tasks afterwards.
  }

  const chipClass = (selected: boolean) =>
    `h-8 rounded-full text-meta font-semibold transition ${
      selected
        ? "bg-primary text-primary-foreground border border-primary"
        : "border border-border bg-card text-foreground"
    }`

  return (
    <>
      <div className={manageOnly ? "grid gap-2" : "flex gap-2 mb-6 flex-wrap items-center"}>
        {!manageOnly && (
          <button
            type="button"
            aria-pressed={value === ALL}
            onClick={() => onChange(ALL)}
            className={`${chipClass(value === ALL)} px-3.5`}
          >
            {t("tasks.categoryAll")}
          </button>
        )}
        {categories.map((category, index) => (
          <CategoryChip
            key={category.id}
            category={category}
            selected={value === category.name}
            className={
              manageOnly
                ? "min-h-12 rounded-lg border border-border bg-card"
                : chipClass(value === category.name)
            }
            manageOnly={manageOnly}
            desktopManager={desktopManager}
            moveUp={index > 0 ? () => reorderCategories(category.id, categories[index - 1].id) : undefined}
            moveDown={
              index + 1 < categories.length
                ? () => reorderCategories(category.id, categories[index + 1].id)
                : undefined
            }
            onSelect={() => onChange(category.name)}
            onRenamed={name => value === category.name && onChange(name)}
            onDelete={() => setPendingDelete(category)}
          />
        ))}
        {isAdding ? (
          <div
            className={
              manageOnly
                ? "grid gap-2 rounded-lg border border-border bg-card p-2"
                : "flex items-center gap-2 h-10 pl-2 pr-1.5 rounded-full bg-card border border-primary/25 shadow-card"
            }
          >
            <Input
              autoFocus
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter") create()
                if (e.key === "Escape") setIsAdding(false)
              }}
              placeholder={t("taskForm.newCategoryPlaceholder")}
              maxLength={desktopManager ? 100 : undefined}
              className="border-0 shadow-none focus-visible:ring-0 text-sm h-8 w-32 px-2"
            />
            <div className={manageOnly ? "grid grid-cols-6 gap-1" : "flex gap-1 flex-wrap max-w-32"}>
              {PALETTE_COLORS.map(color => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewColor(color)}
                  aria-label={`Color ${color}`}
                  aria-pressed={newColor === color}
                  className={manageOnly ? "size-8 rounded-full" : "w-4 h-4 rounded-full transition-transform"}
                  style={{
                    backgroundColor: color,
                    outline: newColor === color ? "2px solid var(--foreground)" : "none",
                    outlineOffset: 2,
                  }}
                />
              ))}
            </div>
            {desktopManager && categories.some(category => category.name === newName.trim()) && (
              <p role="alert" className="text-meta text-destructive">
                {t("tasks.categoryNameTaken")}
              </p>
            )}
            <Button type="button" className="text-meta font-bold h-8 px-3 rounded-full" onClick={create}>
              {t("common.add")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="text-meta font-semibold h-8 px-2.5 rounded-full"
              onClick={() => setIsAdding(false)}
            >
              {t("common.cancel")}
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className={
              (manageOnly ? "h-11" : "h-8") +
              " px-3 rounded-full border border-dashed border-border-strong text-meta font-semibold text-muted-foreground hover:text-foreground transition flex items-center gap-1.5"
            }
          >
            <Plus size={14} />
            {t("tasks.addCategory")}
          </button>
        )}
      </div>

      <ConfirmAction
        open={!!pendingDelete}
        onOpenChange={open => !open && setPendingDelete(null)}
        title={taskCount > 0 ? t("tasks.deleteCategoryTitleWithTasks") : t("tasks.deleteCategoryTitle")}
        description={
          taskCount > 0
            ? t("tasks.deleteCategoryBodyWithTasks", { name: pendingDelete?.name ?? "", count: taskCount })
            : t("tasks.deleteCategoryBody", { name: pendingDelete?.name ?? "" })
        }
        onConfirm={confirmDelete}
      />
    </>
  )
}

// One draggable category chip: the dot opens rename/color, the name selects
// the filter, the × (on hover) asks to delete it.
function CategoryChip({
  category,
  selected,
  className,
  onSelect,
  onRenamed,
  onDelete,
  manageOnly,
  desktopManager,
  moveUp,
  moveDown,
}: {
  category: Category
  selected: boolean
  className: string
  onSelect: () => void
  onRenamed: (name: string) => void
  onDelete: () => void
  manageOnly: boolean
  desktopManager: boolean
  moveUp?: () => void
  moveDown?: () => void
}) {
  const { t } = useLanguage()
  const { categories, updateCategory, reorderCategories } = useCategories()
  const { ref, isDragging } = useDragReorder<HTMLDivElement>({
    type: "category-chip",
    id: category.id,
    onHoverMove: reorderCategories,
  })
  return (
    <div
      ref={ref}
      data-category-chip={category.id}
      className={`relative group flex items-center gap-2 pl-3.5 cursor-grab active:cursor-grabbing ${desktopManager ? "pr-2" : "pr-7"} ${className}`}
      style={{ opacity: isDragging ? 0.4 : 1 }}
    >
      <CategorySettingsPopover
        category={category}
        categories={categories}
        largeTrigger={manageOnly}
        onColor={color => updateCategory(category.id, { color })}
        onRename={name => {
          updateCategory(category.id, { name })
          onRenamed(name)
        }}
      />
      {manageOnly ? (
        <span
          className={`min-w-0 text-sm font-semibold [overflow-wrap:anywhere] ${desktopManager ? "flex-1" : "pr-7"}`}
        >
          {category.name}
        </span>
      ) : (
        <button type="button" aria-pressed={selected} onClick={onSelect}>
          {category.name}
        </button>
      )}
      {desktopManager && (
        <span className="flex shrink-0">
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            disabled={!moveUp}
            onClick={moveUp}
            aria-label={t("tasks.categoryMoveUp", { name: category.name })}
          >
            <ArrowUp size={15} />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-8"
            disabled={!moveDown}
            onClick={moveDown}
            aria-label={t("tasks.categoryMoveDown", { name: category.name })}
          >
            <ArrowDown size={15} />
          </Button>
        </span>
      )}
      <button
        type="button"
        onClick={onDelete}
        aria-label={
          desktopManager
            ? t("tasks.categoryDelete", { name: category.name })
            : `Delete category ${category.name}`
        }
        className={
          "rounded-full border border-border bg-card shadow-card flex shrink-0 items-center justify-center text-muted-foreground hover:text-destructive transition " +
          (desktopManager
            ? "size-8"
            : `absolute right-1.5 top-1/2 -translate-y-1/2 ${manageOnly ? "size-9" : "size-5 opacity-0 group-hover:opacity-100"}`)
        }
      >
        <X size={9} strokeWidth={3.5} />
      </button>
    </div>
  )
}
