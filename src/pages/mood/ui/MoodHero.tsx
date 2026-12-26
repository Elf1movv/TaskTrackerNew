import { factorLabel, ratingLabel, type MoodEntry, Mip, moodWash } from "@/entities/mood"
import { useLanguage } from "@/shared/lib/i18n"
import { RatingPicker } from "@/shared/ui/rating-face"
import "./mood-hero.css"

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
    <section className="mood-hero" style={moodWash(entry?.score)}>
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
