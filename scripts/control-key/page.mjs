import { protect, checkFile } from "./key.mjs"

const $ = id => document.getElementById(id)
let url, expected, busy = false
function reset() {
  if (url) URL.revokeObjectURL(url)
  url = expected = undefined
  $("download").removeAttribute("href")
  for (const id of ["pass", "confirm", "unlock", "file", "public"]) $(id).value = ""
  $("saved").hidden = $("result").hidden = true
  $("start").hidden = false
  $("status").textContent = ""
}
function lock(value, message) {
  busy = value
  $("fields").disabled = value || navigator.onLine
  $("status").textContent = message
}
function ready() {
  if (busy) return false
  if (!window.isSecureContext || !crypto.subtle || navigator.onLine) {
    $("status").textContent = "Откройте страницу по HTTPS, затем отключите Wi-Fi и мобильный интернет."
    return false
  }
  return true
}
$("create").onclick = async () => {
  if (!ready()) return
  const p = $("pass").value
  if (p.trim().length < 16 || p !== $("confirm").value) {
    $("status").textContent = "Введите дважды одинаковую длинную фразу, минимум 16 символов."
    return
  }
  lock(true, "Создаём ключ и защищаем его паролем…")
  try {
    const data = await protect(p)
    if (navigator.onLine) throw Error()
    expected = data.recipient
    url = URL.createObjectURL(new Blob([data.bytes], { type: "application/octet-stream" }))
    $("download").href = url
    $("download").download = "mytracker-" + crypto.randomUUID().slice(0, 8) + ".key.age"
    $("start").hidden = true
    $("saved").hidden = false
    lock(false, "Сохраните файл, затем выберите его ниже для проверки.")
  } catch {
    reset()
    lock(false, "Не удалось создать файл. Убедитесь, что сеть выключена и памяти достаточно.")
  } finally { $("pass").value = $("confirm").value = "" }
}
$("verify").onclick = async () => {
  if (!ready()) return
  $("result").hidden = true
  $("public").value = ""
  lock(true, "Проверяем файл…")
  try {
    const recipient = await checkFile($("file").files[0], $("unlock").value, expected)
    if (navigator.onLine) throw Error()
    $("public").value = recipient
    $("result").hidden = false
    lock(false, "Файл открыт. Сохраните ещё одну копию отдельно от телефона.")
  } catch {
    lock(false, "Проверка не прошла. Проверьте сеть, файл и пароль. Сохранённый файл не изменён.")
  } finally { $("unlock").value = "" }
}
$("file").onchange = () => {
  $("public").value = ""
  $("result").hidden = true
  $("status").textContent = ""
}
$("copy").onclick = async () => {
  if (!ready() || !$("public").value) return
  try {
    await navigator.clipboard.writeText($("public").value)
    $("status").textContent = "Скопирован только открытый ключ."
  } catch {
    $("public").select()
    $("status").textContent = "Скопируйте выделенный открытый ключ вручную."
  }
}
$("clear").onclick = reset
window.addEventListener("pagehide", reset)
function network() {
  $("fields").disabled = navigator.onLine || busy
}
window.addEventListener("offline", network)
window.addEventListener("pageshow", network)
window.addEventListener("online", () => {
  network()
  reset()
  $("status").textContent = "Сеть включена. Поля очищены. Сохранённый файл можно проверить снова."
})
reset()