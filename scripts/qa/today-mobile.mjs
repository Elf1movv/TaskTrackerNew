import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { api, click, close, drag, errors, evaluate, fill, navigate, saved, screenshot, send, wait } from "./cdp.mjs"

const page = "[data-mobile-today]"
const block = key => `${page} [data-today-block="${key}"]`
const collapse = key => block(key) + " [data-today-collapse]"
const element = selector => `document.querySelector(${JSON.stringify(selector)})`
const order = `[...document.querySelectorAll('${page} [data-today-block]')].map(e => e.dataset.todayBlock)`
const action = kind => `${page} [data-today-add="${kind}"]`
const habitTitle = "QA today " + randomUUID().slice(0, 8)
const sheet = '[role="dialog"][data-state="open"]'

async function setExpanded(key, open) {
  const control = element(collapse(key))
  const state = `${control}?.getAttribute("aria-expanded") === "${open}"`
  if (!(await evaluate(state))) await click(control)
  await wait(state)
}

async function expectAction(kind) {
  await wait(element(action(kind)))
  assert.equal(await evaluate(`document.querySelectorAll('${page} [data-today-add]').length`), 1)
}

async function checkForm(kind, placeholder) {
  await expectAction(kind)
  await click(element(action(kind)))
  await wait(element(sheet + ` input[placeholder="${placeholder}"]`))
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 })
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 })
  await wait("!" + element(sheet))
}

async function reload() {
  // Distinguish the new document from the still-visible DOM before reload.
  await evaluate("window.__todayBeforeReload = true")
  await send("Page.reload", { ignoreCache: true })
  await wait("!window.__todayBeforeReload && " + element(page))
}

