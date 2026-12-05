import type { ReactNode } from "react"
import { useLocation } from "react-router"

export function RouteAppearance({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <div key={pathname} className="route-appearance">
      {children}
    </div>
  )
}
