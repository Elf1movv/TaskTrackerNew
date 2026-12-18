import { useRef, useState } from "react"
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  NotebookPen,
  Repeat2,
  Search,
  Target as GoalIcon,
} from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { Dialog, DialogContent, DialogTrigger, DialogTitle, DialogDescription } from "@/shared/ui/dialog"
import { ancestors, type Catalog, type Entry } from "./useTargets"
import type { Target } from "./timer"
const icons = { today: NotebookPen, tasks: CircleCheck, habits: Repeat2, goals: GoalIcon }
function Badge({ node }: { node: Entry }) {
  const Icon = icons[node.section]
  return node.color && !node.target ? (
    <span className="mx-2.5 size-3 shrink-0 rounded-full" style={{ backgroundColor: node.color }} />
  ) : (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
      <Icon size={17} aria-hidden />
    </span>
  )
}
function Caption({ node, detail = false }: { node: Entry; detail?: boolean }) {
  return (
    <span className="min-w-0 flex-1 text-left [overflow-wrap:anywhere]">
      {node.title}
      {detail && (
        <span className="block text-xs font-medium text-muted-foreground">
          {ancestors(node)
            .map(n => n.title)
            .join(" › ")}
        </span>
      )}
    </span>
  )
}
export function LinkPicker({
  catalog,
  linked,
  selected,
  recent,
  toggle,
  onPick,
}: {
  catalog: Catalog
  linked: boolean
  selected?: Entry
  recent?: Target[]
  toggle: (value: boolean) => void
  onPick: (value: Target) => void
}) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [path, setPath] = useState<string[]>([])
  const [query, setQuery] = useState("")
  const [back, setBack] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  let current: Entry | undefined
  for (const key of path) {
    const next: Entry | undefined = (current?.children ?? catalog.roots).find(n => n.key === key)
    if (!next) {
      current = undefined
      break
    }
    current = next
  }
  const q = query.trim().toLowerCase()
  const entries = q
    ? catalog.available.filter(n => n.title.toLowerCase().includes(q))
    : (current?.children ?? catalog.roots)
  const last = recent?.map(catalog.find).filter((n): n is Entry => !!n?.available) ?? []
  function move(nodes: string[], reverse = false) {
    setBack(reverse)
    setPath(nodes)
    requestAnimationFrame(() => list.current?.focus({ preventScroll: true }))
    setQuery("")
  }
  function choose(node: Entry) {
    if (!node.target) return
    onPick(node.target)
    setOpen(false)
  }
  function row(node: Entry, detail = false) {
    const deeper = !detail && (!node.target || !!node.children.length)
    return (
      <button
        type="button"
        key={node.key}
        onClick={() => (deeper ? move([...(current ? path : []), node.key]) : node.target && choose(node))}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm font-semibold hover:bg-fill focus-visible:bg-fill"
      >
        <Badge node={node} />
        <Caption node={node} detail={detail} />
        {deeper || !node.target ? (
          <ChevronRight className="shrink-0 text-muted-foreground" size={16} aria-hidden />
        ) : selected?.key === node.key ? (
          <Check size={16} aria-hidden />
        ) : null}
      </button>
    )
  }
  const heading = current?.title ?? t("pomo.choose")
  return (
    <div className="grid min-w-0 gap-2">
      <div className="relative grid grid-cols-2 rounded-xl bg-fill p-1">
        <span
          aria-hidden
          className={
            "absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-card shadow-card motion-safe:transition-transform motion-safe:duration-200 " +
            (linked ? "translate-x-full" : "")
          }
        />
        {[false, true].map(value => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={linked === value}
            className="relative min-h-9 rounded-lg text-sm font-bold text-muted-foreground aria-pressed:text-foreground"
            onClick={() => toggle(value)}
          >
            {t(value ? "pomo.linked" : "pomo.none")}
          </button>
        ))}
      </div>
      {linked && (
        <Dialog
          open={open}
          onOpenChange={v => {
            if (v) move(ancestors(selected).map(n => n.key))
            setOpen(v)
          }}
        >
          <DialogTrigger asChild>
            <button
              type="button"
              className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-card-border bg-fill px-3 py-1.5 text-left text-sm font-semibold motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
            >
              {selected ? (
                <>
                  <Badge node={selected} />
                  <Caption node={selected} detail />
                </>
              ) : (
                <span className="flex-1">{t("pomo.choose")}</span>
              )}
              <ChevronDown size={16} className="shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </DialogTrigger>
          <DialogContent
            onOpenAutoFocus={event => {
              event.preventDefault()
              list.current?.focus()
            }}
            className="flex max-h-[min(530px,calc(var(--vv-height,100dvh)-2rem))] max-w-[min(348px,calc(100%-2rem))] flex-col gap-2 overflow-hidden rounded-xl p-3 sm:max-w-[348px]"
          >
            <div className="flex shrink-0 items-center gap-1 pr-8">
              {(current || query) && (
                <button
                  type="button"
                  aria-label={t("pomo.back")}
                  className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-fill"
                  onClick={() => (query ? setQuery("") : move(path.slice(0, -1), true))}
                >
                  <ArrowLeft size={18} />
                </button>
              )}
              <DialogTitle className="min-w-0 truncate px-1 text-base leading-9" title={heading}>
                {heading}
              </DialogTitle>
            </div>
            <DialogDescription className="sr-only">{t("pomo.search")}</DialogDescription>
            <label className="flex h-11 shrink-0 items-center gap-2 rounded-xl bg-fill px-3 focus-within:ring-2 focus-within:ring-ring">
              <Search size={17} aria-hidden className="shrink-0 text-muted-foreground" />
              <input
                type="search"
                value={query}
                onChange={e => {
                  setQuery(e.target.value)
                  if (list.current) list.current.scrollTop = 0
                }}
                aria-label={t("pomo.search")}
                placeholder={t("pomo.search")}
                className="min-w-0 flex-1 bg-transparent text-base outline-none"
              />
            </label>
            <div
              ref={list}
              key={JSON.stringify(path)}
              tabIndex={-1}
              className={
                "min-h-0 overflow-y-auto overscroll-contain outline-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150 " +
                (back ? "motion-safe:slide-in-from-left-2" : "motion-safe:slide-in-from-right-2")
              }
            >
              {!q && !current && (
                <p className="px-2 py-1 text-xs font-bold text-muted-foreground">{t("pomo.sections")}</p>
              )}
              {!q && current?.target && (
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-sm font-bold text-primary hover:bg-fill"
                  onClick={() => current && choose(current)}
                >
                  <Check size={18} />
                  {t(current.target.subgoalId ? "pomo.selectSub" : "pomo.selectGoal")}
                </button>
              )}
              {entries.map(node => row(node, !!q))}
              {!entries.length && (
                <p className="p-4 text-center text-sm text-muted-foreground">
                  {t(q ? "pomo.noResults" : "pomo.noEntries")}
                </p>
              )}
              {!q && !current && last.length > 0 && (
                <>
                  <p className="mt-2 px-2 py-1 text-xs font-bold text-muted-foreground">{t("pomo.recent")}</p>
                  {last.map(n => row(n, true))}
                </>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
