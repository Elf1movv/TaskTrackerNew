import { Toggle } from "./toggle"
import "./planner.css"
export function ViewToggle({
  active,
  toggle,
  label,
}: {
  active: boolean
  toggle: () => void
  label: string
}) {
  return (
    <Toggle size="sm" variant="outline" className="view30" pressed={active} onPressedChange={toggle}>
      {label}
    </Toggle>
  )
}
