import { useSearchParams } from "react-router"
export type DayMode = "overview" | "focus" | "timeline"
export function useDayMode() {
  const [params, setParams] = useSearchParams()
  const value = params.get("view")
  const mode: DayMode = value === "focus" || value === "timeline" ? value : "overview"
  return [
    mode,
    (next: DayMode) =>
      setParams(
        old => {
          const p = new URLSearchParams(old)
          if (next === "overview") p.delete("view")
          else p.set("view", next)
          return p
        },
        { replace: true },
      ),
  ] as const
}
