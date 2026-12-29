import { Bell, Compass, LogOut, Palette, Settings, User } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { NotificationsSection } from "@/features/notifications/push"
import { signOut } from "@/shared/lib/auth"
import { useIsOffline } from "@/shared/lib/pwa"
import { clearAllCaches, useCompletions } from "@/shared/lib/storage"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { ConfirmAction } from "@/shared/ui/confirm-action"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/ui/sheet"
import { ToggleGroup, ToggleGroupItem } from "@/shared/ui/toggle-group"
import { AccountSection } from "./components/AccountSection"
import { CalendarSettings } from "./components/CalendarSettings"
import { CalendarDays } from "lucide-react"
import { ActiveSessions } from "./components/ActiveSessions"
import { AppearanceSection } from "./components/AppearanceSection"
import { InstallAppButton } from "./components/InstallAppButton"

type SettingsView = "account" | "appearance" | "notifications" | "integrations"

const TABS = [
  { value: "account", icon: User, label: "settings.account.title" },
  { value: "integrations", icon: CalendarDays, label: "gcal.integrations" },
  { value: "appearance", icon: Palette, label: "settings.menu.appearance" },
  { value: "notifications", icon: Bell, label: "settings.menu.notifications" },
] as const

// One entry point (the gear button, in the top bar of every authenticated
// page — app/layouts/TopBar) for a panel meant to grow — a root menu of sections, each one
// level deep. Reachable on every screen width, so it's also how a mobile
// visitor gets to things the desktop sidebar shows directly (language,
// theme, log out) — the sidebar's own footer no longer duplicates them.
// `onRestartOnboarding` comes from app/layouts/RootLayout, which owns the
// onboarding (a widget can't import another widget).
export function SettingsPanel({
  userId,
  email,
  onRestartOnboarding,
}: {
  userId: string
  email: string
  onRestartOnboarding?: () => void
}) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return params.has("googleLink") || params.has("calendarLink")
  })
  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has("googleLink") && !url.searchParams.has("calendarLink")) return
    if (url.searchParams.get("calendarLink") === "error") toast.error(t("gcal.failure"))
    url.searchParams.delete("calendarLink")
    if (url.searchParams.get("googleLink") === "error") toast.error(t("settings.google.failed"))
    for (const key of ["googleLink", "error", "error_description"]) url.searchParams.delete(key)
    window.history.replaceState(window.history.state, "", url)
  }, [t])
  const [view, setView] = useState<SettingsView>(() => new URLSearchParams(window.location.search).has("calendarLink") ? "integrations" : "account")
  const isOffline = useIsOffline()
  const queue = useCompletions()
  const [logoutIds, setLogoutIds] = useState<string[] | null>(null)
  const pending = !!logoutIds?.length

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={t("settings.open")}
          data-onboarding="settings-gear"
          className="flex size-11 items-center justify-center rounded-full bg-card border border-border shadow-card text-muted-foreground hover:text-foreground transition-colors"
        >
          <Settings size={18} strokeWidth={1.75} />
        </button>
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{t("settings.title")}</SheetTitle>
          <SheetDescription className="sr-only">{t("settings.description")}</SheetDescription>
        </SheetHeader>
        <div className="px-4">
          <ToggleGroup
            type="single"
            variant="outline"
            value={view}
            onValueChange={v => v && setView(v as SettingsView)}
            className="w-full"
          >
            {TABS.map(({ value, icon: Icon, label }) => (
              <ToggleGroupItem
                key={value}
                value={value}
                aria-label={t(label)}
                className={`gap-1.5 transition-[flex] ${view === value ? "flex-[3]" : "flex-1"}`}
              >
                <Icon size={14} />
                {view === value && <span className="truncate">{t(label)}</span>}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="flex-1 overflow-y-auto px-4">
            {view === "account" && (
              <>
                <AccountSection email={email} />
                <ActiveSessions key={userId} userId={userId} offline={isOffline} />
              </>
            )}
            {view === "integrations" && <CalendarSettings />}
          {view === "appearance" && <AppearanceSection />}
          {view === "notifications" && <NotificationsSection />}
        </div>
        <div className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] mt-auto flex flex-col gap-2">
          <InstallAppButton onDone={() => setOpen(false)} />
          {onRestartOnboarding && (
            <Button
              variant="outline"
              className="w-full justify-center"
              onClick={() => {
                setOpen(false)
                onRestartOnboarding()
              }}
            >
              <Compass size={14} />
              {t("settings.restartOnboarding")}
            </Button>
          )}
          {/* Asks first: a stray tap used to log out at once (owner, 2026-11-15).
              Without a network log out can't reach the server, and wiping the
              saved data silently would surprise — so it waits (2026-11-18). */}
          {isOffline ? (
            <Button
              variant="outline"
              className="w-full justify-center"
              disabled
              title={t("offline.logoutUnavailable")}
            >
              <LogOut size={14} />
              {t("offline.logoutUnavailable")}
            </Button>
          ) : (
            <ConfirmAction
              open={logoutIds !== null}
              onOpenChange={open => setLogoutIds(open ? queue?.rows.map(row => row.operationId) ?? [] : null)}
              title={t("settings.logoutConfirmTitle")}
              description={t(pending ? "offline.logoutPending" : "settings.logoutConfirmBody")}
              confirmLabel={t(pending ? "offline.logoutDelete" : "settings.logoutConfirm")}
              onConfirm={async () => {
                // Forget the data kept on the phone, then log out (2026-11-18).
                if (queue && !(await queue.prepareLogout(logoutIds ?? []))) return
                clearAllCaches()
                await signOut()
              }}
            >
              <Button
                variant="outline"
                className="w-full justify-center text-muted-foreground hover:text-destructive"
              >
                <LogOut size={14} />
                {t("sidebar.logout")}
              </Button>
            </ConfirmAction>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
