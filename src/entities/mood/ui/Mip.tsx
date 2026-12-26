import { useState } from "react"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import "./mip.css"

export function Mip({ score }: { score: number }) {
  const { language } = useLanguage()
  const [tap, replay] = useState(0)
  return (
    <Button
      type="button"
      variant="ghost"
      className="mood-mip"
      aria-label={language === "ru" ? "Оживить Мипа" : "Animate Mip"}
      onClick={() => replay(n => n + 1)}
    >
      <svg key={score + "-" + tap} viewBox="0 0 240 220" aria-hidden="true" shapeRendering="crispEdges">
        <g transform="scale(10)">
          <path
            fill="#ad9df6"
            stroke="#40396e"
            strokeWidth=".55"
            d="M5 5h2v1h2v2h4V6h2V5h2v9h2v-2h1v-2h2v4h-1v1h-2v1h-2v2h-4v-2H9v2H5z"
          />
          <g fill="#1c3049">
            {[-1, 1].map(s => (
              <path
                key={s}
                transform={`translate(${11 + 3 * s} 11) scale(${s} 1)`}
                d={
                  score === 5
                    ? "M-1.5 0h1v-1h1v1h1v1h-1V0h-1v1h-1z"
                    : score === 1
                      ? "M-1 -1h1v1h2v1h-3z"
                      : score === 2
                        ? "M-1 0h2v2h-2z"
                        : "M-1 -1h2v3h-2z"
                }
              />
            ))}
            <path
              d={
                [
                  "M9 15v-1h1v-1h2v1h1v1h-1v-1h-2v1z",
                  "M10 13h2v1h-2z",
                  "M10 14h2v1h-2z",
                  "M9 13h1v1h2v-1h1v2H9z",
                  "M10 13h2v2h-2z",
                ][score - 1]
              }
            />
          </g>
        </g>
      </svg>
    </Button>
  )
}
