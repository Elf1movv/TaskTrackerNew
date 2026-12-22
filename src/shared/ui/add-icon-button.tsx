import { Plus } from "lucide-react"
import { Button } from "./button"

export function AddIconButton({ label, onClick, expanded, compact = false }: {
  label: string
  onClick: () => void
  expanded?: boolean
  compact?: boolean
}) {
  return (
    <Button type="button" variant="ghost" size="icon" onClick={onClick}
      aria-label={label} aria-expanded={expanded}
      className={"ml-auto size-11 shrink-0 rounded-full bg-primary-soft text-primary hover:bg-primary/15" +
        (compact ? " bg-clip-content p-1.5" : "")}>
      <Plus size={16} />
    </Button>
  )
}