let disposable = false
let layoutKey
let previousLayout
let namedGroup
let emptyGroup
let weeklyHabit
try {
  const session = await api("auth/get-session")
  assert.match(session?.user?.email ?? "", /^independence-[a-f0-9-]+@example\.invalid$/, "Disposable QA session required")
  disposable = true
  layoutKey = JSON.stringify("mytracker:today-layout:" + session.user.id)
  previousLayout = await evaluate(`localStorage.getItem(${layoutKey})`)
  await evaluate(`localStorage.removeItem(${layoutKey})`)
  namedGroup = await api("habit-groups", "POST", { id: randomUUID(), title: "QA morning", icon: "☀️", color: "#f59e0b" })
  emptyGroup = await api("habit-groups", "POST", { id: randomUUID(), title: "QA empty", icon: "☾", color: "#818cf8" })
  weeklyHabit = await api("habits", "POST", {
    id: randomUUID(), title: "QA weekly", icon: "☀️", color: "#f59e0b",
    activeDays: [await evaluate("new Date().getDay()")], completedDates: [], groupId: namedGroup.id,
  })
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await navigate("/today", element(page))
  const initial = await evaluate(order)
  assert.deepEqual(initial, ["notes", "focus", "habits"])
  await checkForm("note", "Что нужно держать перед глазами?")
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true)
  for (const key of initial) await setExpanded(key, false)
  await wait(element(page + " [data-today-empty-action]"))
  assert.equal(await evaluate(element(page + " [data-today-add]")), null)
  const [first, second, last] = initial
  const dragged = `${element(collapse(second))}.closest('[data-sort-row]')`
  const target = `${element(collapse(first))}.closest('[data-sort-row]')`
  await drag(dragged + ".querySelector('[data-sort-handle]')", element(collapse(first)), true, async () => {
    await wait(element("[data-sort-drag-preview]"))
    await wait(target + ".dataset.sortInsert === 'before'")
  })
  const expectedOrder = [second, first, last]
  await wait(`JSON.stringify(${order}) === ${JSON.stringify(JSON.stringify(expectedOrder))}`)
  await reload()
  await wait(element(page + " [data-today-empty-action]"))
  assert.deepEqual(await evaluate(order), expectedOrder)
  for (const key of expectedOrder) assert.equal(await evaluate(element(collapse(key)) + ".getAttribute('aria-expanded')"), "false")

  await setExpanded("focus", true)
  for (const [mode, kind] of [["goals", "goal"], ["reminders", "reminder"]]) {
    await click(element(block("focus") + ` [data-today-focus-mode="${mode}"]`))
    await expectAction(kind)
    await checkForm(kind, kind === "goal" ? "Чего хотите достичь?" : "О чём напомнить?")
  }
  await click(element(block("focus") + ' [data-today-focus-mode="goals"]'))
  await setExpanded("notes", true)
  const notesFirst = expectedOrder.indexOf("notes") < expectedOrder.indexOf("focus")
  await expectAction(notesFirst ? "note" : "goal")
  await setExpanded(notesFirst ? "notes" : "focus", false)
  await expectAction(notesFirst ? "goal" : "note")
  await setExpanded(notesFirst ? "focus" : "notes", false)
  await setExpanded("habits", true)
  await expectAction("habit")
  await reload()
  await expectAction("habit")

  await click(element(action("habit")))
  const titleInput = 'input[placeholder="Что хотите делать регулярно?"]'
  await fill(titleInput, habitTitle)
  // Enter submits the habit form from its name field.
  await evaluate(element(titleInput) + ".focus()")
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 })
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 })
  const findHabit = async () => (await api("habits")).find(habit => habit.title === habitTitle)
  await saved(findHabit)
  const habit = await findHabit()
  const habitRow = `[data-today-habit="${habit.id}"]`
  const check = element(habitRow + " button[aria-pressed]")
  const habitOrder = "[...document.querySelectorAll('[data-today-habit]')].map(e=>e.dataset.todayHabit)"
  await wait(check)
  const originalOrder = await evaluate(habitOrder)
  const groups = "[...document.querySelectorAll('[data-today-habit-group]')].map(e=>e.dataset.todayHabitGroup)"
  const originalGroups = await evaluate(groups)
  assert(originalGroups.length > 0)
  assert(originalGroups.includes(namedGroup.id))
  assert(!originalGroups.includes(emptyGroup.id))
  assert(await evaluate(element(habitRow) + ".closest('[data-today-habit-group]') !== null"))
  await click(check)
  await saved(async () => (await findHabit())?.completedDates.length === 1)
  await wait(check + "?.getAttribute('aria-pressed') === 'true'")
  await wait(element(habitRow) + ".dataset.todayHabitCompleted === 'true'")
  assert.deepEqual(await evaluate(habitOrder), originalOrder)
  const manage = () => element(block("habits") + " [data-today-manage-habits]")
  const view = mode => element(block("habits") + ` [data-today-habit-view="${mode}"]`)
  await click(manage())
  await wait(`document.querySelector('[role=dialog]')?.textContent.includes('QA empty')`)
  await click(element('[role=dialog] button[aria-label="Плитка"]'))
  await wait(view("grid"))
  assert.deepEqual(await evaluate(groups), originalGroups)
  const week = element(habitRow)
  assert.equal(await evaluate(week + ".querySelectorAll('[data-today-week-mark]').length"), 7)
  assert.equal(await evaluate(week + ".querySelector('[data-today-week-current]').dataset.todayWeekMark"), "done")
  const weeklyTile = element(`[data-today-habit="${weeklyHabit.id}"]`)
  assert.equal(await evaluate(weeklyTile + ".querySelectorAll('[data-today-week-mark=unscheduled]').length"), 6)
  await reload()
  await wait(view("grid"))
  await wait(check + "?.getAttribute('aria-pressed') === 'true'")
  assert.deepEqual(await evaluate(habitOrder), originalOrder)
  await click(check)
  await saved(async () => (await findHabit())?.completedDates.length === 0)
  await wait(check + "?.getAttribute('aria-pressed') === 'false'")
  await wait(week + ".querySelector('[data-today-week-current]')?.dataset.todayWeekMark === 'missed'")
  await click(manage())
  await click(element('[role=dialog] button[aria-label="Список"]'))
  await wait(view("list"))
  assert.deepEqual(await evaluate(groups), originalGroups)
  assert.equal(await evaluate("document.querySelectorAll('[data-today-week-mark]').length"), 0)
  await reload()
  await wait(view("list"))
  await screenshot("today-mobile-checklist")
  assert.deepEqual(errors, [])
  console.log("today-mobile: ok")
} catch (error) {
  console.error(error)
  process.exitCode = 1
  await screenshot("today-mobile-failure")
} finally {
  try {
    if (disposable) {
      if (previousLayout === null) await evaluate(`localStorage.removeItem(${layoutKey})`)
      else if (previousLayout !== undefined) await evaluate(`localStorage.setItem(${layoutKey}, ${JSON.stringify(previousLayout)})`)
      const fixture = (await api("habits")).find(habit => habit.title === habitTitle)
      if (fixture) await api("habits/" + fixture.id, "DELETE")
      if (weeklyHabit) await api("habits/" + weeklyHabit.id, "DELETE")
      if (namedGroup) await api("habit-groups/" + namedGroup.id, "DELETE")
      if (emptyGroup) await api("habit-groups/" + emptyGroup.id, "DELETE")
    }
  } finally {
    close()
  }
}
