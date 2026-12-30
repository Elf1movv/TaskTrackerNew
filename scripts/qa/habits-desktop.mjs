import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import {
  api,
  click,
  close,
  drag,
  errors,
  evaluate,
  navigate,
  point,
  saved,
  screenshot,
  send,
  wait,
} from "./cdp.mjs"

const root = "[data-desktop-habits]"
const matrix = "[data-habit-matrix]"
const overview = "[data-habit-overview]"
const toggle = "[data-habit-layout-toggle]"
const selector = value => `document.querySelector(${JSON.stringify(value)})`
const period = name => `[data-habit-period-choice="${name}"]`
const group = id => `[data-habit-block="${id}"]`
const attr = (element, key) => evaluate(selector(element) + `.getAttribute(${JSON.stringify(key)})`)
const text = element => evaluate(selector(element) + ".textContent.trim()")
const groups = []
const habits = []

try {
  const session = await api("auth/get-session")
  assert.match(
    session?.user?.email ?? "",
    /^independence-[a-f0-9-]+@example\.invalid$/,
    "Disposable QA session required",
  )
  const dateKey = daysAgo =>
    evaluate(`(() => {
    const now = new Date();
    now.setDate(now.getDate() - ${daysAgo});
    return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, "0")).join("-");
  })()`)
  const date = await dateKey(0)
  const yesterday = await dateKey(1)
  const lastWeek = await dateKey(7)
  for (const [label, color, icon] of [
    ["Утро", "#f59e0b", "☀️"],
    ["Вечер", "#a78bfa", "☾"],
  ]) {
    const g = await api("habit-groups", "POST", { id: randomUUID(), title: "QA " + label, color, icon })
    groups.push(g)
    habits.push(
      await api("habits", "POST", {
        id: randomUUID(),
        title: "QA привычка " + label,
        icon,
        color,
        groupId: g.id,
        activeDays: [0, 1, 2, 3, 4, 5, 6],
        completedDates: [],
      }),
    )
  }
  const size = width =>
    send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width < 768,
    })
  const checkMatrixNesting = async () => {
    assert(
      await evaluate(`(() => {
        const rows = [...document.querySelectorAll("[data-habit-matrix-row]")];
        const center = element => {
          const box = element.getBoundingClientRect();
          return box.left + box.width / 2;
        };
        return rows.length >= 2 && rows.every(row => {
          const dates = row.parentElement.querySelector("[data-habit-grid-dates]");
          const frame = row.closest("[data-habit-block]").getBoundingClientRect();
          const bounds = row.getBoundingClientRect();
          const viewport = row.parentElement.getBoundingClientRect();
          const controls = row.querySelector("[data-habit-actions]").getBoundingClientRect();
          const title = row.querySelector("[data-habit-toggle]").getBoundingClientRect();
          const cells = [...row.children].slice(1, -1).map(cell => cell.getBoundingClientRect());
          return title.right <= cells[0].left &&
            cells[cells.length - 1].right <= controls.left &&
            controls.right <= Math.max(bounds.right,bounds.left+row.scrollWidth)+1 &&
            cells.every((cell, i) => !i || cells[i - 1].right + 1 <= cell.left) &&
            viewport.left > frame.left && viewport.right < frame.right &&
            row.children.length === dates.children.length + 1 &&
            [...row.children].slice(1, -1).every((cell, index) =>
              Math.abs(center(cell) - center(dates.children[index + 1])) <= 1
            );
        });
      })()`),
    )
  }
  await size(1440)
  await navigate("/habits", selector(group(groups[1].id)))
  await wait(selector(overview + " .recharts-area"))
  assert.equal(await attr(root, "data-habit-layout"), "top")
  assert.equal(await text(toggle), "")
  assert.equal(await attr(toggle, "aria-label"), "Показать график справа")
  assert.equal(await evaluate("document.querySelectorAll('[data-habit-period-choice]').length"), 4)
  assert.equal(await evaluate("document.querySelectorAll('[data-habit-overview] .recharts-area').length"), 1)
  assert.equal(await evaluate("document.querySelectorAll('.recharts-bar, .recharts-line').length"), 0)
  assert(
    await evaluate(
      `${selector(overview)}.getBoundingClientRect().bottom <= ${selector(matrix)}.getBoundingClientRect().top + 1`,
    ),
  )
  const mark = `${group(groups[0].id)} [data-week-cell="${date}"]`
  const countSelector = "[data-habit-overview-count]"
  const completedBefore = Number((await text(countSelector)).match(/\d+/)[0])
  await click(selector(mark))
  await saved(async () =>
    (await api("habits")).find(habit => habit.id === habits[0].id)?.completedDates.includes(date),
  )
  const completedAfter = await text(countSelector)
  assert.equal(Number(completedAfter.match(/\d+/)[0]), completedBefore + 1)
  await screenshot("habits-desktop-matrix")

  const secondHeading = group(groups[1].id) + " [data-habit-heading]"
  await click(selector(secondHeading))
  assert.equal(await attr(secondHeading, "aria-expanded"), "false")
  assert.equal(await text(countSelector), completedAfter)
  const weekLabel = await text("[data-period-label]")
  await click(selector(toggle))
  assert.equal(await attr(root, "data-habit-layout"), "side")
  assert.equal(await attr(toggle, "aria-label"), "Показать график сверху")
  assert.equal(await text("[data-period-label]"), weekLabel)
  assert.equal(await text(countSelector), completedAfter)
  assert.equal(await attr(mark, "aria-pressed"), "true")
  assert.equal(await attr(secondHeading, "aria-expanded"), "false")
  assert(
    await evaluate(
      `${selector(matrix)}.getBoundingClientRect().right <= ${selector(overview)}.getBoundingClientRect().left + 1`,
    ),
  )
  await click(selector(secondHeading))
  await screenshot("habits-desktop-side")

  for (const name of ["month", "year", "day", "week"]) {
    await click(selector(period(name)))
    assert.equal(await attr(period(name), "aria-pressed"), "true")
    for (const item of groups) assert.equal(await attr(group(item.id), "data-habit-period"), name)
    if (name !== "day") await checkMatrixNesting()
    if (name === "month") await screenshot("habits-desktop-month-blocks")
  }
  await click(selector(overview + " .recharts-area-dot"))
  assert.equal(await attr(period("day"), "aria-pressed"), "true")
  for (const item of groups) assert.equal(await attr(group(item.id), "data-habit-period"), "day")
  await click(selector(period("week")))
  await click(selector('button[aria-label="Предыдущий период"]'))
  const previous = await text("[data-period-label]")
  assert.notEqual(previous, weekLabel)
  await click(selector(toggle))
  assert.equal(await attr(root, "data-habit-layout"), "top")
  assert.equal(await text("[data-period-label]"), previous)

  const markOn = key => `${group(groups[0].id)} [data-week-cell="${key}"]`
  const verifyMark = async (target, key, done) => {
    await wait(selector(target))
    await evaluate(`(${selector(target)}).scrollIntoView({block: "center", behavior: "instant"})`)
    await click(selector(target))
    await saved(async () => {
      const habit = (await api("habits")).find(item => item.id === habits[0].id)
      return habit?.completedDates.includes(key) === done
    })
    await wait(`${selector(target)}?.getAttribute("aria-pressed") === ${JSON.stringify(String(done))}`)
  }
  await verifyMark(markOn(lastWeek), lastWeek, true)
  await navigate("/habits", selector(group(groups[0].id)))
  const previousPeriod = selector('button[aria-label="Предыдущий период"]')
  await click(previousPeriod)
  assert.equal(await attr(markOn(lastWeek), "aria-pressed"), "true")
  await click(selector(period("month")))
  if (lastWeek.slice(0, 7) !== date.slice(0, 7)) await click(previousPeriod)
  await verifyMark(markOn(lastWeek), lastWeek, false)
  await click(selector(period("day")))
  await click(previousPeriod)
  const dayRow = `${group(groups[0].id)} [data-habit-toggle]`
  await verifyMark(dayRow, yesterday, true)
  assert.equal(await attr(markOn(yesterday), "aria-pressed"), "true")
  // Yesterday's mark persists, but days before creation are excluded from the summary.
  assert.equal(await text(`${group(groups[0].id)} [data-habit-block-summary]`), "0 / 0")
  await click(selector(`${group(groups[0].id)} [data-habit-move]`))
  await click(selector('[role=dialog] [aria-label="Delete habit"]'))
  await wait(
    `[...document.querySelectorAll('[role=alertdialog]')].some(dialog => dialog.textContent.includes("Удалить привычку?"))`,
  )
  await click(
    "[...document.querySelectorAll('[role=alertdialog] button')].find(b => b.textContent.trim() === 'Отмена')",
  )
  assert.equal(await attr(markOn(yesterday), "aria-pressed"), "true")
  await click(
    "[...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === 'Отмена')",
  )
  await verifyMark(markOn(yesterday), yesterday, false)
  await screenshot("habits-desktop-day")

  await navigate("/today", selector("[data-today-habits]"))
  assert(await evaluate(`!${selector("[data-today-habits] h2 + span")}`))
  const todayHeading = group(groups[0].id) + " [data-habit-heading]"
  if ((await attr(todayHeading, "aria-expanded")) === "false") await click(selector(todayHeading))
  await verifyMark(dayRow, date, false)
  await verifyMark(markOn(date), date, true)
  assert.equal(await text(`${group(groups[0].id)} [data-habit-block-summary]`), "1 / 1")
  await screenshot("today-desktop-habit-blocks")
  if ((await attr(secondHeading, "aria-expanded")) === "false") await click(selector(secondHeading))
  const secondHandle = `${group(groups[1].id)} [data-habit-toggle][draggable=true]`
  await drag(selector(secondHandle), async () => {
    const handle = await point(selector(secondHandle))
    const header = await point(selector(todayHeading))
    return { x: handle.x, y: header.y }
  })
  await saved(
    async () => (await api("habits")).find(item => item.id === habits[1].id)?.groupId === groups[0].id,
  )
  assert.equal(await text(`${group(groups[0].id)} [data-habit-block-summary]`), "1 / 2")
  await click(selector(`${group(groups[0].id)} [data-edit-group]`))
  await wait(selector("[role=dialog] input"))
  await click(
    "[...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === 'Close')",
  )
  await wait("!document.querySelector('[role=dialog]')")
  assert.equal(await attr(markOn(date), "aria-pressed"), "true")
  await click(selector(`${group(groups[0].id)} [data-habit-move]`))
  const detailsLink = `[role=dialog] a[href="/habits/${habits[0].id}"]`
  await wait(selector(detailsLink))
  await click(selector(detailsLink))
  await wait(`location.pathname === ${JSON.stringify("/habits/" + habits[0].id)}`)
  assert((await api("habits")).find(item => item.id === habits[0].id)?.completedDates.includes(date))

  await size(768)
  await navigate("/habits", selector(group(groups[0].id)))
  await click(selector(period("month")))
  await checkMatrixNesting()
  await evaluate(`(${selector(matrix + " [data-habit-matrix-row]")}).parentElement.scrollLeft = 10000`)
  assert(await evaluate(`(${selector(matrix + " [data-habit-matrix-row]")}).parentElement.scrollLeft > 0`))
  await checkMatrixNesting()
  assert(
    await evaluate(
      "document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth + 1",
    ),
  )
  await size(390)
  await wait(`!${selector(root)}`)
  await click("[...document.querySelectorAll('main button')].find(b => b.textContent.trim() === 'Неделя')")
  for (const habit of habits)
    await wait(`document.querySelector('main').innerText.includes(${JSON.stringify(habit.title)})`)
  assert.equal(await evaluate(`Boolean(${selector(toggle)})`), false)
  assert(await evaluate("document.documentElement.scrollWidth <= innerWidth"))
  assert.deepEqual(errors, [])
  console.log("habits-desktop: ok")
} finally {
  for (const habit of habits) await api("habits/" + habit.id, "DELETE").catch(() => undefined)
  for (const item of groups) await api("habit-groups/" + item.id, "DELETE").catch(() => undefined)
  close()
}
