import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { api, click, close, drag, errors, evaluate, fill, navigate, saved, screenshot, send, wait } from "./cdp.mjs"

const list = '[data-mobile-goals="list"]'
const detail = '[data-mobile-goals="detail"]'
const sheet = '[role="dialog"][data-state="open"]'
const confirmation = '[role="alertdialog"][data-state="open"]'
const run = "QA " + randomUUID().slice(0, 8)
const first = run + " A"
const second = run + " B"
const edited = first + " edited"
const query = selector => `document.querySelector(${JSON.stringify(selector)})`
const textButton = (scope, label) =>
  `[...document.querySelectorAll(${JSON.stringify(scope + " button")})].find(b => b.textContent.trim() === ${JSON.stringify(label)})`
const row = id => `[data-goal-sort-list] [data-goal-sort-row="${id}"]`
const lookup = async title => (await api("goals")).find(g => g.title === title)

async function createGoal(title, validate) {
  await click(textButton(list, "Цель"))
  if (validate) {
    await click(textButton(sheet, "Добавить цель"))
    await wait(query(sheet + ' input[aria-invalid="true"]'))
    assert.equal(await evaluate(query(sheet + ' [role="alert"]') + ".textContent"), "Укажите название цели")
  }
  await fill(sheet + " input", title)
  await click(textButton(sheet, "Добавить цель"))
  await wait("!" + query(sheet))
  await saved(() => lookup(title))
  return (await lookup(title)).id
}

async function reorder(id, target, title, direction) {
  await drag(query(row(id) + " [data-goal-sort-handle]"), query(row(target)), true, async () => {
    await wait(query("[data-goal-drag-preview]") + "?.textContent === " + JSON.stringify(title))
    await wait(query(row(target)) + "?.dataset.goalInsert === " + JSON.stringify(direction))
    assert.equal(await evaluate("getSelection().toString()"), "")
  })
  await wait("!" + query("[data-goal-drag-preview]"))
}

async function addTreeItem(scope, kind, title) {
  await click(textButton(scope, kind))
  await fill(scope + " form input", title)
  await click(textButton(scope + " form", "Добавить"))
  await wait(query(`[data-goal-sort-title="${title}"]`))
}

async function openDelete() {
  await click(textButton(detail, "Действия"))
  await click(textButton(sheet, "Удалить цель"))
  await wait(query(confirmation))
}

