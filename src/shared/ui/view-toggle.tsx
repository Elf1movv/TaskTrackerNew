import { useState } from "react"
export function useViewMode(key: string) {
  const [active, set] = useState(() => {
    try {
      return localStorage.getItem(key) === "1"
    } catch {
      return false
    }
  })
  return [
    active,
    () => {
      set(!active)
      try {
        localStorage.setItem(key, active ? "0" : "1")
      } catch {
        /* session only */
      }
    },
  ] as const
}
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
    <button
      role="switch"
      aria-checked={active}
      onClick={toggle}
      className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold"
    >
      {label}
      <span className={"rounded-full w-9 p-0.5 " + (active ? "bg-primary" : "bg-muted-foreground")}>
        <span className={"block rounded-full size-4 bg-background " + (active ? "translate-x-4" : "")} />
      </span>
    </button>
  )
}
