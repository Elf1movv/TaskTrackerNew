import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import {
  api,
  click,
  close,
  drag,
  errors,
  evaluate,
  fill,
  navigate,
  saved,
  screenshot,
  send,
  splashGone,
  wait,
} from "./cdp.mjs"

const desktop = "[data-desktop-tasks]"
const element = selector => `document.querySelector(${JSON.stringify(selector)})`
const textButton = (scope, label) =>
  `[...document.querySelectorAll(${JSON.stringify(scope + " button")})].find(b => b.textContent.trim() === ${JSON.stringify(label)})`
const id = randomUUID()
const prefix = "QA web " + id.slice(0, 8)
const category = id => desktop + ` [data-task-category="${id}"]`
const row = id => desktop + ` [data-task-id="${id}"]`
const group = name => desktop + ` [data-task-deadline-group="${name}"]`
const header = desktop + " [data-task-counts]"
const historyList = desktop + " [data-task-history-list]"
const titleField = desktop + ' input[placeholder="Что нужно сделать?"]'
const labels = ["overdue", "today", "upcoming", "later", "undated"]
const categoryId = () => evaluate("new URLSearchParams(location.search).get('category')")
const historyRows = () =>
  evaluate(`document.querySelectorAll(${JSON.stringify(historyList + " [data-task-id]")}).length`)
const taskFromServer = async id => (await api("tasks")).find(task => task.id === id)
const fixtureCategories = []

async function addCategory(name) {
  const id = randomUUID()
  await api("categories", "POST", { id, name, color: "#60a5fa" })
  fixtureCategories.push(id)
  return id
}

async function dueDate(delta) {
  return evaluate(`(() => {
    const date = new Date();
    date.setDate(date.getDate() + ${delta});
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  })()`)
}

async function addTask(name, category, delta, completedAt = null) {
  const id = randomUUID()
  await api("tasks", "POST", {
    id,
    title: prefix + " " + name,
    category,
    priority: "medium",
    dueDate: delta === null ? null : await dueDate(delta),
    completed: completedAt !== null,
    completedAt,
    description: "QA description",
  })
  return id
}

