import { Angry, Frown, Laugh, Meh, Smile } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "./button"

const faces = [Angry, Frown, Meh, Smile, Laugh]

export function RatingFace({ value }: { value: number }) {
  const Icon = faces[value - 1]
  return <Icon className="inline-block size-5 align-middle" strokeWidth={1.75} aria-hidden />
}

export function RatingPicker({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string
  value: number | null
  onChange: (value: number | null) => void
  disabled?: boolean
}) {
  const { language } = useLanguage()
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex justify-between gap-1">
        {faces.map((_, i) => (
          <Button
            key={i}
            type="button"
            variant={value === i + 1 ? "default" : "ghost"}
            size="icon"
            className="h-11 min-w-0 flex-1 max-w-12 shrink"
            aria-label={(language === "ru" ? "Оценка " : "Rating ") + (i + 1) + "/5"}
            aria-pressed={value === i + 1}
            onClick={() => onChange(value === i + 1 ? null : i + 1)}
          >
            <RatingFace value={i + 1} />
          </Button>
        ))}
      </div>
    </fieldset>
  )
}
