import { spawnSync } from "node:child_process"
import { resolvePrivateChat, telegram } from "../telegram-backup.mjs"
import { pathToFileURL } from "node:url"

export async function binding({ token, zipPassword, code }, call, report = () => {}) {
  report("bot token format")
  token = token?.trim()
  if (!/^\d+:[\w-]{25,}$/.test(token ?? "")) throw Error("Invalid token")
  report("pairing code format")
  code = code?.trim()
  if (!/^[a-z0-9]{32}$/i.test(code ?? "")) throw Error("Invalid code")
  report("ZIP password format")
  if (typeof zipPassword !== "string" || zipPassword.trim().length < 16 || zipPassword.length > 256 ||
      zipPassword.trim() === token || zipPassword.trim() === code) throw Error("Invalid password")
  call ??= (method, fields) => telegram(token, method, fields)
  report("private command")
  const chatId = await resolvePrivateChat({ code, zipPassword }, call)
  report("private chat verification")
  const chat = await call("getChat", { chat_id: String(chatId) })
  if (chat?.type !== "private" || chat.id !== chatId) throw Error("Unexpected chat")
  return { token, chatId, format: "zip", zipPassword, enabled: false, zipEnabled: false }
}

let stage = "runner"
async function main() {
  const { CONTROL_TOKEN: token, CONTROL_CODE: code, CONTROL_ZIP_PASSWORD: zipPassword } = process.env
  if (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REF !== "refs/heads/control-bind-once") throw Error()
  const config = await binding({ token, code, zipPassword },
    undefined, value => { stage = value })
  stage = "deployment credentials"
  const { DEPLOY_KEY, HOST, LOGIN, RUNNER_TEMP } = process.env
  if (!DEPLOY_KEY || !HOST || !LOGIN || !RUNNER_TEMP) throw Error()
  stage = "SSH or exclusive save"
  const result = spawnSync("/bin/bash", ["scripts/control-zip/bind-remote.sh"], {
    input: JSON.stringify(config), timeout: 60000,
    env: { PATH: "/usr/bin:/bin", DEPLOY_KEY, HOST, LOGIN, RUNNER_TEMP },
    stdio: ["pipe", "pipe", "ignore"],
  })
  if (result.status !== 0 || result.stdout?.toString().trim() !== "verified") throw Error()
  console.log("Private settings verified. Delivery disabled.")
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(() => {
    console.error("::error::Binding unconfirmed at " + stage)
    process.exitCode = 1
  })
}