try {
  const session = await api("auth/get-session")
  assert.match(
    session?.user?.email ?? "",
    /^independence-[a-f0-9-]+@example\.invalid$/,
    "Disposable QA session required",
  )
  const work = prefix + " работа"
  const empty = prefix + " пусто"
  const workId = await addCategory(work)
  const emptyId = await addCategory(empty)
  const longName = prefix + " Очень длинное название категории для тестирования переносов строк без обрезки"
  await addCategory(longName)
  const yesterday = await dueDate(-1)
  const old = await addTask("просрочено", work, -1)
  const today = await addTask("на сегодня", work, 0)
  const upcoming = await addTask("через неделю", work, 7)
  const later = await addTask("позже", work, 8)
  const free = await addTask("без срока", work, null)
  const secondFree = await addTask("вторая без срока", work, null)
  await addTask("другая категория", longName, 0)
  for (let i = 0; i < 11; i++) {
    const completedAt = i === 0 ? new Date() : new Date(yesterday + "T12:00:00")
    await addTask("готово " + i, work, null, completedAt.toISOString())
  }

  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await navigate("/tasks", element(category(workId)))
  await wait(element(row(today)))
  const allCounts = await evaluate(element(header) + ".textContent")
  await click(element(category(workId)))
  await wait(element(category(workId)) + '.getAttribute("aria-pressed") === "true"')
  assert.equal(await categoryId(), workId)
  assert.notEqual(await evaluate(element(header) + ".textContent"), allCounts)
  assert.equal(await evaluate(element(header) + ".textContent"), "Осталось 6 · Готово сегодня 1")
  assert.deepEqual(
    await evaluate(
      "[...document.querySelectorAll('[data-task-deadline-group]')].map(e => e.dataset.taskDeadlineGroup)",
    ),
    labels,
  )
  for (const [label, task] of labels.map((label, index) => [
    label,
    [old, today, upcoming, later, free][index],
  ])) {
    await wait(element(group(label)) + `?.querySelector('[data-task-id="${task}"]')`)
  }
  assert.equal(await evaluate(element(row(today)) + '?.querySelector("[data-sort-handle]")'), null)
  await screenshot("tasks-desktop-catalog")
  await click(element(row(today) + " button[aria-pressed]"))
  await saved(async () => (await taskFromServer(today))?.completed)
  assert.equal(await evaluate(element(header) + ".textContent"), "Осталось 5 · Готово сегодня 2")
  await click(element(desktop + " [data-task-history]"))
  assert.equal(await historyRows(), 10)
  await click(element(desktop + ' nav button[aria-label="Далее"]'))
  assert.equal(await historyRows(), 2)
  await click(element(category(emptyId)))
  await wait(element(desktop) + '.textContent.includes("Нет активных задач")')
  assert.equal(await evaluate(element(desktop + " [data-task-history]")), null)
  await click(element(category(workId)))
  await click(element(desktop + " [data-task-history]"))
  assert.equal(await historyRows(), 10)
  await click(element(row(today) + " button[aria-pressed]"))
  await saved(async () => (await taskFromServer(today))?.completed === false)

  await drag(element(row(free) + " [data-sort-handle]"), element(row(secondFree)))
  await saved(async () => {
    const withoutDate = (await api("tasks")).filter(
      task => task.category === work && !task.completed && !task.dueDate,
    )
    return withoutDate[0].id === secondFree && withoutDate[1].id === free
  })

  const draft = prefix + " новая"
  await click(element(desktop + " header [data-task-add]"))
  await fill(titleField, draft)
  await evaluate(`(() => {
    const fetchOriginal = window.fetch;
    window.fetch = (...args) => {
      if (String(args[0]).endsWith("/api/tasks") && args[1]?.method === "POST") {
        window.fetch = fetchOriginal;
        return Promise.resolve(new Response('{"error":"QA failure"}', { status: 503 }));
      }
      return fetchOriginal.apply(window, args);
    };
  })()`)
  await click(textButton(desktop + " section", "Добавить задачу"))
  await wait(element(desktop + " [role=alert]"))
  assert.equal(await evaluate(element(titleField) + ".value"), draft)
  await click(textButton(desktop, "Повторить"))
  await saved(async () => (await api("tasks")).some(task => task.title === draft && task.category === work))
  await wait("!" + element(titleField))

  const editor = desktop + " [data-task-editor]"
  await click(element(row(later) + ' button[aria-label="Изменить"]'))
  await click(element(editor + ' button[aria-label="Очистить"]'))
  await click(textButton(editor, "Сохранить"))
  await saved(async () => (await taskFromServer(later))?.dueDate === null)
  await wait(element(group("undated")) + `?.querySelector('[data-task-id="${later}"]')`)

  await click(element(desktop + ' button[aria-label="Управление категориями"]'))
  await click(element(`[data-category-chip="${workId}"] button[aria-label^="Название и цвет"]`))
  const renamed = work + " новое имя"
  await fill(`input[id="category-name-${workId}"]`, renamed)
  await click(textButton("[data-slot=popover-content]", "Сохранить"))
  await wait(element(desktop + " h1") + `.textContent === ${JSON.stringify(renamed)}`)
  await wait(element(row(today)))
  assert.equal(await categoryId(), workId)
  await navigate("/tasks?category=" + workId + "&task=" + today, element('[role="dialog"]'))
  await click(textButton('[role="dialog"]', "Отмена"))
  assert.equal(await categoryId(), workId)
  await wait(element(row(today)))
  await evaluate("window.dispatchEvent(new Event('offline'))")
  await wait(element(desktop + " header [data-task-add]") + ".disabled")
  await click(element(row(today) + " button:not(:disabled)"))
  await wait(element(desktop + " [data-task-editor]") + '.textContent.includes("QA description")')
  await wait("!![...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='Повторить')")
  await click(textButton("main", "Повторить"))
  await wait("!" + element(desktop + " header [data-task-add]") + ".disabled")

  for (const width of [768, 1024, 1280]) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await wait(element(desktop))
    const layout = await evaluate(`(() => {
      const screen = ${element(desktop)};
      const edge = screen.getBoundingClientRect().right;
      return {
        client: screen.clientWidth,
        scroll: screen.scrollWidth,
        outside: [...screen.querySelectorAll("*")]
          .filter(e => e.getBoundingClientRect().right > edge + 1)
          .map(e => [e.tagName, e.getAttribute("class"), e.textContent.trim().slice(0, 60)])
          .slice(0, 8)
      };
    })()`)
    assert(layout.scroll <= layout.client, JSON.stringify({ width, ...layout }))
  }

  await evaluate(`Object.keys(localStorage)
    .filter(key => key.startsWith("mytracker-cache:v1:") && key.endsWith(":task"))
    .forEach(key => localStorage.removeItem(key))`)
  const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      if (location.origin !== "http://localhost:3002") return;
      const original = window.fetch;
      window.fetch = (...args) => {
        if (String(args[0]) === "/api/tasks" && !args[1]?.method) {
          return new Promise((resolve, reject) => {
            window.qaFinishLoading = () => {
              window.fetch = original;
              reject(new TypeError("QA simulated network loss"));
            };
          });
        }
        return original.apply(window, args);
      };
    })()`,
  })
  try {
    await send("Page.navigate", { url: "http://localhost:3002/tasks?category=" + workId })
    await wait(element(desktop) + '.textContent.includes("Загружаем задачи")')
    assert.equal(await evaluate(element(header)), null)
    await wait("typeof window.qaFinishLoading === 'function'")
    assert.equal(await evaluate(splashGone), false, "uncached startup waits for the task request")
    await evaluate("window.qaFinishLoading()")
    await wait(splashGone)
    await wait(element(desktop) + '.textContent.includes("Нет сохранённой копии")')
    await click(textButton(desktop, "Повторить"))
    await wait(element(row(today)))
  } finally {
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier })
  }

  await click(element(desktop + ' button[aria-label="Управление категориями"]'))
  await click(element(`[data-category-chip="${workId}"] button[aria-label^="Удалить категорию"]`))
  const alert = '[role="alertdialog"]'
  await wait(element(alert) + '.textContent.includes("задачами")')
  await click(textButton(alert, "Отмена"))
  assert.equal(await categoryId(), workId)
  await click(element(`[data-category-chip="${workId}"] button[aria-label^="Удалить категорию"]`))
  await click(textButton(alert, "Удалить"))
  await wait("!new URLSearchParams(location.search).has('category')")
  await saved(async () => !(await taskFromServer(today)))
  assert.deepEqual(errors, [])
  console.log("tasks-desktop: ok")
} finally {
  for (const id of fixtureCategories) await api("categories/" + id, "DELETE").catch(() => undefined)
  close()
}
