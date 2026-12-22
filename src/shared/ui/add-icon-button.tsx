import { Plus } from "lucide-react"
import { Button } from "./button"

export function AddIconButton({ label, onClick, expanded }: {
  label: string
  onClick: () => void
  expanded?: boolean
}) {
  return (
    <Button type="button" variant="ghost" size="icon" onClick={onClick}
      aria-label={label} aria-expanded={expanded}
      className="ml-auto size-11 shrink-0 rounded-full bg-primary-soft text-primary hover:bg-primary/15">
      <Plus size={16} />
    </Button>
  )
}
