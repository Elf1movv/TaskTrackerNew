// Standalone source passed to node -e over pinned SSH. Only stdin contains secrets.
const fs = require("node:fs")
const { randomUUID } = require("node:crypto")
function check(ok) { if (!ok) throw Error("Configuration rejected") }
function save(home, uid, input, io = fs) {
  check(input.length <= 4096)
  const cfg = JSON.parse(input)
  check(cfg.format === "zip" && cfg.enabled === false && cfg.zipEnabled === false &&
    Number.isSafeInteger(cfg.chatId) && cfg.chatId > 0 && typeof cfg.token === "string" &&
    /^\d+:[\w-]{25,}$/.test(cfg.token) && typeof cfg.zipPassword === "string" &&
    cfg.zipPassword.trim().length >= 16 && cfg.zipPassword.length <= 256 &&
    cfg.zipPassword !== cfg.token && Object.keys(cfg).length === 6)
  function directory(path, create, privateDir) {
    if (create) {
      try { io.mkdirSync(path, { mode: 0o700 }) }
      catch (err) { if (err.code !== "EEXIST") throw err }
    }
    const st = io.lstatSync(path)
    check(st.isDirectory() && st.uid === uid && !(st.mode & (privateDir ? 0o077 : 0o022)))
  }
  directory(home, false, false)
  directory(home + "/.config", true, false)
  const dir = home + "/.config/mytracker"
  directory(dir, true, true)
  const dest = dir + "/telegram.json"
  const tmp = dir + "/.pending-" + randomUUID()
  const fd = io.openSync(tmp, "wx", 0o600)
  try {
    try {
      io.writeFileSync(fd, input)
      io.fsyncSync(fd)
    } finally { io.closeSync(fd) }
    io.linkSync(tmp, dest) // atomic, fails if dest already exists (including symlinks)
  } finally { io.unlinkSync(tmp) }
  const stat = io.lstatSync(dest)
  check(stat.isFile() && stat.uid === uid && (stat.mode & 0o777) === 0o600 &&
    stat.nlink === 1 && io.readFileSync(dest, "utf8") === input)
}
if (process.argv[1] === "bind-control" && process.argv.length === 2) {
  check(process.platform === "linux" && process.getuid() !== 0 && process.cwd() === "/home/deploy")
  process.umask(0o077)
  save("/home/deploy", process.getuid(), fs.readFileSync(0, "utf8"))
  console.log("verified")
}
module.exports = save