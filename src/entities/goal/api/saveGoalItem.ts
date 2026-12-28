import { collectionOwner } from "@/shared/lib/storage"
import type { Goal, Milestone, Subgoal } from "../model/goal"

// Partial lists must never go through the full-tree PATCH route.
export async function saveGoalItem(goal: Goal, id: string, item: Milestone | Subgoal | null, create = false) {
  const owner = collectionOwner()
  if (!owner) return false
  const response = await fetch(
    import.meta.env.VITE_API_URL + "/goals/" + encodeURIComponent(goal.id) + "/item",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-Collection-Owner": owner },
      body: JSON.stringify({ id, item, create, expectedUpdatedAt: goal.updatedAt }),
      signal: AbortSignal.timeout(10000),
    },
  )
  return response.status === 204
}
