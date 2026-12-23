import { spawnSync } from "node:child_process"
import { resolvePrivateChat, telegram } from "../telegram-backup.mjs"
import { pathToFileURL } from "node:url"

export async function binding({ token, zipPassword, code }, call) {
  if (!/^\d+:[\w-]{25,}$/.test(token ?? "") || token === zipPassword || !/^[a-f0-9]{32}$/i.test(code ?? "")) {
    throw Error("Invalid settings")
  }
  const chatId = await resolvePrivateChat({ code, zipPassword }, call)
  const chat = await call("getChat", { chat_id: String(chatId) })
  if (chat?.type !== "private" || chat.id !== chatId) throw Error("Unexpected chat")
  return { token, chatId, format: "zip", zipPassword, enabled: false, zipEnabled: false }
}

async function main() {
  const { CONTROL_TOKEN: token, CONTROL_CODE: code, CONTROL_ZIP_PASSWORD: zipPassword } = process.env
  if (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REF !== "refs/heads/control-bind-once") throw Error()
  const config = await binding({ token, code, zipPassword }, (method, fields) => telegram(token, method, fields))
  const { DEPLOY_KEY, HOST, LOGIN, RUNNER_TEMP } = process.env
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
    console.error("Binding unconfirmed. Check before retrying.")
    process.exitCode = 1
  })
}