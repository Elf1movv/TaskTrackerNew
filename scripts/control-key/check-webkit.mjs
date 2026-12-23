import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { readFile, mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Decrypter } from "age-encryption"
import { webkit } from "playwright"

// Disposable runner only. Never read a user-provided key or access Telegram.
assert(process.platform === "linux" && process.env.GITHUB_ACTIONS === "true")
process.umask(0o077)
const root = await mkdtemp(join(process.env.RUNNER_TEMP, "control-key-check-"))
const url = "https://control.invalid/"
const html = await readFile("control-key.html", "utf8")
const password = randomBytes(32).toString("base64url")
const binary = process.env.AGE_BINARY
const run = (args, input) => execFileSync(binary, args, {
  cwd: root, env: { HOME: root, PATH: "/usr/bin:/bin" }, input,
  stdio: ["pipe", "pipe", "pipe"], timeout: 30000,
})
let browser
let stage = "startup"
let requests = 0

async function checkLock(page, locked) {
  stage = locked ? "online fieldset" : "offline fieldset"
  assert.equal(await page.locator("#fields").evaluate(el => el.disabled), locked)
  for (const id of ["pass", "confirm", "create", "file", "unlock", "verify"]) {
    stage = (locked ? "locked " : "unlocked ") + id
    assert.equal(await page.locator("#" + id).evaluate(el => el.matches(":disabled")), locked)
  }
}

async function open() {
  stage = "browser context"
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true,
    serviceWorkers: "block", acceptDownloads: true,
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(90000)
  await ctx.route("**/*", route => {
    if (route.request().url() === url && route.request().isNavigationRequest()) {
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: html })
    }
    requests++
    return route.abort()
  })
  // The container has no network interface beyond loopback. Model phone
  // connectivity independently, keeping request blocking in place throughout.
  stage = "install simulated network state"
  await page.addInitScript(() => {
    let online = true
    Object.defineProperty(navigator, "onLine", { get: () => online })
    window.setTestNetwork = value => {
      online = value
      window.dispatchEvent(new Event(value ? "online" : "offline"))
    }
  })
  stage = "local navigation"
  await page.goto(url)
  stage = "simulated online state"
  assert.ok(await page.evaluate(() => navigator.onLine))
  stage = "secure context"
  assert.ok(await page.evaluate(() => window.isSecureContext))
  stage = "web crypto"
  assert.ok(await page.evaluate(() => !!crypto.subtle))
  await checkLock(page, true)
  stage = "simulated offline unlock"
  await page.evaluate(() => window.setTestNetwork(false))
  assert.ok(await page.evaluate(() => !navigator.onLine))
  await checkLock(page, false)
  return page
}

try {
  assert.match(run(["--version"]).toString().trim(), /^v?1\.4\.0$/)
  browser = await webkit.launch()
  stage = "first session"
  const first = await open()
  stage = "generation"
  await first.fill("#pass", password)
  await first.fill("#confirm", password)
  await first.click("#create")
  await first.waitForSelector("#saved")
  assert.equal(await first.inputValue("#pass"), "")
  stage = "download"
  const [download] = await Promise.all([first.waitForEvent("download"), first.click("#download")])
  const file = join(root, "fixture.key.age")
  await download.saveAs(file)
  const encrypted = await readFile(file)
  assert.ok(!encrypted.includes("AGE-SECRET-KEY") && encrypted.length < 16384)
  await first.context().close()

  stage = "incorrect password"
  const second = await open()
  stage = "wrong password rejection"
  await second.setInputFiles("#file", file)
  await second.fill("#unlock", password + "x")
  await second.click("#verify")
  await second.waitForFunction(() => document.querySelector("#status").textContent.includes("не прошла"))
  assert.equal(await second.inputValue("#public"), "")
  stage = "reopen"
  await second.fill("#unlock", password)
  await second.click("#verify")
  await second.waitForSelector("#result")
  const recipient = await second.inputValue("#public")
  assert.ok(/^age1pq1[023456789acdefghjklmnpqrstuvwxyz]{1952}$/.test(recipient))
  assert.equal(await second.inputValue("#unlock"), "")
  stage = "simulated reconnect cleanup"
  await second.evaluate(() => window.setTestNetwork(true))
  await checkLock(second, true)
  stage = "reconnect result cleanup"
  await second.waitForFunction(() => document.querySelector("#result").hidden)
  assert.equal(await second.inputValue("#public"), "")
  assert.equal(requests, 0)
  await second.context().close()

  stage = "age CLI"
  const fixture = Buffer.from("MyTracker Control fixture\nSELECT 1;\n")
  const archive = run(["-r", recipient], fixture)
  const dec = new Decrypter()
  dec.addPassphrase(password)
  const identity = await dec.decrypt(encrypted)
  try {
    await writeFile(join(root, "sample.age"), archive, { flag: "wx" })
    assert.ok(run(["-d", "-i", "-", "sample.age"], identity).equals(fixture))
  } finally { identity.fill(0) }
  console.log("::notice::WebKit simulated network, generation, download, wrong password, reopen and age 1.4 round trip passed")
} catch {
  console.error("::error::Synthetic browser check failed at " + stage)
  process.exitCode = 1
} finally {
  try { await browser?.close() } finally { await rm(root, { force: true, recursive: true }) }
}