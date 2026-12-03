import assert from "node:assert/strict"
import fs from "node:fs/promises"
import {
  send,
  evaluate,
  wait,
  navigate,
  api,
  close,
  errors,
  pause,
  saved,
  drag,
  click,
  button,
  fill,
  screenshot,
  origin,
  qaFile,
} from "./cdp.mjs"
const passed = []
const ok = message => {
  passed.push(message)
  console.log("PASS " + message)
}
try {
  const session = await api("auth/get-session")
  assert(
    /^independence-[a-f0-9-]+@example.invalid$/.test(session?.user?.email),
    "Disposable QA session required",
  )
  const tasks = await api("tasks"),
    notes = await api("notes")
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1200,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await send("Emulation.setTouchEmulationEnabled", { enabled: false })
  const shelfToggle = "document.querySelector('[data-plan-hold] > button')"
  const weekButton = "document.querySelector('[data-calendar-desktop] [data-calendar-mode-button=week]')"
  const dateButton = "document.querySelector('[data-calendar-desktop] h1 button')"
  const untimed =
    "[...document.querySelectorAll('[data-all-day-strip] button')].find(e=>e.textContent.includes('План выбранного дня'))"
  await navigate("/calendar?view=week&date=2030-01-15", untimed)
  assert.equal(await evaluate(`${shelfToggle}.getAttribute('aria-expanded')`), "false")
  assert.equal(await evaluate(`${weekButton}.getAttribute('aria-pressed')`), "true")
  assert.equal(await evaluate(`(${untimed}).closest('[data-plan-day]').dataset.planDay`), "2030-01-15")
  assert.equal(
    await evaluate("document.querySelector('[data-calendar-toolbar]').innerText.includes('Новый план')"),
    true,
  )
  await click(untimed)
  await wait(`document.querySelector('[role=dialog] input[placeholder="Что запланировать?"]')`)
  await fill('[role="dialog"] textarea', "Черновик после ошибки календаря")
  await evaluate(`(() => {
    const fetch = window.fetch
    window.fetch = (input, init) => {
      if (init?.method === 'PATCH' && String(input).includes('/api/plans/')) {
        window.fetch = fetch
        return Promise.resolve(new Response('{"error":"QA"}', {status:500, headers:{'Content-Type':'application/json'}}))
      }
      return fetch(input, init)
    }
  })()`)
  await click(button("Сохранить"))
  await wait(`document.querySelector('[role="dialog"] [role="alert"]')`)
  assert.equal(
    await evaluate(`document.querySelector('[role="dialog"] textarea').value`),
    "Черновик после ошибки календаря",
  )
  await click(button("Сохранить"))
  await saved(async () =>
    (await api("plans")).some(plan => plan.description === "Черновик после ошибки календаря"),
  )
  await wait("!document.querySelector('[role=dialog]')")
  ok("Desktop plan editing keeps the draft after a failed save and retries")
  await click(dateButton)
  await fill('[role="dialog"] input[type="date"]', "2030-01-16")
  await click("document.querySelector('[role=dialog] button[type=submit]')")
  await wait("location.search.includes('view=week') && location.search.includes('2030-01-16')")
  ok("Desktop week has a compact header, an actionable date and untimed plans in their day columns")
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  })
  const gridFits = `(() => {
    const header = document.querySelector('[data-week-day="2030-01-16"]').getBoundingClientRect()
    const day = document.querySelector('[data-calendar-day="2030-01-16"]').getBoundingClientRect()
    const grid = document.querySelector('[data-calendar-day]').parentElement.parentElement
    return Math.abs(header.x - day.x) < 1 && grid.scrollWidth <= grid.clientWidth
  })()`
  await wait(gridFits)
  await screenshot("calendar-desktop-wide-week")
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 1200,
    deviceScaleFactor: 1,
    mobile: false,
  })
  ok("All seven desktop columns fit and line up with their headers at 1280px")
  const plan = (await api("plans")).find(p => p.title === "План 20 минут")
  assert(plan)
  await api(`plans/${plan.id}`, "PATCH", {
    patch: { onHold: false, date: "2030-01-15", time: "14:00", endTime: "14:20" },
    expectedUpdatedAt: plan.updatedAt,
  })
  const block = "[...document.querySelectorAll('[role=button]')].find(e=>e.title?.includes('План 20 минут'))"
  await navigate("/calendar?view=week&date=2030-01-15", block)
  // Resolve geometry after scrolling the source into view, just as drag() does.
  const gridPoint = async (day, hour) =>
    evaluate(
      `(()=>{(${block})?.scrollIntoView({block:'center'});const r=document.querySelector('[data-calendar-day="${day}"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.top+${hour}*64}})()`,
    )
  await drag(block, await gridPoint("2030-01-16", 15))
  await saved(async () => (await api("plans")).find(p => p.id === plan.id).date === "2030-01-16")
  let changed = (await api("plans")).find(p => p.id === plan.id)
  assert.equal(changed.time, "15:00")
  assert.equal(changed.endTime, "15:20")
  assert.equal(changed.durationMinutes, 20)
  ok("Week drag changes day/time and preserves exact 20 minutes")
  const resize = `(${block}).querySelector('.cursor-ns-resize')`
  await drag(resize, await gridPoint("2030-01-16", 16))
  await saved(async () => (await api("plans")).find(p => p.id === plan.id).endTime === "16:00")
  assert.equal((await api("plans")).find(p => p.id === plan.id).durationMinutes, 60)
  ok("Resize persists a new duration")
  await drag(block, "document.querySelector('[data-plan-hold]')")
  await saved(async () => (await api("plans")).find(p => p.id === plan.id).onHold)
  assert.equal((await api("plans")).find(p => p.id === plan.id).durationMinutes, 60)
  ok("Drag from timeline to On hold")
  const held =
    "[...document.querySelectorAll('[data-plan-hold] button')].find(e=>e.textContent.includes('План 20 минут'))"
  await click(shelfToggle)
  await wait(held)
  const fromHold = await evaluate(
    `(()=>{(${held}).scrollIntoView({block:'center'});const r=document.querySelector('[data-calendar-day="2030-01-17"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.top+15*64}})()`,
  )
  await drag(held, fromHold)
  await saved(async () => !(await api("plans")).find(p => p.id === plan.id).onHold)
  changed = (await api("plans")).find(p => p.id === plan.id)
  assert.equal(changed.date, "2030-01-17")
  assert.equal(changed.durationMinutes, 60)
  ok("Drag from On hold back into weekly schedule")
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await send("Emulation.setTouchEmulationEnabled", { enabled: true })
  const scale = "document.querySelector('[data-calendar-hour-scale] > button')"
  const scaleVisible = `${scale}?.getAttribute('aria-expanded') === 'true'`
  const holdTarget = "document.querySelector('[data-plan-hold]')"
  const grip = id => `document.querySelector('[data-plan-drag-handle="${id}"]')`
  const hourGrip = id =>
    `document.querySelector('[data-calendar-hour-scale] [data-plan-drag-handle="${id}"]')`
  const heldGrip = id => `document.querySelector('[data-held-plan-drag-handle="${id}"]')`
  const dragPreview = "document.querySelector('[data-calendar-drag-preview]')"
  const returnTarget = "document.querySelector('[data-calendar-return-target]')"
  const holdButton = "document.querySelector('[data-plan-hold] > button')"
  const dragFeedback = (target, title) => async () => {
    await wait(`${dragPreview}?.textContent.includes(${JSON.stringify(title)})`)
    await wait(`${target}?.hasAttribute('data-calendar-drop-active')`)
    assert.equal(await evaluate("window.getSelection().toString()"), "")
  }
  await navigate("/calendar?view=day&date=2030-01-17", scale)
  assert.equal(await evaluate(scaleVisible), false)
  await click(scale)
  await wait(hourGrip(plan.id))
  await drag(hourGrip(plan.id), holdTarget, true, dragFeedback(holdTarget, "План 20 минут"))
  await saved(async () => (await api("plans")).find(p => p.id === plan.id).onHold)
  ok("Touch drag by the six-dot handle moves a timed plan into On hold")
  await screenshot("calendar-mobile")
  await send("Emulation.setDeviceMetricsOverride", {
    width: 320,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  const mobile = "document.querySelector('[data-calendar-mobile]')"
  await navigate("/calendar", mobile)
  await wait("new URLSearchParams(location.search).get('view') === 'agenda'")
  ok("Mobile calendar opens in Agenda")
  await navigate("/calendar?view=agenda&date=2030-01-17", scale)
  for (const view of ["agenda", "day", "week", "month", "year", "week", "agenda", "day"]) {
    await click(`document.querySelector('[data-calendar-mode-button="${view}"]')`)
    await wait(`new URLSearchParams(location.search).get('view') === '${view}'`)
    const synced = await evaluate(`(() => {
      const panels = [...document.querySelectorAll('[data-calendar-panel]')];
      const lists = [...document.querySelectorAll('[data-calendar-list]')];
      const active = panels[0];
      return {
        panels: panels.map(panel => panel.dataset.calendarPanel),
        lists: lists.map(list => list.dataset.calendarList),
        scales: document.querySelectorAll('[data-calendar-hour-scale]').length,
        strip: Boolean(document.querySelector('[data-calendar-day-strip]')),
        month: Boolean(active?.querySelector('[data-plan-day]')),
        yearMonths: active?.querySelectorAll(':scope > div > button').length,
        loadMore: [...document.querySelectorAll('[data-calendar-mobile] button')].filter(b => b.textContent.includes('Показать ещё')).length,
        empty: [...document.querySelectorAll('[data-calendar-mobile] p')].filter(p => p.textContent === 'Ничего не запланировано').length,
      };
    })()`)
    assert.deepEqual(synced.panels, [view])
    assert.deepEqual(synced.lists, ["agenda", "day", "week"].includes(view) ? [view] : [])
    assert.equal(synced.scales, 1)
    assert.equal(synced.strip, view === "day")
    assert.equal(synced.month, view === "month")
    if (view === "year") assert.equal(synced.yearMonths, 12)
    assert.equal(synced.loadMore, view === "agenda" ? 1 : 0)
    if (view === "week") assert.equal(synced.empty, 0)
    else assert(synced.empty <= 1)
    assert.equal(await evaluate(scaleVisible), false)
    assert(await evaluate("document.documentElement.scrollWidth <= 320"))
    await click(scale)
    await wait(`document.querySelector('[data-calendar-hour-scale] [data-calendar-day="2030-01-17"]')`)
    assert(await evaluate("document.documentElement.scrollWidth <= 320"))
    await click(scale)
    await wait(`!(${scaleVisible})`)
  }
  ok("Repeated tab switches replace mobile content, keep one hour scale, and fit 320px")
  await navigate("/calendar?view=month&date=2030-01-17", scale)
  await click(`document.querySelector('[data-plan-day="2030-01-16"]')`)
  await click(scale)
  await wait(`document.querySelector('[data-calendar-hour-scale] [data-calendar-day="2030-01-16"]')`)
  ok("Month selection updates the hour scale and calendar date")
  await click(button("Новый план"))
  await fill('input[placeholder="Что запланировать?"]', "План с телефона")
  await click(button("Сохранить"))
  await saved(async () =>
    (await api("plans")).some(p => p.title === "План с телефона" && p.date === "2030-01-16"),
  )
  ok("A plan created on mobile gets the selected date")
  const listPlan = (await api("plans")).find(p => p.title === "План с телефона")
  for (const view of ["agenda", "day", "week", "month", "year"]) {
    const current = (await api("plans")).find(p => p.id === listPlan.id)
    if (current.onHold) {
      await api(`plans/${listPlan.id}`, "PATCH", {
        patch: {
          onHold: false,
          date: "2030-01-16",
          time: view === "year" ? "14:00" : null,
          endTime: view === "year" ? "15:00" : null,
        },
        expectedUpdatedAt: current.updatedAt,
      })
    }
    await navigate(`/calendar?view=${view}&date=2030-01-16`, scale)
    if (view === "year") await click(scale)
    const handle = view === "year" ? hourGrip(listPlan.id) : grip(listPlan.id)
    await wait(handle)
    await drag(handle, holdTarget, true, dragFeedback(holdTarget, listPlan.title))
    await saved(async () => (await api("plans")).find(p => p.id === listPlan.id).onHold)
    const held = (await api("plans")).find(p => p.id === listPlan.id)
    assert.equal(held.date, null)
    assert.equal(held.durationMinutes, listPlan.durationMinutes)
  }
  ok("Six-dot handles move plans to On hold on all five mobile tabs")
  await navigate("/calendar?view=day&date=2030-01-19", scale)
  await click(holdButton)
  await wait(returnTarget)
  await drag(heldGrip(listPlan.id), returnTarget, true, dragFeedback(returnTarget, listPlan.title))
  await saved(async () => {
    const updated = (await api("plans")).find(p => p.id === listPlan.id)
    return !updated.onHold && updated.date === "2030-01-19" && updated.time === null
  })
  await wait(`!(${dragPreview}) && !document.querySelector('[data-calendar-drop-active]')`)
  ok("The held grip previews the drop, returns to the selected date, and clears feedback")
  await drag(grip(listPlan.id), holdTarget, true, dragFeedback(holdTarget, listPlan.title))
  await saved(async () => (await api("plans")).find(p => p.id === listPlan.id).onHold)
  await click(scale)
  const selectedColumn = `document.querySelector('[data-calendar-hour-scale] [data-calendar-day="2030-01-19"]')`
  await wait(selectedColumn)
  const slot = () =>
    evaluate(`(() => {
    const column = ${selectedColumn}
    const viewport = column.closest('.overflow-auto')
    viewport.scrollIntoView({block:'end'})
    viewport.scrollTop = 6 * 64
    const rect = column.getBoundingClientRect()
    return {x: rect.left + rect.width / 2, y: rect.top + 9 * 64 + 2}
  })()`)
  await drag(heldGrip(listPlan.id), slot, true, dragFeedback(selectedColumn, listPlan.title))
  await saved(async () => {
    const updated = (await api("plans")).find(p => p.id === listPlan.id)
    return (
      !updated.onHold &&
      updated.date === "2030-01-19" &&
      updated.time === "09:00" &&
      updated.durationMinutes === listPlan.durationMinutes
    )
  })
  ok("The held grip can place a plan into a highlighted time slot")
  await navigate("/calendar?view=year&date=2030-01-17", scale)
  await click(
    `[...document.querySelectorAll('[data-calendar-mobile] button')].find(e=>e.textContent.startsWith('февраль'))`,
  )
  await wait(
    "new URLSearchParams(location.search).get('date') === '2030-02-01' && new URLSearchParams(location.search).get('view') === 'month'",
  )
  assert.equal(await evaluate(scaleVisible), false)
  ok("A month in Year opens its Month view with the hour scale closed")
  const habitsToggle = "document.querySelector('[data-calendar-habits-toggle]')"
  const habitsList = "document.querySelector('[data-calendar-habits-list]')"
  await wait(habitsToggle)
  assert.equal(await evaluate(`Boolean(${habitsList})`), false)
  await click(habitsToggle)
  await wait(habitsList)
  await click(`document.querySelector('[data-calendar-panel] [data-plan-day="2030-02-02"]')`)
  await wait(`!(${habitsList})`)
  assert.equal(await evaluate(`${habitsToggle}.getAttribute('aria-expanded')`), "false")
  ok("Month habits expand on demand and collapse when the date changes")

  await send("Emulation.setCPUThrottlingRate", { rate: 4 })
  await click(`document.querySelector('[data-calendar-panel] [aria-label="Add plan"]')`)
  const inlineForm = "document.querySelector('[data-calendar-inline-form]')"
  await wait(inlineForm)
  assert.equal(await evaluate(`${inlineForm}.style.height`), "")
  await fill('input[placeholder="Что запланировать?"]', "Проверка формы месяца")
  await click(button("Сохранить"))
  await saved(async () =>
    (await api("plans")).some(p => p.title === "Проверка формы месяца" && p.date === "2030-02-02"),
  )
  const quickPlan = (await api("plans")).find(p => p.title === "Проверка формы месяца")
  await click(`${grip(quickPlan.id)}?.parentElement.querySelector('[aria-label="Edit task"]')`)
  await click(button("Удалить"))
  await click(
    `[...document.querySelectorAll('[role=alertdialog] button')].find(b=>b.textContent.trim()==='Удалить')`,
  )
  await saved(async () => !(await api("plans")).some(p => p.id === quickPlan.id))
  await send("Emulation.setCPUThrottlingRate", { rate: 1 })
  ok("Month inline form saves and deletes a plan under CPU throttling without animating height")

  await click(button("Сегодня"))
  await wait(`(() => {
    const date=new Date()
    const today=[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
    const params=new URLSearchParams(location.search)
    return params.get('view')==='day' && params.get('date')===today
  })()`)
  ok("The mobile Today button goes to today's Day view")
  assert(await evaluate("document.documentElement.scrollWidth<=390"))
  assert.deepEqual(await api("tasks"), tasks)
  assert.deepEqual(await api("notes"), notes)
  ok("Calendar gestures leave tasks and notes unchanged; mobile width fits")
  assert.equal(errors.length, 0)
  await fs.writeFile(
    qaFile("mytracker-calendar-gestures-results.json"),
    JSON.stringify({ origin, passed, errors }, null, 2),
  )
  console.log(JSON.stringify({ passed: passed.length, errors: errors.length }))
} catch (error) {
  console.error(error.message)
  await screenshot("calendar-failure")
  process.exitCode = 1
} finally {
  close()
}
