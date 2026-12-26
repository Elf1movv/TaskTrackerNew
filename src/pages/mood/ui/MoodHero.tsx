import { useState } from "react"
import { factorLabel, ratingLabel, type MoodEntry } from "@/entities/mood"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { RatingPicker } from "@/shared/ui/rating-face"
import "./mood-hero.css"

const washes = ["#f5dfe8", "#f8e6d6", "#e5e9f4", "#dbefef", "#d0eee4"]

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
            d="M5 5h2v1h2v2h4V6h2V5h2v13h-4v-2H9v2H5z M16 14h3v-2h1v-2h2v4h-1v1h-2v1h-3z"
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

export function MoodHero({
  entry,
  date,
  disabled,
  onPick,
}: {
  entry?: MoodEntry
  date: string
  disabled: boolean
  onPick: (score: number) => void
}) {
  const { language } = useLanguage()
  const ru = language === "ru"
  const score = entry?.score ?? 3
  return (
    <section
      className="mood-hero"
      style={{ backgroundImage: `linear-gradient(112deg,transparent 25%,${washes[score - 1]}99)` }}
    >
      <div className="min-w-0 space-y-3">
        <div className="text-sm text-muted-foreground">
          {entry ? date : ru ? "Первая отметка" : "First check-in"}
        </div>
        <h2 className="text-3xl font-semibold tracking-tight">
          {entry ? (
            <>
              {ratingLabel(score, language)} <span className="text-lg text-muted-foreground">{score}/5</span>
            </>
          ) : ru ? (
            "Как вы сейчас?"
          ) : (
            "How are you feeling?"
          )}
        </h2>
        {entry?.comment && <p className="line-clamp-2 whitespace-pre-wrap wrap-anywhere">{entry.comment}</p>}
        {!!entry?.factors.length && (
          <div className="flex flex-wrap gap-1">
            {entry.factors.map(f => (
              <span className="rounded-full bg-muted px-3 py-1 text-xs" key={f}>
                {factorLabel(f, language)}
              </span>
            ))}
          </div>
        )}
        <div className="max-w-72">
          <RatingPicker
            label={
              entry
                ? ru
                  ? "Как вы сейчас?"
                  : "How are you feeling?"
                : ru
                  ? "Выберите оценку"
                  : "Choose a rating"
            }
            disabled={disabled}
            value={null}
            onChange={v => {
              if (v) onPick(v)
            }}
          />
        </div>
      </div>
      <Mip score={score} />
    </section>
  )
}
