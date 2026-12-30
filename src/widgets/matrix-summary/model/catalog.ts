import { subgoalFraction, type Goal } from "@/entities/goal"
import type { Task } from "@/entities/task"
import type { PomodoroTarget } from "@/features/pomodoro"

import { key, type Entry, type Ref } from "@/entities/matrix"
export type Card = Ref & {
  title: string
  completed: boolean
  parent?: string
  subgoalTitle?: string
  progress?: number
  color?: string
  task?: Task
  target: PomodoroTarget
}

export function catalog(tasks: Task[], goals: Goal[]) {
  const cards: Card[] = tasks.map(task => ({
    kind: "task",
    id: task.id,
    title: task.title,
    task,
    completed: task.completed,
    target: { section: "tasks", itemId: task.id },
  }))
  for (const goal of goals) {
    const target: PomodoroTarget = { section: "goals", itemId: goal.id }
    cards.push({
      kind: "goal",
      id: goal.id,
      title: goal.title,
      completed: goal.progress >= 100,
      progress: goal.progress,
      color: goal.color,
      target,
    })
    for (const step of goal.milestones)
      cards.push({ kind: "milestone", ...step, parent: goal.title, target: { ...target, stepId: step.id } })
    for (const sub of goal.subgoals) {
      const nested = { ...target, subgoalId: sub.id }
      const fraction = subgoalFraction(sub)
      cards.push({
        kind: "subgoal",
        id: sub.id,
        title: sub.title,
        parent: goal.title,
        completed: fraction === 1,
        progress: Math.round(fraction * 100),
        color: goal.color,
        target: nested,
      })
      for (const step of sub.milestones)
        cards.push({
          kind: "milestone",
          ...step,
          parent: goal.title + " / " + sub.title,
          subgoalTitle: sub.title,
          target: { ...nested, stepId: step.id },
        })
    }
  }
  // Ambiguous legacy child IDs must not select an arbitrary goal.
  const unique = new Map<string, Card | null>()
  for (const card of cards) unique.set(key(card), unique.has(key(card)) ? null : card)
  return cards.filter(card => unique.get(key(card)) === card)
}

export function labels(ru: boolean) {
  return {
    names: ru
      ? ["Сделать сейчас", "Запланировать", "Делегировать", "Пересмотреть", "Не распределено"]
      : ["Do now", "Schedule", "Delegate", "Reconsider", "Unassigned"],
    urgency: ru ? ["Срочно", "Не срочно"] : ["Urgent", "Not urgent"],
    importance: ru ? ["Важно", "Неважно"] : ["Important", "Not important"],
    types: ru
      ? { task: "Задача", goal: "Цель", subgoal: "Задача цели", milestone: "Задача / подзадача" }
      : { task: "Task", goal: "Goal", subgoal: "Goal task", milestone: "Task / subtask" },
  }
}

export function groupCards(cards: Card[], entries: Map<string, Entry>, includeCompleted = false) {
  const groups: Card[][] = [[], [], [], [], []]
  for (const card of cards) {
    const entry = entries.get(key(card))
    if (entry && (!card.completed || includeCompleted)) groups[entry.zone].push(card)
  }
  return groups
}