let disposable = false
try {
  const session = await api("auth/get-session")
  assert.match(session?.user?.email ?? "", /^independence-[a-f0-9-]+@example\.invalid$/, "Disposable QA session required")
  disposable = true
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await navigate("/goals", query(list))
  const id = await createGoal(first, true)
  const other = await createGoal(second, false)
  await wait(query(row(other)))
  assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true)
  await reorder(other, id, second, "after")
  await saved(async () => {
    const ids = (await api("goals")).map(g => g.id)
    return ids.indexOf(other) === ids.indexOf(id) + 1
  })
  const openRow = query(row(id) + " > button:not([aria-label])")
  await click(openRow)
  await wait(query(detail + " h1") + "?.textContent === " + JSON.stringify(first))
  assert.equal(await evaluate("new URLSearchParams(location.search).get('goal')"), id)
  await send("Page.reload", { ignoreCache: true })
  await wait("performance.getEntriesByType('navigation')[0]?.type === 'reload'")
  await wait(query(detail + " h1") + "?.textContent === " + JSON.stringify(first))
  await click(textButton(detail, "Цели"))
  await wait(query(list))
  assert.equal(await evaluate("new URLSearchParams(location.search).has('goal')"), false)
  await click(openRow)
  await click(textButton(detail, "Изменить"))
  await fill(sheet + " input", edited)
  await fill(sheet + " textarea", "Mobile QA description")
  await click(textButton(sheet, "Без срока"))
  await click(query("[data-goal-date-picker] button[name=day]:not(.day-outside)"))
  await click(textButton("[data-goal-date-picker]", "Готово"))
  await wait(query(sheet + ' button[aria-label="Очистить"]'))
  await evaluate(`(() => {
    const fetch = window.fetch;
    window.fetch = (...args) => {
      if (String(args[0]).endsWith("/goals/" + ${JSON.stringify(id)}) && args[1]?.method === "PATCH") {
        window.fetch = fetch;
        return Promise.resolve(new Response(null, {status:500}));
      }
      return fetch(...args);
    };
  })()`)
  await click(textButton(sheet, "Сохранить"))
  await wait(query(sheet + ' [role="alert"]') + "?.textContent.includes('Изменения не сохранились')")
  assert.equal(await evaluate(query(sheet + " input") + ".value"), edited)
  await click(textButton(sheet, "Сохранить"))
  await saved(async () => {
    const goal = await lookup(edited)
    return goal?.description === "Mobile QA description" && Boolean(goal.targetDate)
  })
  await wait(query(detail + " h1") + "?.textContent === " + JSON.stringify(edited))
  await click(query(detail + " section button"))
  await click(query(sheet + ' button[aria-label="Очистить"]'))
  await click(textButton(sheet, "Сохранить"))
  await saved(async () => (await lookup(edited))?.targetDate === null)

  await addTreeItem(detail, "Подцель", "QA subgoal")
  const sub = detail + ' [data-subgoal-id]'
  await click(query(sub + ' button[aria-expanded="false"]'))
  await addTreeItem(sub, "Этап", "QA step A")
  await addTreeItem(sub, "Этап", "QA step B")
  const steps = async () => (await lookup(edited)).subgoals[0].milestones
  await saved(async () => (await steps()).length === 2)
  const [a, b] = await steps()
  await click(query(row(a.id) + " button[aria-pressed]"))
  await saved(async () => (await steps()).find(step => step.id === a.id).completed)
  await reorder(a.id, b.id, a.title, "after")
  await saved(async () => (await steps())[0].id === b.id)
  await screenshot("goals-mobile-detail")

  await navigate("/today", "document.querySelector('main').innerText.includes(" + JSON.stringify(edited) + ")")
  const revealGoals = query('button[aria-label="Показать цели"]')
  if (await evaluate(`Boolean(${revealGoals})`)) {
    await click(revealGoals)
  }
  await click(`[...document.querySelectorAll("main span")].find(el => el.textContent === ${JSON.stringify(edited)})`)
  await wait(query(detail + " h1") + "?.textContent === " + JSON.stringify(edited))
  await evaluate("window.dispatchEvent(new Event('offline'))")
  await wait(query(detail + " section button") + ".disabled")
  assert(await evaluate(query(detail) + ".innerText.includes(" + JSON.stringify(edited) + ")"))
  await evaluate("window.dispatchEvent(new Event('online'))")
  await wait("!" + query(detail + " section button") + ".disabled")

  await openDelete()
  await click(textButton(confirmation, "Отмена"))
  await wait("!" + query(confirmation))
  assert.equal((await lookup(edited)).id, id)
  await openDelete()
  await click(textButton(confirmation, "Удалить"))
  await wait(query(list))
  await saved(async () => !(await lookup(edited)))
  await navigate("/goals?goal=" + id, textButton(detail, "К списку целей"))
  assert(await evaluate(query(detail) + ".innerText.includes('Цель не найдена')"))
  await click(textButton(detail, "К списку целей"))
  await wait(query(list))
  assert.deepEqual(errors, [])
  console.log("goals-mobile: ok")
} catch (error) {
  console.error(error)
  process.exitCode = 1
  await screenshot("goals-mobile-failure")
} finally {
  try {
    if (disposable) {
      for (const goal of await api("goals")) {
        if ([first, second, edited].includes(goal.title)) await api("goals/" + goal.id, "DELETE")
      }
    }
  } finally {
    close()
  }
}
