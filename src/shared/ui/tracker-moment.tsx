import { format } from "date-fns"
import { useLanguage } from "@/shared/lib/i18n"
import { DatePickerField, TimePickerField } from "./schedule-picker"

export function TrackerMoment({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const [date, time] = value.split("T")
  const { t } = useLanguage()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-2">
        <DatePickerField
          label={label + " · " + t("calendar.entryDate")}
          value={date}
          maxDate={format(new Date(), "yyyy-MM-dd")}
          onChange={next => {
            if (next) onChange(next + "T" + time)
          }}
        />
        <TimePickerField
          label={label + " · " + t("calendar.entryTime")}
          value={time}
          clearable={false}
          onChange={next => {
            if (next) onChange(date + "T" + next)
          }}
        />
      </div>
    </fieldset>
  )
}
