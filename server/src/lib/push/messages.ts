import { randomInt } from "node:crypto"
import type { HabitPrompt } from "./motivation.js"
import type { DigestCounts, PushEvent } from "./schedule.js"

// The text of each notification, in the language the person had when they
// turned notifications on. Kept short: a phone shows ~2 lines.

export type PushLanguage = "ru" | "en"

export interface PushMessage {
  title: string
  body: string
  tag: string // a newer notification with the same tag replaces the older one
  url: string // opened on tap
}

// Russian plural: 1 задача, 2 задачи, 5 задач.
function ruPlural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}

function enPlural(n: number, one: string, many: string): string {
  return n === 1 ? one : many
}

const digestTitles = {
  ru: ["План на сегодня", "Что в плане сегодня", "Дела на сегодня", "Обзор дня", "Задачи и напоминания",
    "Сегодня по плану", "Сводка на сегодня", "На повестке дня", "Расписание дня", "Планы дня"],
  en: ["Today's plan", "What's on today", "Today's to-dos", "Day overview", "Tasks and reminders",
    "On the plan today", "Today's summary", "On today's agenda", "Today's schedule", "Plans for today"],
}

const returnTitles = {
  ru: ["Одно дело на сегодня", "С чего начать сегодня?", "Небольшой план", "Что важно сегодня?",
    "Начать с одного дела", "Время для одного дела"],
  en: ["One thing for today", "Where to start today?", "A small plan", "What matters today?",
    "Start with one thing", "A moment to plan"],
}

const tomorrowTitles = {
  ru: ["В планах на завтра", "Что ждёт завтра", "Твой завтрашний день", "План на завтра"],
  en: ["On tomorrow's agenda", "What's ahead tomorrow", "Your day tomorrow", "Tomorrow's plan"],
}

const pick = (options: string[]) => options[randomInt(options.length)]

function habitBody(habit: HabitPrompt, language: PushLanguage): string {
  return language === "ru"
    ? `${habit.streak} ${ruPlural(habit.streak, "отметка", "отметки", "отметок")} подряд. Сегодня по плану.`
    : `${habit.streak} ${enPlural(habit.streak, "check-in", "check-ins")} in a row. Scheduled for today.`
}

function tomorrowBody(taskCount: number, planCount: number, language: PushLanguage): string {
  const task = language === "ru" ? ruPlural(taskCount, "задача", "задачи", "задач") : enPlural(taskCount, "task", "tasks")
  const plan = language === "ru" ? ruPlural(planCount, "план", "плана", "планов") : enPlural(planCount, "plan", "plans")
  return [taskCount && `${taskCount} ${task}`, planCount && `${planCount} ${plan}`].filter(Boolean).join(" · ")
}

function dayLabel(dayOffset: number, date: string, language: PushLanguage): string {
  if (dayOffset === 0) return language === "ru" ? "сегодня" : "today"
  if (dayOffset === 1) return language === "ru" ? "завтра" : "tomorrow"
  const [, month, day] = date.split("-")
  return language === "ru" ? `${day}.${month}` : `${month}/${day}`
}

function digestBody(counts: DigestCounts, language: PushLanguage): string {
  const parts: string[] = []
  const { tasksDueToday: due, tasksOverdue: overdue, habitsToday: habits, remindersToday: reminders } = counts
  if (language === "ru") {
    if (due) parts.push(`${due} ${ruPlural(due, "задача", "задачи", "задач")} со сроком сегодня`)
    if (overdue) parts.push(`${overdue} ${ruPlural(overdue, "просрочена", "просрочены", "просрочено")}`)
    if (habits) parts.push(`${habits} ${ruPlural(habits, "привычка", "привычки", "привычек")}`)
    if (reminders)
      parts.push(`${reminders} ${ruPlural(reminders, "напоминание", "напоминания", "напоминаний")}`)
  } else {
    if (due) parts.push(`${due} ${enPlural(due, "task", "tasks")} due today`)
    if (overdue) parts.push(`${overdue} overdue`)
    if (habits) parts.push(`${habits} ${enPlural(habits, "habit", "habits")}`)
    if (reminders) parts.push(`${reminders} ${enPlural(reminders, "reminder", "reminders")}`)
  }
  return parts.join(" · ")
}

export function pushMessage(event: PushEvent, language: PushLanguage): PushMessage {
  const ru = language === "ru"
  if (event.kind === "digest") {
    const body = digestBody(event.counts, language)
    return {
      title: pick(digestTitles[language]),
      body: event.habit ? `${body}\n${event.habit.title} — ${habitBody(event.habit, language)}` : body,
      tag: event.key,
      url: "/today",
    }
  }
  if (event.kind === "habit") {
    return {
      title: event.habit.title,
      body: habitBody(event.habit, language),
      tag: event.key,
      url: `/habits/${encodeURIComponent(event.habit.id)}`,
    }
  }
  if (event.kind === "return") {
    const body = tomorrowBody(event.taskCount, event.planCount, language)
    return {
      title: pick((body ? tomorrowTitles : returnTitles)[language]),
      body: body || (ru ? "Что хочется сделать сегодня? Можно записать одну задачу." : "What would you like to do today? You can start with one task."),
      tag: event.key,
      url: body ? `/calendar?date=${event.tomorrow}&view=day` : "/tasks?new=1",
    }
  }
  const { reminder } = event
  const critical = reminder.priority === "critical"
  const label = critical ? (ru ? "Важное" : "Important") : ru ? "Напоминание" : "Reminder"
  let body: string
  switch (event.kind) {
    case "at":
      body = `${label} · ${reminder.time}`
      break
    case "day":
      body = ru ? `${label} на сегодня` : `${label} for today`
      break
    case "24h":
    case "1h":
      body = `${label} · ${dayLabel(event.dayOffset, reminder.date, language)} ${ru ? "в" : "at"} ${reminder.time}`
      break
  }
  // One tag per reminder: the "in 1 hour" notice is replaced by the
  // "it's time" one instead of piling up.
  const url = "/calendar?" + new URLSearchParams({ date: reminder.date, view: "day", reminder: reminder.id })
  return { title: reminder.title, body, tag: `reminder:${reminder.id}`, url }
}

export function testMessage(language: PushLanguage): PushMessage {
  return language === "ru"
    ? { title: "Проверка уведомлений", body: "Уведомления работают.", tag: "test", url: "/today" }
    : { title: "Notification test", body: "Notifications are working.", tag: "test", url: "/today" }
}
