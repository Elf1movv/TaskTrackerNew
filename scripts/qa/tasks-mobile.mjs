import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { api, click, close, drag, errors, evaluate, fill, navigate, saved, screenshot, send, wait } from "./cdp.mjs"

const directory = '[data-mobile-tasks="directory"]'
const category = '[data-mobile-tasks="category"]'
const sheet = '[role="dialog"][data-state="open"]'
const titleField = sheet + ' input[placeholder="Что нужно сделать?"]'
const element = selector => `document.querySelector(${JSON.stringify(selector)})`
const textButton = (scope, label) =>
  `[...document.querySelectorAll(${JSON.stringify(scope + " button")})].find(b => b.textContent.trim() === ${JSON.stringify(label)})`
const row = id => `[data-task-id="${id}"]`
const group = key => `[data-task-deadline-group="${key}"]`
const dateGroups = { overdue: -1, today: 0, upcoming: 7, later: 8, undated: null }

// Use the browser's calendar date, including its time zone and daylight saving.
async function dueDate(days) {
  if (days === null) return null
  return evaluate(`(() => {
    const date = new Date()
    date.setDate(date.getDate() + ${days})
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("-")
  })()`)
}

const categoryId = randomUUID()
const categoryName = "QA mobile " + categoryId.slice(0, 8)
const ids = {}
const findTask = async id => (await api("tasks")).find(task => task.id === id)
const selectedCategory = "new URLSearchParams(location.search).get('category')"
let createdCategory = false
try {
  const session = await api("auth/get-session")
  assert.match(session?.user?.email ?? "", /^independence-[a-f0-9-]+@example\.invalid$/, "Disposable QA session required")
  await api("categories", "POST", { id: categoryId, name: categoryName, color: "#5b7fc7" })
  createdCategory = true
  for (const [key, days] of Object.entries(dateGroups)) {
    ids[key] = randomUUID()
    await api("tasks", "POST", {
      id: ids[key], title: categoryName + " " + key, category: categoryName,
      priority: "medium", dueDate: await dueDate(days), completed: false, completedAt: null, description: null,
    })
  }

  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  const myCategory = element(directory + ` [data-task-category="${categoryId}"]`)
  await navigate("/tasks", myCategory)
  await click(element(directory + ' [data-task-category="all"]'))
  await wait(element(group("today") + " " + row(ids.today)))
  assert.equal(await evaluate(selectedCategory), "all")
  await evaluate("history.back()")
  await wait(myCategory)
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true)
  await click(myCategory)
  await wait(element(category))
  assert.equal(await evaluate(selectedCategory), categoryId)
  for (const [key, id] of Object.entries(ids)) await wait(element(group(key) + " " + row(id)))
  assert.deepEqual(
    await evaluate("[...document.querySelectorAll('[data-task-deadline-group]')].map(e => e.dataset.taskDeadlineGroup)"),
    Object.keys(dateGroups),
  )
  await screenshot("tasks-mobile-deadlines")

  await click(element(row(ids.today) + " button[aria-pressed]"))
  await saved(async () => (await findTask(ids.today))?.completed)
  await wait("!" + element(group("today")))
  await click(element(category + ' [data-task-history][aria-expanded="false"]'))
  await wait(element(row(ids.today) + ' button[aria-pressed="true"]'))
  await click(element(row(ids.today) + ' button[aria-pressed="true"]'))
  await saved(async () => (await findTask(ids.today))?.completed === false)
  await wait(element(group("today") + " " + row(ids.today)))

  const secondTitle = categoryName + " second undated"
  await click(element(category + " [data-task-add]"))
  await fill(titleField, secondTitle)
  await click(textButton(sheet, "Добавить задачу"))
  await wait("!" + element(sheet))
  const secondTask = async () => (await api("tasks")).find(task => task.title === secondTitle)
  await saved(secondTask)
  const second = await secondTask()
  assert.equal(second.category, categoryName)
  assert.equal(second.dueDate, null)
  await wait(element(row(second.id)))
  await drag(element(row(second.id) + " [data-sort-handle]"), element(row(ids.undated)), true, async () => {
    await wait(element("[data-sort-drag-preview]") + "?.textContent === " + JSON.stringify(secondTitle))
    await wait(element(row(ids.undated)) + "?.dataset.sortInsert === 'before'")
  })
  await saved(async () => {
    const undated = (await api("tasks")).filter(task => task.category === categoryName && !task.dueDate)
    return undated[0]?.id === second.id
  })

  await click(element(row(ids.undated) + ' button[aria-label^="Действия задачи"]'))
  await click(textButton(sheet, "Изменить"))
  const edited = categoryName + " edited"
  await fill(titleField, edited)
  await click(textButton(sheet, "Сохранить"))
  await saved(async () => (await findTask(ids.undated))?.title === edited)
  await wait("!" + element(sheet))
  await send("Page.reload", { ignoreCache: true })
  await wait("performance.getEntriesByType('navigation')[0]?.type === 'reload'")
  await wait(element(group("undated") + " " + row(ids.undated)) + "?.textContent.includes(" + JSON.stringify(edited) + ")")
  assert.equal(await evaluate(selectedCategory), categoryId)
  await click(element(row(ids.undated) + ' button[aria-label^="Действия задачи"]'))
  await click(textButton(sheet, "Изменить"))
  await click(element(sheet + ' [role="button"][data-state="closed"]'))
  await click(element('button[name="day"].bg-accent'))
  await click(textButton(sheet, "Сохранить"))
  const todayKey = await dueDate(0)
  await saved(async () => (await findTask(ids.undated))?.dueDate === todayKey)
  await wait(element(group("today") + " " + row(ids.undated)))
  await click(element(category + " [data-tasks-back]"))
  await wait(myCategory)
  assert.equal(await evaluate(selectedCategory), null)
  await click(textButton(directory, "Управление категориями"))
  await click(element(sheet + ` [data-category-chip="${categoryId}"] button:first-child`))
  const renameInput = "#category-name-" + categoryId
  const renamed = categoryName + " renamed"
  await fill(renameInput, renamed)
  await click(element(`form:has(${renameInput}) button[type="submit"]`))
  await saved(async () => (await api("categories")).some(tag => tag.id === categoryId && tag.name === renamed))
  await saved(async () => (await findTask(ids.today))?.category === renamed)
  await navigate("/tasks?category=" + categoryId, element(group("today") + " " + row(ids.today)))
  assert.equal(await evaluate(element(category + " h1") + ".textContent"), renamed)
  assert.deepEqual(errors, [])
  console.log("tasks-mobile: ok")
} catch (error) {
  console.error(error)
  process.exitCode = 1
  await screenshot("tasks-mobile-failure")
} finally {
  try {
    // The test category is unique. Its API deletes its own task fixtures too.
    if (createdCategory) await api("categories/" + categoryId, "DELETE")
  } finally {
    close()
  }
}
