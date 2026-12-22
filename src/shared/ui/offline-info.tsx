import type { ReactNode } from "react"
import { Info } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { Popover, PopoverContent, PopoverTrigger } from "./popover"

export function OfflineInfo({ children }: { children: ReactNode }) {
  const { t } = useLanguage()
  return (
    <Popover>
      <PopoverTrigger type="button" className="inline-flex size-10 shrink-0 items-center justify-center rounded-full"
        aria-label={t("offline.details")}>
        <Info size={17} aria-hidden />
      </PopoverTrigger>
      <PopoverContent collisionPadding={12} className="max-w-[calc(100vw-2rem)] max-h-[60dvh] overflow-auto text-sm break-words">
        {children}
      </PopoverContent>
    </Popover>
  )
}

export function OfflineNotice({ children }: { children: ReactNode }) {
  const { t } = useLanguage()
  return (
    <div role="status" className="flex min-w-0 max-w-full items-center text-sm text-muted-foreground">
      <span className="min-w-0 break-words">{t("offline.needNetwork")}</span>
      <OfflineInfo>{children}</OfflineInfo>
    </div>
  )
}
