import { useMemo } from "react"
import { Link } from "react-router"
import { ChevronRight, LayoutGrid } from "lucide-react"
import { useGoals } from "@/entities/goal"
import { useTasks } from "@/entities/task"
import { key, type Entry } from "@/entities/matrix"
import { useLanguage } from "@/shared/lib/i18n"
import { useTracker } from "@/shared/lib/useTracker"
import { useIsOffline } from "@/shared/lib/pwa"
import { OfflineNotice } from "@/shared/ui/offline-info"
import { Button } from "@/shared/ui/button"
import { catalog, groupCards, labels } from "../model/catalog"
import { light } from "../lib/light"
import styles from "./summary.module.css"

export function MatrixSummary({ desktop = false }: { desktop?: boolean }) {
  const { language, t } = useLanguage()
  const ru = language === "ru"
  const { names } = labels(ru)
  const tasks = useTasks(),
    goals = useGoals()
  const { snapshot, error, refresh } = useTracker<{ entries: Entry[] }>("matrix")
  const offline = useIsOffline()
  const failed = tasks.loadFailed || goals.loadFailed
  const ready = !!snapshot && tasks.isLoaded && goals.isLoaded
  const counts = useMemo(() => {
    const entries = new Map(snapshot?.entries.map(e => [key(e), e]))
    return groupCards(entries.size ? catalog(tasks.tasks, goals.goals) : [], entries).map(
      group => group.length,
    )
  }, [snapshot, tasks.tasks, goals.goals])
  return (
    <section className={desktop ? "rounded-2xl border border-card-border bg-card p-4 shadow-card" : "p-3"}>
      {desktop && (
        <Link className="mb-3 inline-flex items-center gap-2 font-semibold text-primary" to="/matrix">
          <LayoutGrid size={18} />
          {t("nav.matrix")}
          <ChevronRight size={16} />
        </Link>
      )}
      {offline ? (
        <OfflineNotice>
          {error ?? (ru ? "Для работы с матрицей нужно подключение" : "A connection is required")}
        </OfflineNotice>
      ) : error || failed ? (
        <div role="alert" className="text-sm">
          {error || (ru ? "Не удалось загрузить дела" : "Could not load items")}{" "}
          <Button
            variant="outline"
            onClick={() => {
              void refresh()
              if (tasks.loadFailed) void tasks.refreshTasks()
              if (goals.loadFailed) void goals.refresh()
            }}
          >
            {ru ? "Обновить" : "Refresh"}
          </Button>
        </div>
      ) : !ready ? (
        <p className="text-sm text-muted-foreground">{ru ? "Загрузка…" : "Loading…"}</p>
      ) : (
        <>
          <div className={styles.grid}>
            {names.slice(0, 4).map((name, i) => (
              <Link
                key={i}
                aria-label={name + " " + counts[i]}
                to="/matrix"
                state={{ matrixZone: i }}
                className={styles.cell}
                data-matrix-zone={i}
                {...light}
              >
                <span>{name}</span>
                <strong>{counts[i]}</strong>
              </Link>
            ))}
          </div>
          <Link
            to="/matrix"
            state={counts.some(Boolean) ? { matrixZone: 4 } : undefined}
            className="mt-2 flex min-h-9 items-center justify-between gap-1 text-sm text-primary"
          >
            {counts.some(Boolean) ? (
              <span>
                {names[4]} · {counts[4]}
              </span>
            ) : (
              <span>{ru ? "Добавить дела" : "Add items"}</span>
            )}
            <span className="inline-flex items-center gap-1">
              {desktop ? null : t("nav.matrix")}
              <ChevronRight size={16} />
            </span>
          </Link>
        </>
      )}
    </section>
  )
}
