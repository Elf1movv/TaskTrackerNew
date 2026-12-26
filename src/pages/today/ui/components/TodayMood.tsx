import { Link, useNavigate } from "react-router"
import { ChevronRight, Smile } from "lucide-react"
import { Mip, moodWash, type useMood, ratingLabel } from "@/entities/mood"
import { useLanguage } from "@/shared/lib/i18n"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { useIsOffline } from "@/shared/lib/pwa"
import { RatingPicker } from "@/shared/ui/rating-face"

export function TodayMood({ mood, desktop }: { mood: ReturnType<typeof useMood>; desktop?: boolean }) {
  const { language, t } = useLanguage()
  const ru = language === "ru"
  const navigate = useNavigate()
  const offline = useIsOffline()
  const last = mood.entries[0]
  return (
    <section
      style={moodWash(last?.score)}
      className={
        "today-mood rounded-2xl border border-card-border bg-card shadow-card " +
        (desktop ? "p-4" : "mx-2 mb-2 p-3")
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link className="flex items-center gap-2 font-semibold" to="/mood">
          {desktop && <Smile size={18} />}
          {desktop ? t("nav.mood") : ru ? "История настроения" : "Mood history"} <ChevronRight size={16} />
        </Link>
        {last && (
          <time dateTime={last.recordedAt} className="text-sm text-muted-foreground">
            {new Date(last.recordedAt).toLocaleTimeString(language, {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: last.timeZone,
            })}
          </time>
        )}
      </div>
      {mood.loaded && (last || !offline) && (
        <div className="flex items-center justify-between gap-2">
          <strong className="text-xl font-semibold tracking-tight sm:text-2xl">
            {last ? (
              <>
                {ratingLabel(last.score, language)}{" "}
                <small className="text-sm font-medium">{last.score}/5</small>
              </>
            ) : ru ? (
              "Как вы сейчас?"
            ) : (
              "How are you feeling?"
            )}
          </strong>
          <Mip score={last?.score ?? 3} />
        </div>
      )}
      {offline ? (
        <OfflineNotice>{mood.error}</OfflineNotice>
      ) : (
        mood.error && (
          <p role="alert" className="mt-2 text-sm">
            {mood.error}
          </p>
        )
      )}
      {mood.loading && <p>{ru ? "Загрузка…" : "Loading…"}</p>}
      {mood.loaded && !offline && (
        <div className="max-w-sm [&_fieldset>div]:mt-1 [&_fieldset>div]:rounded-xl [&_fieldset>div]:bg-white/45 [&_fieldset>div]:px-1">
          <RatingPicker
            value={null}
            label={
              last
                ? ru
                  ? "Как вы сейчас?"
                  : "How are you feeling?"
                : ru
                  ? "Выберите оценку"
                  : "Choose a rating"
            }
            onChange={score => {
              if (score) navigate("/mood", { state: { score } })
            }}
          />
        </div>
      )}
    </section>
  )
}
