import { readPlannerWindow } from "./plannerWindow.js"
import { dayString } from "../validation/dateTime.js"
import { Prisma, type Task } from "@prisma/client"
import { z } from "zod"
import { db } from "../db.js"

export const taskWindowQuery = z.object({
  view: z.enum(["current", "history", "calendar", "matrix", "planner"]),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  archive: z.coerce.number().int().min(1).max(1000000).optional(),
  search: z.string().trim().max(512).optional(),
  dates: z.literal("1").optional(),
  through: dayString.optional(),
  target: z.string().max(512).optional(),
  category: z.string().optional(),
  linked: z.literal("1").optional(),
  focus: z.string().uuid().optional(),
  activeRevision: z.string().max(64).optional(),
  zone: z
    .string()
    .max(80)
    .refine(value => {
      try {
        return !/^[+-]/.test(value) && !!new Intl.DateTimeFormat("en", { timeZone: value })
      } catch {
        return false
      }
    })
    .default("UTC"),
})

type Bucket = { category: string; day: string | null; count: number }

// Keep the page, the active list and the remaining counters on a single snapshot.
// A task present in the UI is counted locally, even during an optimistic toggle.
export function readTaskWindow(userId: string, query: z.infer<typeof taskWindowQuery>, reuseActive: boolean) {
  return db.$transaction(
    async tx => {
      const { view, page, category, zone, focus } = query
      const planner = view === "planner" ? await readPlannerWindow(tx, userId, query) : null
      const history =
        view === "history"
          ? await tx.$queryRaw<Pick<Task, "id">[]>`
      SELECT id FROM (
        SELECT id, COALESCE("completedAt", "updatedAt") AS stamp FROM "Task"
        WHERE "userId" = ${userId} AND completed
        ${category === undefined ? Prisma.empty : Prisma.sql`AND category = ${category}`}
        ${
          query.linked
            ? Prisma.sql`
          UNION ALL
          SELECT g.id || ':' || (entry->>'id') AS id,
            COALESCE((entry->>'completedAt')::timestamptz AT TIME ZONE 'UTC', g."updatedAt") AS stamp
          FROM "Goal" g
          CROSS JOIN LATERAL jsonb_array_elements(g.milestones || g.subgoals) AS entry
          WHERE g."userId" = ${userId}
          ${category === undefined ? Prisma.empty : Prisma.sql`AND g.category = ${category}`}
          AND (entry->>'completed' = 'true' OR (
            jsonb_array_length(entry->'milestones') > 0 AND NOT EXISTS (
              SELECT 1 FROM jsonb_array_elements(entry->'milestones') AS child
              WHERE child->>'completed' IS DISTINCT FROM 'true'
            )
          ))`
            : Prisma.empty
        }
      ) AS history_rows ORDER BY stamp DESC, id ASC
      LIMIT 10 OFFSET ${(page - 1) * 10}
    `
          : []
      const pageIds = planner?.pageIds ?? history.map(task => task.id)
      const include = focus ? [...pageIds, focus] : pageIds
      const items =
        planner?.items ??
        (await tx.task.findMany({
          where: {
            userId,
            OR: [
              ...(reuseActive ? [] : [{ completed: false }]),
              { id: { in: include } },
              ...(view === "calendar" ? [{ dueDate: { not: null } }] : []),
              ...(view === "matrix" ? [{ completed: true }] : []),
            ],
          },
          orderBy: [{ order: "asc" }, { id: "asc" }],
        }))
      // Only the last week needs daily resolution. Older rows count toward
      // category totals without sending their descriptions, titles or IDs.
      const omitted =
        view === "matrix"
          ? []
          : await tx.$queryRaw<Bucket[]>`
      SELECT category, CASE WHEN "completedAt" >= (now() AT TIME ZONE 'UTC') - interval '9 days'
        THEN to_char(("completedAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zone}, 'YYYY-MM-DD')
        ELSE NULL END AS day, count(*)::int AS count
      FROM "Task" WHERE "userId" = ${userId} AND completed
        ${view === "calendar" ? Prisma.sql`AND "dueDate" IS NULL` : Prisma.empty}
        ${include.length ? Prisma.sql`AND id NOT IN (${Prisma.join(include)})` : Prisma.empty}
      GROUP BY 1, 2
    `
      return { items, omitted, pageIds, planner: planner?.planner }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  )
}
