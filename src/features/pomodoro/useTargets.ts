import { useEffect, useMemo, useState } from "react"
import { useCategories } from "@/entities/category"
import { getGoalItems, useGoals, type Milestone } from "@/entities/goal"
import { useHabits } from "@/entities/habit"
import { getHabitGroupTitle, useHabitGroups } from "@/entities/habit-group"
import { useNotes } from "@/entities/note"
import { useTasks } from "@/entities/task"
import { useLanguage } from "@/shared/lib/i18n"
import { sections, type Section, type Target } from "./timer"

export type Entry = {
  key: string
  title: string
  section: Section
  parent?: Entry
  children: Entry[]
  target?: Target
  color?: string
  available: boolean
}

export function targetKey({ section, itemId, subgoalId, stepId }: Target) {
  return JSON.stringify([section, itemId, subgoalId, stepId])
}
export function ancestors(entry?: Entry) {
  const path: Entry[] = []
  for (let node = entry?.parent; node; node = node.parent) path.unshift(node)
  return path
}
export function useTargets(open: boolean, includeArchive: boolean, owner: string) {
  const { t } = useLanguage()
  const { categories } = useCategories()
  const { notes } = useNotes()
  const { goals: storedGoals } = useGoals()
  const { tasks: storedTasks, requestPlanner, summary } = useTasks()
  type Picker = {
    goals: Pick<
      (typeof storedGoals)[number],
      "id" | "title" | "color" | "progress" | "milestones" | "subgoals"
    >[]
    tasks: Pick<(typeof storedTasks)[number], "id" | "title" | "category" | "completed">[]
  }
  const [picker, setPicker] = useState<Picker>()
  // A planner page is deliberately incomplete. Only the open timer needs
  // the compact target directory for all pages.
  useEffect(() => {
    if (!open || !requestPlanner) return
    const controller = new AbortController()
    async function read(name: string) {
      const res = await fetch(import.meta.env.VITE_API_URL + "/" + name + "?view=picker", {
        headers: { "X-Collection-Owner": owner },
        signal: controller.signal,
      })
      if (!res.ok) throw Error("Picker unavailable")
      return res.json()
    }
    void Promise.all([read("tasks"), read("goals")])
      .then(([tasks, goals]) => {
        if (!controller.signal.aborted && Array.isArray(tasks) && Array.isArray(goals))
          setPicker({ tasks, goals })
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [requestPlanner, owner, open, summary])
  const tasks = requestPlanner && picker ? picker.tasks : storedTasks
  const goals = requestPlanner ? (picker?.goals ?? summary?.planner?.goals ?? storedGoals) : storedGoals
  const [titles, setTitles] = useState<{ id: string; title: string }[]>([])
  useEffect(() => {
    if (!open || !includeArchive) return
    const controller = new AbortController()
    async function readTitles() {
      const response = await fetch(import.meta.env.VITE_API_URL + "/tasks?view=targets", {
        headers: { "X-Collection-Owner": owner },
        signal: controller.signal,
      })
      if (!response.ok) return
      const rows = await response.json()
      if (!controller.signal.aborted && Array.isArray(rows)) {
        setTitles(rows.map(({ id, title }) => ({ id, title })))
      }
    }
    void readTitles().catch(() => undefined)
    return () => controller.abort()
  }, [open, includeArchive, owner, tasks])
  const { habits } = useHabits()
  const { habitGroups } = useHabitGroups()
  const catalog = useMemo(() => {
    const all = new Map<string, Entry>()
    const roots = sections.map((section): Entry => ({
      key: section,
      section,
      title: t(section === "today" ? "notes.title" : `nav.${section}`),
      available: true,
      children: [],
    }))
    const find = (target: Target) => all.get(targetKey(target))
    const available: Entry[] = []
    if (!open) return { roots, find, available }
    const [noteRoot, taskRoot, goalRoot, habitRoot] = roots
    function add(parent: Entry, title: string, id: string, available = true, link?: Target, color?: string) {
      const section = parent.section
      const target = link ?? { section, itemId: id }
      const key = targetKey(target)
      const node: Entry = {
        key,
        section,
        parent,
        title,
        children: [],
        target,
        available: available && parent.available,
        color,
      }
      all.set(key, node)
      if (node.available) parent.children.push(node)
      return node
    }
    function folder(parent: Entry, key: string, title: string, color?: string) {
      const node: Entry = {
        key: parent.key + ":" + key,
        parent,
        section: parent.section,
        title,
        color,
        available: true,
        children: [],
      }
      parent.children.push(node)
      return node
    }
    for (const note of notes) add(noteRoot, note.title, note.id, !note.archivedAt && !note.completed)
    // Completed tasks remain resolvable in history but never become pickable.
    if (includeArchive) for (const task of titles) add(taskRoot, task.title, task.id, false)
    const groups = new Map(categories.map(c => [c.name, folder(taskRoot, c.id, c.name, c.color)]))
    for (const task of tasks) {
      const name = task.category || ""
      let group = groups.get(name)
      if (!group) {
        group = folder(taskRoot, "extra:" + name, name || t("tasks.noCategory"))
        groups.set(name, group)
      }
      add(group, task.title, task.id, !task.completed)
    }
    const blocks = new Map(
      habitGroups.map(g => [g.id, folder(habitRoot, g.id, getHabitGroupTitle(g, t), g.color)]),
    )
    for (const habit of habits) add(blocks.get(habit.groupId) ?? habitRoot, habit.title, habit.id)
    for (const root of [taskRoot, habitRoot])
      root.children = root.children.filter(c => c.target || c.children.length)
    for (const goal of goals) {
      const node = add(goalRoot, goal.title, goal.id, goal.progress < 100, undefined, goal.color)
      function step(parent: Entry, m: Milestone) {
        add(parent, m.title, m.id, !m.completed, { ...parent.target!, stepId: m.id })
      }
      for (const part of getGoalItems(goal)) {
        if (part.kind === "step") step(node, part.item)
        else {
          const sub = part.item
          const branch = add(
            node,
            sub.title,
            sub.id,
            !sub.milestones.length || sub.milestones.some(m => !m.completed),
            { ...node.target!, subgoalId: sub.id },
          )
          for (const m of sub.milestones) step(branch, m)
        }
      }
    }
    for (const e of all.values()) if (e.available) available.push(e)
    return { roots, available, find }
  }, [open, includeArchive, titles, t, categories, notes, goals, tasks, habits, habitGroups])
  return { catalog, habits }
}
export type Catalog = ReturnType<typeof useTargets>["catalog"]
