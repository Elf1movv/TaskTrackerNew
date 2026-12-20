import { useState } from "react"
import { Ellipsis } from "lucide-react"
import { NavLink, useLocation } from "react-router"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/shared/ui/sheet"
import { useLanguage } from "@/shared/lib/i18n"
import { groups, quickItems } from "../model/navItems"

export function MobileNav() {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const more = !quickItems.some(({ path }) => pathname === path || pathname.startsWith(path + "/"))

  return (
    // On an iPhone without a Home button the installed app reaches the rounded
    // corners and the home-indicator bar (owner report, 2026-11-15). The full
    // inset (34px) made the bar too tall — the labels only need to clear the
    // thin indicator line itself, so the bar adds the inset minus 20px.
    // Nothing anywhere else (the inset is 0).
    <div className="md:hidden fixed bottom-0 left-0 right-0 bg-card border-t border-border flex z-50 pb-[max(0px,calc(env(safe-area-inset-bottom)-20px))]">
      {quickItems.map(({ path, labelKey, Icon }) => (
        <NavLink
          key={path}
          to={path}
          className={({ isActive }) =>
            `flex-1 flex flex-col items-center gap-1 py-3 transition-colors ${
              isActive ? "text-primary" : "text-muted-foreground"
            }`
          }
        >
          <Icon size={18} />
          <span className="tabular-nums text-caption">{t(labelKey)}</span>
        </NavLink>
      ))}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          className={`flex flex-1 flex-col items-center gap-1 py-3 ${more ? "text-primary" : "text-muted-foreground"}`}
        >
          <Ellipsis size={18} />
          <span className="text-caption">{t("nav.more")}</span>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="max-h-[85dvh] overflow-y-auto rounded-t-2xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader>
            <SheetTitle>{t("nav.sections")}</SheetTitle>
          </SheetHeader>
          {groups.map(group => (
            <div key={group.label}>
              <div className="px-3 py-1 text-meta text-muted-foreground">{t(group.label)}</div>
              {group.items.map(({ path, labelKey, Icon }) => (
                <NavLink
                  key={path}
                  to={path}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    "flex min-h-12 items-center gap-3 rounded-lg px-3 " +
                    (isActive ? "bg-primary-soft font-semibold text-primary" : "")
                  }
                >
                  <Icon size={18} />
                  {t(labelKey)}
                </NavLink>
              ))}
            </div>
          ))}
        </SheetContent>
      </Sheet>
    </div>
  )
}
