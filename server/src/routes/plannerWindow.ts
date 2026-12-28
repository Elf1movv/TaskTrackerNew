import { Prisma } from "@prisma/client"
import type { z } from "zod"
import type { taskWindowQuery } from "./taskWindow.js"

type Page = {
  total: number
  completed: number
  page: number
  historyPage: number
  activeIds: string[]
  pageIds: string[]
  focusId: string | null
  entries: { goalId: string; entry: Prisma.JsonObject }[]
  dueCount: number
  categoryCounts: { category: string; count: number }[]
  openCount: number
}
export async function readPlannerWindow(
  tx: Prisma.TransactionClient,
  userId: string,
  q: z.infer<typeof taskWindowQuery>,
) {
  const [page] = await tx.$queryRaw<Page[]>`
 WITH candidates AS (
 SELECT id,category,title,description,"dueDate"::text AS due,completed,
 COALESCE("completedAt","updatedAt") AS stamp,0 source,"order" AS rank,NULL::text AS parent,
 NULL::text AS goal,NULL::jsonb AS entry,0::bigint AS position
 FROM "Task" WHERE "userId"=${userId}
 UNION ALL
 SELECT g.id||':'||(e->>'id'),g.category,e->>'title',e->>'description',e->>'dueDate',
 COALESCE((e->>'completed')::boolean,false) OR
 (COALESCE(jsonb_array_length(e->'milestones'),0)>0 AND NOT EXISTS (
 SELECT 1 FROM jsonb_array_elements(e->'milestones') c WHERE c->>'completed' IS DISTINCT FROM 'true')),
 COALESCE((e->>'completedAt')::timestamptz AT TIME ZONE 'UTC',g."updatedAt"),1,g."order",g.id,g.title,e,
 COALESCE((e->>'order')::bigint,ord-1)
 FROM "Goal" g CROSS JOIN LATERAL jsonb_array_elements(g.milestones || g.subgoals) WITH ORDINALITY AS rows(e,ord)
 WHERE g."userId"=${userId}
 ), filtered AS (
 SELECT * FROM candidates WHERE true
 ${q.category === undefined ? Prisma.empty : Prisma.sql`AND category=${q.category}`}
 ${q.through ? Prisma.sql`AND NOT completed AND due<=${q.through}` : Prisma.empty}
 ), active AS (
 SELECT id,row_number() OVER (ORDER BY ${q.dates ? Prisma.sql`due NULLS LAST,` : Prisma.empty}
 source,CASE WHEN source=0 THEN due END NULLS LAST,rank,parent,position,id) AS n
 FROM filtered WHERE NOT completed
 ${q.search ? Prisma.sql`AND strpos(lower(concat_ws(' ',title,description,goal)),lower(${q.search}::text))>0` : Prisma.empty}
 ), counts AS (
 SELECT (SELECT count(*)::int FROM active) AS total,
 (SELECT count(*)::int FROM filtered WHERE completed) AS completed,
 (SELECT count(*)::int FROM candidates WHERE NOT completed AND due<=to_char((now() AT TIME ZONE ${q.zone})::date+1,'YYYY-MM-DD')) AS "dueCount",
 COALESCE((SELECT jsonb_agg(stats) FROM (SELECT category,count(*)::int AS count FROM candidates WHERE source=0 GROUP BY category) AS stats),'[]'::jsonb) AS "categoryCounts",
 (SELECT count(*)::int FROM candidates WHERE NOT completed) AS "openCount"
 ), bounds AS (
 SELECT *,COALESCE((SELECT ((n-1)/8+1)::int FROM active WHERE id=${q.target ?? null}),least(${q.page}::int,greatest(1,(total+7)/8))) AS page,
 least(${q.archive ?? 1}::int,greatest(1,(completed+9)/10)) AS "historyPage" FROM counts
 ), selection AS (
 SELECT *,ARRAY(SELECT id FROM active WHERE n>(page-1)*8 AND n<=page*8 ORDER BY n) AS "activeIds",
 ${q.archive ? Prisma.sql`ARRAY(SELECT id FROM filtered WHERE completed ORDER BY stamp DESC,id LIMIT 10 OFFSET ("historyPage"-1)*10)` : Prisma.sql`ARRAY[]::text[]`} AS "pageIds",
 (SELECT id FROM filtered WHERE completed AND id=${q.target ?? null}) AS "focusId" FROM bounds
 )
 SELECT *,COALESCE((SELECT jsonb_agg(jsonb_build_object('goalId',parent,'entry',entry) ORDER BY position,id)
 FROM candidates WHERE parent IS NOT NULL AND (id=ANY("activeIds") OR id=ANY("pageIds") OR id="focusId")),'[]'::jsonb) AS entries FROM selection
 `
  const { entries, pageIds, ...meta } = page
  const ids = [...meta.activeIds, ...pageIds, ...(q.focus ? [q.focus] : [])].filter(id => !id.includes(":"))
  const items = await tx.task.findMany({
    where: { userId, id: { in: ids } },
    orderBy: [{ order: "asc" }, { id: "asc" }],
  })
  const catalog = await tx.goal.findMany({
    where: { userId },
    select: {
      id: true,
      title: true,
      category: true,
      color: true,
      updatedAt: true,
      progress: true,
      targetDate: true,
    },
    orderBy: [{ order: "asc" }, { id: "asc" }],
  })
  const goals = catalog.map(g => {
    const rows = entries.filter(r => r.goalId === g.id).map(r => r.entry)
    return {
      ...g,
      description: "",
      milestones: rows.filter(r => !r.milestones),
      subgoals: rows.filter(r => r.milestones),
    }
  })
  return { items, pageIds, planner: { ...meta, goals } }
}
