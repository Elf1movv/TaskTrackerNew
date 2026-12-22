import { Link, useNavigate } from "react-router"
import { Smile } from "lucide-react"
import { type useMood, ratingLabel } from "@/entities/mood"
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
    <section className={desktop ? "rounded-xl border border-card-border bg-card p-4 shadow-card" : "p-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link className="flex items-center gap-2 font-semibold text-primary" to="/mood">
          {desktop && <Smile size={18} />}
          {desktop ? t("nav.mood") : ru ? "История настроения" : "Mood history"} ›
        </Link>
        {last && (
          <span className="text-sm text-muted-foreground">
            {ratingLabel(last.score, language)} ·{" "}
            {new Date(last.recordedAt).toLocaleTimeString(language, {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: last.timeZone,
            })}
          </span>
        )}
      </div>
      {offline ? <OfflineNotice>{mood.error}</OfflineNotice> : mood.error && (
        <p role="alert" className="mt-2 text-sm">
          {mood.error}
        </p>
      )}
      {mood.loading && <p>{ru ? "Загрузка…" : "Loading…"}</p>}
      {mood.loaded && !offline && (
        <div className="mt-2 max-w-sm">
          <RatingPicker
            value={null}
            label={ru ? "Как вы сейчас?" : "How are you feeling?"}
            onChange={score => {
              if (score) navigate("/mood", { state: { score } })
            }}
          />
        </div>
      )}
    </section>
  )
}
