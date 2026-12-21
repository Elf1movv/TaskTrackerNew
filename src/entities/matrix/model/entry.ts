export const kinds = ["task", "goal", "subgoal", "milestone"] as const
export type Kind = (typeof kinds)[number]
export type Ref = { kind: Kind; id: string }
export type Entry = Ref & { zone: number; version: string }
export const key = ({ kind, id }: Ref) => JSON.stringify([kind, id])
