import { useEffect, useState } from "react"
import { toast } from "sonner"
import {
  authClient,
  changePassword,
  MAX_PASSWORD_LENGTH,
  meetsPasswordRequirements,
  translateAuthError,
  useGoogleEnabled,
} from "@/shared/lib/auth"
import { useLanguage } from "@/shared/lib/i18n"
import { Button } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { Label } from "@/shared/ui/label"
import { PasswordInput } from "@/shared/ui/password-input"
import { PasswordRequirementsHint } from "@/shared/ui/password-requirements-hint"

export function AccountSection({ email }: { email: string }) {
  const { t } = useLanguage()
  const [isChanging, setIsChanging] = useState(false)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const enabled = useGoogleEnabled()
  const [methods, setMethods] = useState<{ email: string; googleId?: string; password: boolean }>()
  const [confirming, setConfirming] = useState(false)
  const googleId = methods?.email === email ? methods.googleId : undefined
  const passwordless = methods?.email === email && !methods.password

  useEffect(() => {
    let active = true
    authClient.listAccounts().then(({ data }) => {
      if (active && data?.length) {
        setMethods({ email, googleId: data.find(a => a.providerId === "google")?.id,
          password: data.some(a => a.providerId === "credential") })
      }
    }).catch(() => { /* Keep the existing form available when offline. */ })
    return () => { active = false }
  }, [email])

  function resetForm() {
    setConfirming(false)
    setIsChanging(false)
    setCurrentPassword("")
    setNewPassword("")
    setRevokeOtherSessions(false)
  }

  async function changeGoogle() {
    if (!currentPassword || isSubmitting) return
    setIsSubmitting(true)
    try {
      const { data, error } = await authClient.$fetch<{ url?: string }, { code?: string }>(
        googleId ? "/unlink-account" : "/link-social", {
          method: "POST",
          body: googleId ? { accountId: googleId, password: currentPassword } : {
            provider: "google", password: currentPassword, disableRedirect: true,
            callbackURL: "/today?googleLink=return", errorCallbackURL: "/today?googleLink=error",
          },
        })
      if (error) {
        toast.error(error.code === "INVALID_PASSWORD" ? t("auth.error.wrongCurrentPassword")
          : error.code === "SESSION_NOT_FRESH" ? t("settings.google.relogin") : t("settings.google.failed"))
      } else if (googleId) {
        setMethods({ email, password: true })
        resetForm()
        toast.success(t("settings.google.removed"))
      } else if (data?.url) {
        window.location.assign(data.url)
      } else toast.error(t("settings.google.failed"))
    } catch {
      toast.error(t("settings.google.failed"))
    } finally {
      setCurrentPassword("")
      setIsSubmitting(false)
    }
  }

  async function handleSubmit() {
    if (!currentPassword || !meetsPasswordRequirements(newPassword)) return
    setIsSubmitting(true)
    const { error } = await changePassword({ currentPassword, newPassword, revokeOtherSessions })
    setIsSubmitting(false)
    if (error) {
      toast.error(translateAuthError(error, t, "auth.error.generic"))
      return
    }
    toast.success(t("settings.account.success"))
    resetForm()
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-muted overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="size-9 shrink-0 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-bold">
            {email.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-xs text-muted-foreground">{t("settings.account.email")}</div>
            <div className="text-sm font-semibold truncate">{email}</div>
          </div>
        </div>
        <div className="border-t border-border px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-muted-foreground">{t("settings.account.password")}</div>
            {passwordless
              ? <div className="text-sm">{t("settings.account.googleOnly")}</div>
              : <div className="text-sm tracking-widest">••••••••</div>}
          </div>
          {passwordless ? (
            <Button size="sm" variant="ghost" asChild>
              <a href="/forgot-password">{t("settings.account.setPassword")}</a>
            </Button>
          ) : !isChanging && !confirming && (
            <Button size="sm" variant="ghost" onClick={() => setIsChanging(true)}>
              {t("settings.account.changePassword")}
            </Button>
          )}
        </div>
        {methods?.email === email && (googleId || enabled) && (
          <div className="border-t border-border px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold">Google</div>
              <p className="text-xs text-muted-foreground">{t(passwordless ? "settings.google.only"
                : googleId ? "settings.google.linked" : "settings.google.hint")}</p>
            </div>
            {!passwordless && !isChanging && !confirming && (
              <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
                {t(googleId ? "settings.google.unlink" : "settings.google.link")}
              </Button>
            )}
          </div>
        )}
      </div>

      {(isChanging || confirming) && !passwordless && (
        <div className="space-y-3">
          {confirming && <p className="text-sm">{t(googleId ? "settings.google.confirmRemove" : "settings.google.confirmLink")}</p>}
          <div className="space-y-2">
            <Label htmlFor="settings-current-password">{t("settings.account.currentPassword")}</Label>
            <PasswordInput
              id="settings-current-password"
              autoComplete="current-password"
              autoFocus
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
            />
          </div>
          {!confirming && (
            <>
              <div className="space-y-2">
                <Label htmlFor="settings-new-password">{t("settings.account.newPassword")}</Label>
                <PasswordInput
                  id="settings-new-password"
                  maxLength={MAX_PASSWORD_LENGTH}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                />
                <PasswordRequirementsHint password={newPassword} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={revokeOtherSessions}
                  onCheckedChange={checked => setRevokeOtherSessions(checked === true)}
                />
                {t("settings.account.revokeOtherSessions")}
              </label>
            </>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              onClick={confirming ? changeGoogle : handleSubmit}
              disabled={isSubmitting || !currentPassword || (!confirming && !meetsPasswordRequirements(newPassword))}
            >
              {t(confirming ? (googleId ? "settings.google.unlink" : "settings.google.link") : "common.save")}
            </Button>
            <Button size="sm" variant="outline" className="flex-1" disabled={isSubmitting} onClick={resetForm}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
