import { useState } from "react"
import { Mail } from "lucide-react"
import { Link, useSearchParams } from "react-router"
import { authClient, useGoogleEnabled } from "@/shared/lib/auth"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"

const choice = "grid grid-cols-[24px_minmax(0,1fr)_24px] w-full min-h-14 h-auto rounded-2xl bg-sunken hover:bg-muted text-base sm:text-[17px] font-bold tracking-tight whitespace-normal text-center has-[>svg]:px-4"

export function GoogleSignIn() {
  const { t } = useLanguage()
  const [params] = useSearchParams()
  const enabled = useGoogleEnabled()
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const callbackError = params.get("google") === "1" && params.get("error")
  const emailParams = new URLSearchParams({ method: "email" })
  const next = params.get("next")
  if (next?.startsWith("/calendar?")) emailParams.set("next", next)

  async function start() {
    setPending(true)
    setFailed(false)
    try {
      const { error } = await authClient.signIn.social({
        provider: "google",
        callbackURL: next?.startsWith("/calendar?") ? next : "/today?welcomeBack=1",
        newUserCallbackURL: "/today?firstLogin=1",
        errorCallbackURL: "/login?google=1",
        fetchOptions: { signal: AbortSignal.timeout(10000) },
      })
      if (error) setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      {enabled && (
        <Button type="button" variant="ghost" className={choice}
          disabled={pending} aria-busy={pending} onClick={start}>
          <svg aria-hidden="true" className="size-6" viewBox="0 0 48 48">
            <path fill="#4285F4" d="M45.6 24.5q0-2.4-.4-4.5H24v8.7h12.1q-.8 4.2-4.5 6.8v5.7h7.3q6.7-6.2 6.7-16.7" />
            <path fill="#34A853" d="M24 46.5q9 0 14.9-5.3l-7.3-5.7Q28.7 37.6 24 37.6a13.6 13.6 0 0 1-12.8-9.4H3.7V34A22.5 22.5 0 0 0 24 46.5" />
            <path fill="#FBBC05" d="M11.2 28.2a13.6 13.6 0 0 1 0-8.4V14H3.7a22.5 22.5 0 0 0 0 20z" />
            <path fill="#EA4335" d="M24 10.4q5.3 0 9.4 3.7l6.5-6.4A22.5 22.5 0 0 0 3.7 14l7.5 5.8A13.6 13.6 0 0 1 24 10.4" />
          </svg>
          <span>{t("auth.google.continue")}</span>
        </Button>
      )}
      <Button asChild variant="ghost" className={choice}>
        <Link to={{ pathname: "/login", search: emailParams.toString() }}>
          <Mail aria-hidden="true" className="size-6" /><span>{t("auth.email")}</span>
        </Link>
      </Button>
      {(failed || callbackError) && (
        <p role="alert" className="text-sm text-destructive">
          {t(!failed && callbackError === "account_not_linked" ? "auth.google.existing" : "auth.google.failed")}
        </p>
      )}
    </>
  )
}
