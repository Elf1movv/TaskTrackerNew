import { useOutletContext, useSearchParams } from "react-router"
import { EnablePushCard } from "@/features/notifications/push"
import { useSession } from "@/shared/lib/auth"
import { WelcomeBackGreeting } from "@/widgets/onboarding"
import { useIsMobile } from "@/shared/ui/use-mobile"
import { TodayProvider } from "../connectors"
import { DesktopToday } from "./DesktopToday"
import { MobileToday } from "./MobileToday"

function TodayPageContent() {
  const { data: session } = useSession()
  const mobile = useIsMobile()
  const outlet = useOutletContext<{ userId?: string; spotlightHabitId?: string } | null>()
  const [searchParams, setSearchParams] = useSearchParams()
  const isWelcomeBack = searchParams.get("welcomeBack") === "1"

  // The first-run walkthrough is no longer tied to "?firstLogin=1" (it's
  // opened by the account's onboarding status, see widgets/onboarding);
  // the param is still cleaned up so it doesn't linger in the address bar.
  function clearGreetingParam() {
    setSearchParams(
      prev => {
        const next = new URLSearchParams(prev)
        next.delete("firstLogin")
        next.delete("welcomeBack")
        return next
      },
      { replace: true },
    )
  }

  const userId = outlet?.userId ?? session?.user.id
  const pushOffer = session && <EnablePushCard userId={session.user.id} />
  return (
    <>
      {mobile ? (
        <MobileToday key={userId} userId={userId} spotlightHabitId={outlet?.spotlightHabitId}>
          {pushOffer}
        </MobileToday>
      ) : (
        <DesktopToday key={userId} userId={userId}>
          {pushOffer}
        </DesktopToday>
      )}
      {isWelcomeBack && <WelcomeBackGreeting onDone={clearGreetingParam} />}
    </>
  )
}

export function TodayPage() {
  return (
    <TodayProvider>
      <TodayPageContent />
    </TodayProvider>
  )
}
