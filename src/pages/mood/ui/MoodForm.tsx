import { InfoPopover } from "@/shared/ui/offline-info"
import { moodWash } from "./moodWash"
import { useRef, useState, type FormEvent } from "react"
import { format } from "date-fns"
import {
  type MoodEntry,
  type MoodFactor,
  type MoodInput,
  factorLabel,
  moodFactors,
  ratingLabel,
} from "@/entities/mood"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { RatingPicker } from "@/shared/ui/rating-face"
import { Textarea } from "@/shared/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group"
import { TrackerMoment } from "@/shared/ui/tracker-moment"

const localTime = (date: Date) => format(date, "yyyy-MM-dd'T'HH:mm")

interface Props {
  entry?: MoodEntry
  quick?: boolean
  initialScore?: unknown
  disabled: boolean
  onSave: (draft: MoodInput) => Promise<boolean>
}

export function MoodForm({ entry, quick, initialScore, disabled, onSave }: Props) {
  const { language } = useLanguage()
  const ru = language === "ru"
  const [score, setScore] = useState<number | null>(
    () =>
      entry?.score ??
      (typeof initialScore === "number" &&
      Number.isInteger(initialScore) &&
      initialScore >= 1 &&
      initialScore <= 5
        ? initialScore
        : null),
  )
  const [factors, setFactors] = useState<MoodFactor[]>(entry?.factors ?? [])
  const [comment, setComment] = useState(entry?.comment ?? "")
  const [moment, setMoment] = useState<string | null>(() =>
    entry ? localTime(new Date(entry.recordedAt)) : null,
  )
  const [invalidTime, setInvalidTime] = useState(false)
  const [details, expand] = useState(!quick)
  const [saved, setSaved] = useState(false)
  const pendingAt = useRef<Date | null>(null)
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const factorTitle = ru ? "Что связано с настроением?" : "What relates to your mood?"

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!score || disabled) return
    // An unchanged local minute retains its original instant, including DST offsets and seconds.
    const unchanged = entry && localTime(new Date(entry.recordedAt)) === moment
    // Retry the same "now" after an uncertain network result so the API can reuse its ID.
    const at = unchanged
      ? new Date(entry.recordedAt)
      : moment === null
        ? (pendingAt.current ?? new Date())
        : new Date(moment)
    if (
      !Number.isFinite(at.getTime()) ||
      at.getTime() > Date.now() ||
      (moment !== null && localTime(at) !== moment)
    ) {
      setInvalidTime(true)
      return
    }
    setSaved(false)
    if (moment === null) pendingAt.current = at
    const ok = await onSave({
      recordedAt: at.toISOString(),
      timeZone: unchanged ? entry.timeZone : zone,
      score,
      factors,
      comment: comment.trim(),
    })
    if (ok && !entry) {
      pendingAt.current = null
      setScore(null)
      setFactors([])
      setComment("")
      setMoment(null)
      setSaved(true)
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset
        className={
          entry || quick
            ? "min-w-0 space-y-4"
            : "grid min-w-0 grid-cols-1 items-center gap-4 lg:grid-cols-[1fr_2fr_auto]"
        }
        disabled={disabled}
      >
        <div
          style={entry || quick ? moodWash(score) : undefined}
          className={entry || quick ? "space-y-2 rounded-xl p-3" : "contents"}
        >
          <div>
            {!entry && !quick && <h2>{ru ? "Как вы сейчас?" : "How are you feeling?"}</h2>}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {score
                ? ratingLabel(score, language) + " · " + score + "/5"
                : saved
                  ? ru
                    ? "Отметка добавлена"
                    : "Mood saved"
                  : ru
                    ? "Выберите оценку"
                    : "Choose a rating"}
            </p>
          </div>
          <div className="min-w-0">
            <RatingPicker value={score} onChange={setScore} label={ru ? "Настроение" : "Mood"} />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>1 · {ratingLabel(1, language)}</span>
              <span>{ratingLabel(5, language)} · 5</span>
            </div>
          </div>
        </div>
        {!details && (
          <Button
            type="button"
            className="w-full whitespace-normal"
            variant="outline"
            onClick={() => expand(true)}
          >
            {ru ? "Факторы, время и комментарий" : "Factors, time and comment"}
          </Button>
        )}
        {details && (
          <>
            <div className="col-span-full space-y-2">
              <div className="flex items-center">
                <strong className="text-sm">{factorTitle}</strong>
                <InfoPopover label={ru ? "Как выбрать факторы" : "Choosing factors"}>
                  {ru ? "Можно выбрать несколько или пропустить" : "Choose any or skip"}
                </InfoPopover>
              </div>
              <ToggleGroup
                aria-label={factorTitle}
                type="multiple"
                variant="outline"
                value={factors}
                onValueChange={values => setFactors(moodFactors.filter(f => values.includes(f)))}
                className="flex-wrap"
              >
                {moodFactors.map(f => (
                  <ToggleGroupItem
                    key={f}
                    value={f}
                    className="flex-none px-3 data-[state=on]:bg-primary-soft data-[state=on]:text-primary data-[state=on]:border-primary"
                  >
                    {factorLabel(f, language)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            {!entry && (
              <label className="col-span-full flex items-center gap-2 text-sm">
                <Checkbox
                  checked={moment !== null}
                  onCheckedChange={v => {
                    setMoment(v === true ? localTime(new Date()) : null)
                    setInvalidTime(false)
                  }}
                />
                {ru ? "Указать другое время" : "Choose a different time"}
              </label>
            )}
            {moment !== null && (
              <div className="col-span-full">
                <TrackerMoment
                  value={moment}
                  onChange={v => {
                    setMoment(v)
                    setInvalidTime(false)
                  }}
                  label={(ru ? "Дата и время" : "Date and time") + " · " + zone}
                />
              </div>
            )}
            {invalidTime && (
              <p role="alert" className="col-span-full text-destructive">
                {ru
                  ? "Проверьте дату и время. Нельзя выбрать будущее."
                  : "Check the date and time. Future entries are unavailable."}
              </p>
            )}
            <Textarea
              className="col-span-full"
              rows={2}
              maxLength={2000}
              aria-label={ru ? "Комментарий" : "Comment"}
              placeholder={ru ? "Комментарий (необязательно)" : "Comment (optional)"}
              value={comment}
              onChange={e => setComment(e.target.value)}
            />
          </>
        )}
        <Button
          className={entry || quick ? "w-full" : "w-full lg:col-start-3 lg:row-start-1"}
          type="submit"
          disabled={!score}
        >
          {entry ? (ru ? "Сохранить" : "Save") : ru ? "Добавить отметку" : "Add mood"}
        </Button>
      </fieldset>
    </form>
  )
}
