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
  await navigate("/calendar?view=day&date=2030-01-17", scale)
  assert.equal(await evaluate(scaleVisible), false)
  await click(scale)
  await wait(hourGrip(plan.id))
  await drag(hourGrip(plan.id), holdTarget, true)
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
    await drag(handle, holdTarget, true)
    await saved(async () => (await api("plans")).find(p => p.id === listPlan.id).onHold)
    const held = (await api("plans")).find(p => p.id === listPlan.id)
    assert.equal(held.date, null)
    assert.equal(held.durationMinutes, listPlan.durationMinutes)
  }
  ok("Six-dot handles move plans to On hold on all five mobile tabs")
  await navigate("/calendar?view=year&date=2030-01-17", scale)
  await click(
    `[...document.querySelectorAll('[data-calendar-mobile] button')].find(e=>e.textContent.startsWith('февраль'))`,
  )
  await wait(
    "new URLSearchParams(location.search).get('date') === '2030-02-01' && new URLSearchParams(location.search).get('view') === 'month'",
  )
  assert.equal(await evaluate(scaleVisible), false)
  ok("A month in Year opens its Month view with the hour scale closed")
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
