import { useTracker } from "@/shared/lib/useTracker"

export interface SleepInput {
  startAt: string
  endAt: string | null
  startZone: string
  endZone: string
  kind: "main" | "nap"
  quality: number | null
  comment: string
}

export interface SleepEntry extends SleepInput {
  id: string
  updatedAt: string
  goalMinutes: number | null
}

interface Snapshot {
  entries: SleepEntry[]
  goalMinutes: number | null
}

export function useSleep(today?: string) {
  const { snapshot, write, ...state } = useTracker<Snapshot>("sleep", today)
  return {
    ...state,
    today,
    entries: snapshot?.entries ?? [],
    goalMinutes: snapshot?.goalMinutes ?? null,
    create: (input: SleepInput) => write("POST", "", { ...input, id: crypto.randomUUID() }),
    update: (entry: SleepEntry, patch: SleepInput) =>
      write("PATCH", "/" + entry.id, { patch, expectedUpdatedAt: entry.updatedAt }),
    remove: (entry: SleepEntry) => write("DELETE", "/" + entry.id, { expectedUpdatedAt: entry.updatedAt }),
    setGoal: (goalMinutes: number | null) => write("PUT", "/goal", { goalMinutes }),
  }
}
