import type { ReactNode } from "react"
import { ArrowLeft } from "lucide-react"
import { Link } from "react-router"
import { Button } from "@/shared/ui/button"
import { useLanguage } from "@/shared/lib/i18n"
import { BrandMark } from "@/shared/ui/brand-mark"

// Shared shell for every unauthenticated screen (login, register, forgot/
// reset password) — these render outside RootLayout (no sidebar, no
// authenticated data), so they need their own minimal page chrome.
// `icon` defaults to the app's own logo (Login/Register just want that) —
// Forgot/Reset pass their own neutral status icon instead (a locked
// padlock / key square), same icon across both of a page's own states
// (form vs. "check your email"/"invalid link"), only the heading differs.
export function AuthLayout({
  title,
  back,
  icon,
  children,
}: {
  title: string
  back?: string
  icon?: ReactNode
  children: ReactNode
}) {
  const { t } = useLanguage()
  return (
    <div className="min-h-dvh flex items-center justify-center bg-card text-foreground px-5 py-10">
      <div key={title} className="w-full max-w-[372px] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 duration-200">
        {import.meta.env.VITE_APP_ENV === "staging" && (
          <p className="mb-5 rounded-lg bg-primary-soft text-primary px-4 py-2 text-sm text-center">
            {t("app.staging")}
          </p>
        )}
        <div className="relative flex flex-col items-center gap-3.5 mb-8">
          {back && (
            <Button asChild variant="ghost" size="icon" className="absolute left-0 top-2 size-11 rounded-2xl bg-sunken">
              <Link to={back} aria-label={t("auth.back")}><ArrowLeft className="size-6" /></Link>
            </Button>
          )}
          {icon ?? <BrandMark size={64} iconSize={34} radius={18} />}
          <div className="text-center flex flex-col gap-1">
            <div className="text-meta font-semibold text-muted-foreground">MyTracker</div>
            <h1 className="text-[clamp(1.5rem,6vw,1.75rem)] font-bold leading-tight tracking-tight">{title}</h1>
          </div>
        </div>
        <div className="space-y-3.5">
          {children}
        </div>
      </div>
    </div>
  )
}
