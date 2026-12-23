import { spawnSync } from "node:child_process"
import { lstatSync, writeFileSync, readFileSync, renameSync, realpathSync } from "node:fs"
import { config } from "../telegram-backup.mjs"

const cfg = "/home/deploy/.config/mytracker/telegram.json"
const app = "/home/deploy/mytracker-control-zip-v1"
const line = "15 3 * * * /usr/bin/flock -n " + app + "/delivery.lock /usr/bin/node " +
  app + "/control-zip/daily.mjs --daily >> " + app + "/delivery.log 2>&1"
function check(ok) { if (!ok) throw Error() }
function cron(args, input) {
  const r = spawnSync("/usr/bin/crontab", args, { input, encoding:"utf8", timeout:10000 })
  check(r.status === 0)
  return r.stdout
}
function activate() {
  process.umask(0o077)
  check(process.cwd() === app && realpathSync(app) === app)
  const options = config()
  check(options.enabled === false && options.zipEnabled === false && options.format === "zip")
  check(lstatSync(cfg).nlink === 1)
  const original = cron(["-l"])
  check(/^0\s+3\s+\*\s+\*\s+\*\s+(?:\/bin\/bash\s+)?\/home\/deploy\/backup-db\.sh(?:\s|$)/m.test(original))
  check(!/daily\.mjs|telegram-backup\.mjs|mytracker-control-zip|^\s*(?:CRON_TZ|TZ)\s*=/m.test(original))
  const next = original + (original.endsWith("\n") ? "" : "\n") + line + "\n"
  const content = JSON.stringify({...options, enabled:true, zipEnabled:true})
  const tmp = cfg + ".activating"
  writeFileSync(tmp, content, {mode:0o600, flag:"wx", flush:true})
  check(cron(["-l"]) === original)
  cron(["-"], next)
  check(cron(["-l"]) === next)
  check(JSON.stringify(config()) === JSON.stringify(options))
  renameSync(tmp, cfg)
  check(readFileSync(cfg, "utf8") === content && (lstatSync(cfg).mode & 0o777) === 0o600)
  console.log("scheduled")
}
try { activate() } catch { process.exitCode = 1 }