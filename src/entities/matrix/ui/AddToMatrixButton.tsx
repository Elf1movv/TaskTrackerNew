import { Grid2X2 } from "lucide-react"
import { useNavigate } from "react-router"
import { useLanguage } from "@/shared/lib/i18n"
import { useIsOffline } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"

interface Props {
  kind: "task" | "goal"
  id: string
  completed: boolean
  mobile?: boolean
  disabled?: boolean
}

export function AddToMatrixButton({ kind, id, completed, mobile, disabled }: Props) {
  const navigate = useNavigate()
  const { language } = useLanguage()
  const offline = useIsOffline()
  if (completed) return null
  const label = language === "ru" ? "Добавить в матрицу" : "Add to matrix"
  return (
    <Button
      type="button"
      size={mobile ? "default" : "icon"}
      variant={mobile && kind === "task" ? "outline" : "ghost"}
      className={
        mobile
          ? kind === "goal"
            ? "min-h-11 justify-start"
            : undefined
          : "size-7 text-muted-foreground hover:bg-fill hover:text-foreground"
      }
      disabled={disabled || offline}
      aria-label={label}
      title={mobile ? undefined : label}
      onClick={event => {
        event.stopPropagation()
        navigate("/matrix", { state: { kind, id } })
      }}
    >
      <Grid2X2 strokeWidth={1.75} aria-hidden />
      {mobile && label}
    </Button>
  )
}
