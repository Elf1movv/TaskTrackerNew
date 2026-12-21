import { useState } from "react"
import { Download, ExternalLink, Share, SquarePlus } from "lucide-react"
import { useLanguage } from "@/shared/lib/i18n"
import { chromeIntentUrl, usePwaInstall } from "@/shared/lib/pwa"
import { Button } from "@/shared/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog"

export function InstallAppButton({ onDone }: { onDone: () => void }) {
  const { t } = useLanguage()
  const { mode, promptInstall } = usePwaInstall()
  const [help, setHelp] = useState(false)
  if (!mode) return null

  async function install() {
    if (mode === "prompt" && await promptInstall()) onDone()
    else setHelp(true)
  }

  return (
    <>
      <Button variant="outline" className="w-full justify-center" onClick={() => void install()}>
        <Download size={14} />
        {t("settings.installApp")}
      </Button>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t(mode === "ios" ? "pwa.ios.title" : "settings.installApp")}</DialogTitle>
            <DialogDescription>
              {mode === "ios" ? t("pwa.ios.description")
                : mode === "chrome" ? t("pwa.chrome.hint")
                : mode === "android" ? t("pwa.android.help") : t("pwa.desktop.help")}
            </DialogDescription>
          </DialogHeader>
          {mode === "ios" && (
            <ol className="flex flex-col gap-3">
              <Step number={1} icon={<Share size={16} />} text={t("pwa.ios.step1")} />
              <Step number={2} icon={<SquarePlus size={16} />} text={t("pwa.ios.step2")} />
            </ol>
          )}
          {mode === "chrome" && (
            <Button asChild variant="outline" className="w-full justify-center">
              <a href={chromeIntentUrl()}>
                <ExternalLink size={14} />
                {t("pwa.chrome.open")}
              </a>
            </Button>
          )}
          <DialogFooter>
            <Button onClick={() => setHelp(false)}>{t("pwa.ios.done")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function Step({ number, icon, text }: { number: number; icon: React.ReactNode; text: string }) {
  return (
    <li className="flex items-center gap-3 rounded-lg border border-border bg-sunken px-3 py-2.5">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary text-meta font-bold">
        {number}
      </span>
      <span className="text-sm flex-1">{text}</span>
      <span className="text-muted-foreground shrink-0">{icon}</span>
    </li>
  )
}
