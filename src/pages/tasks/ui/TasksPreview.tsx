import { useState, useEffect, useMemo } from "react"
import { Button as B } from "@/shared/ui/button"
import { Checkbox } from "@/shared/ui/checkbox"
import { Input } from "@/shared/ui/input"
import { Textarea } from "@/shared/ui/textarea"
import { DateTimeField } from "@/shared/ui/date-time-field"
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/shared/ui/select"
import { Target, Timer, Plus, Bell, ListChecks, X } from "lucide-react"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/dialog"
import { ChevronRight, ChevronLeft, ChevronDown, Trash2, Search, CheckCheck } from "lucide-react"
import "./TasksPreview.css"

const quadrants = ["Сделать", "Запланировать", "Делегировать", "Отложить"]
const blank = {
  title: "",
  note: "",
  priority: "Средний",
  category: "Личное",
  date: null,
  time: null,
  box: "Вне Матрицы",
  done: false,
}
const cats = ["Дом", "Работа", "Личное"],
  none = "Без цели"
type Item = {
  id: number
  title: string
  category: string
  goal: string
  kids: Item[]
  done: boolean
  priority: string
  note: string
  box: string
  date: string | null
  time: string | null
  old?: number | null
  stamp?: string
  finished?: number
}
type Draft = Item & { parent?: Item | null }
const goals: Record<string, string> = { Переезд: "Дом", "Запустить MyTracker": "Работа" }
const seed = [
  "Организовать перевозку",
  "Согласовать макеты",
  "Купить лампу",
  "Передать ключи",
  "Подготовить презентацию",
  "Записаться к стоматологу",
  "Заказать интернет",
  "Обновить портфолио",
  "Купить билеты",
  "Собрать документы",
  "Выбрать фотографии",
  "Заказать продукты",
  "Забронировать столик",
  "Проверить отчёт",
  "Забрать заказ",
  "Оплатить счета",
  "Обсудить сроки",
  "Записаться на курс",
  "Починить полку",
  "Составить смету",
  "Вернуть книги",
  "Полить цветы",
  "Ответить на письмо",
  "Купить подарок",
]
const make = (title: string, id: number, goal = none): Item => ({
  ...blank,
  id,
  title,
  goal,
  category: goals[goal] || cats[id % 3],
  kids: [],
})
const initial = seed.map((s, i) =>
  make(s, i, i === 0 || i === 3 ? "Переезд" : i === 1 || i === 4 ? "Запустить MyTracker" : none),
)
initial[0].kids = ["Заказать машину", "Согласовать время"].map((s, i) => make(s, 50 + i, "Переезд"))
initial[0].priority = "Высокий"
const sampleTime = Date.now()
initial[0].date = new Date(sampleTime).toLocaleDateString("sv-SE")
initial[1].date = initial[0].date
const size = 8
const fmt = (s: number) => [Math.floor(s / 60), s % 60].map(n => String(n).padStart(2, "0")).join(":")
function Pager({
  page,
  count,
  limit,
  onPage,
}: {
  page: number
  count: number
  limit: number
  onPage: (page: number) => void
}) {
  const max = Math.ceil(count / limit)
  return (
    count > 0 && (
      <div className="pager">
        <small>
          {page * limit + 1}–{Math.min(count, (page + 1) * limit)} из {count}
        </small>
        <B variant="outline" aria-label="Назад" disabled={!page} onClick={() => onPage(page - 1)}>
          <ChevronLeft />
        </B>
        <span>
          {page + 1} / {max}
        </span>
        <B variant="outline" aria-label="Далее" disabled={page + 1 >= max} onClick={() => onPage(page + 1)}>
          <ChevronRight />
        </B>
      </div>
    )
  )
}
// Локальная имитация сервера. Старые записи создаются только для запрошенной страницы.
function archivePage(offset: number, recent: Item[], restored: number[]) {
  const result = recent.slice(offset, offset + 10)
  let skip = Math.max(0, offset - recent.length)
  for (let n = 0; n < 27 && result.length < 10; n++) {
    if (restored.includes(n)) continue
    if (skip) {
      skip--
      continue
    }
    result.push({
      ...make(["Отправить отчёт", "Проверить расходы", "Подвести итоги недели"][n % 3], 100 + n),
      old: n,
      done: true,
      stamp: new Date(sampleTime - (n + 1) * 86400000).toLocaleDateString("ru"),
    })
  }
  return result
}
export default function TasksPreview({ exit }: { exit: () => void }) {
  const [items, set] = useState(initial),
    [draft, edit] = useState<Draft | null>(null),
    [goal, view] = useState(""),
    [available, list] = useState(Object.keys(goals))
  const [page, turn] = useState(0),
    [cat, filter] = useState("Все"),
    [q, search] = useState(""),
    [expanded, expand] = useState<number | null>(null)
  const [confirm, ask] = useState<Item | "delete" | null>(null),
    [keep, choose] = useState<number[]>([]),
    [remove, flag] = useState(false)
  const [history, show] = useState(false),
    [hp, flip] = useState(0),
    [restored, restore] = useState<number[]>([])
  const [seen, mark] = useState<string[]>([])
  const [focus, start] = useState<{ title: string; end: number | null; left?: number } | null>(null),
    [now, tick] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const recent = useMemo(
    () => items.filter(i => i.done).sort((a, b) => (b.finished ?? 0) - (a.finished ?? 0)),
    [items],
  )
  const count = recent.length + 27 - restored.length
  const current = Math.min(hp, Math.max(0, Math.ceil(count / 10) - 1))
  const rows = useMemo(
    () => (history && !goal ? archivePage(current * 10, recent, restored) : []),
    [history, current, recent, goal, restored],
  )
  const match = (i: Item) =>
    [i.title, i.goal, ...i.kids.map(x => x.title)].join(" ").toLowerCase().includes(q.trim().toLowerCase())
  const all = items.filter(i =>
    goal
      ? i.goal === goal
      : !i.done && (cat === "Все" || cat === i.category || (cat === none && i.goal === none)) && match(i),
  )
  const p = Math.min(page, Math.max(0, Math.ceil(all.length / size) - 1))
  const progress = Math.round(
    (100 *
      all.reduce(
        (a, i) => a + (i.kids.length ? i.kids.filter(k => k.done).length / i.kids.length : Number(i.done)),
        0,
      )) /
      (all.length || 1),
  )
  function route(g: string) {
    view(g)
    show(false)
    turn(0)
    filter("Все")
    search("")
    expand(null)
  }
  function replace(i: Item) {
    if (i.kids.length) i = { ...i, done: i.kids.every(k => k.done) }
    set(items.map(x => (x.id === i.id ? { ...i, finished: i.done ? Date.now() : undefined } : x)))
  }
  function toggle(i: Item, parent: Item | null) {
    if (i.old != null) {
      restore([...restored, i.old])
      set([{ ...i, old: null, done: false }, ...items])
      return
    }
    if (parent)
      return replace({ ...parent, kids: parent.kids.map(k => (k === i ? { ...k, done: !k.done } : k)) })
    if (i.kids.length && !i.done) return ask(i)
    replace({ ...i, done: !i.done, kids: i.kids.map(k => ({ ...k, done: false })) })
  }
  function save() {
    if (!draft) return
    const { parent, ...data } = draft
    const category = goals[data.goal] || data.category
    const next = {
      ...data,
      title: data.title.trim(),
      category,
      id: data.id < 0 ? Date.now() : data.id,
      kids: data.kids.map(k => ({ ...k, goal: data.goal, category })),
    }
    if (parent) {
      replace({
        ...parent,
        kids: data.id < 0 ? [...parent.kids, next] : parent.kids.map(k => (k.id === data.id ? next : k)),
      })
      expand(parent.id)
    } else if (data.id < 0) {
      set([next, ...items])
      turn(0)
      search("")
      filter("Все")
    } else replace(next)
    edit(null)
  }
  function deleteGoal() {
    set(
      items.flatMap(i =>
        i.goal !== goal
          ? [i]
          : remove && !keep.includes(i.id)
            ? []
            : [{ ...i, goal: none, kids: i.kids.map(k => ({ ...k, goal: none })) }],
      ),
    )
    list(available.filter(g => g !== goal))
    ask(null)
    route("")
  }
  function pick(label: string, key: "priority" | "category" | "goal" | "box", values: string[]) {
    if (!draft) return null
    return (
      <div>
        <small>{label}</small>
        <Select value={draft[key]} onValueChange={v => edit({ ...draft, [key]: v })}>
          <SelectTrigger aria-label={label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {values.map(v => (
              <SelectItem key={v} value={v}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    )
  }
  function row(i: Item, parent: Item | null = null, old = false): React.ReactNode {
    const open =
      expanded === i.id ||
      (expanded === null && !!q && i.kids.some(k => k.title.toLowerCase().includes(q.toLowerCase())))
    return (
      <div key={i.id} className={parent ? "child" : "entry"}>
        <div className="line">
          <Checkbox aria-label={i.title} checked={i.done} onCheckedChange={() => toggle(i, parent)} />
          <div className="preview-title">
            {old ? (
              <span className="line-through text-muted-foreground">{i.title}</span>
            ) : (
              <button
                className={i.done ? "line-through text-muted-foreground" : ""}
                onClick={() => edit({ ...i, parent })}
              >
                {i.title}
              </button>
            )}
            {!old && i.box !== blank.box && <small>{i.box}</small>}
          </div>
          <span className="preview-category">
            <span>
              <i style={{ background: ["#27aa93", "#598add", "#a580d4"][cats.indexOf(i.category)] }} />
              {i.category}
            </span>
          </span>
          <div className="preview-goal">
            {i.goal !== none ? (
              <button onClick={() => route(i.goal)}>
                <Target size={14} />
                {i.goal}
              </button>
            ) : (
              <span aria-label="Без цели">—</span>
            )}
          </div>
          <div className="preview-date">
            {old ? (
              i.stamp || "Сегодня"
            ) : i.date ? (
              <>
                {i.date === initial[0].date ? "Сегодня" : i.date.split("-").reverse().join(".")}
                {i.time && " · " + i.time}
              </>
            ) : (
              "—"
            )}
          </div>
          <span className="preview-priority">{old ? "" : i.priority}</span>
          <div className="preview-tools">
            {!old && !parent && i.kids.length > 0 && (
              <B
                variant="outline"
                aria-label="Подзадачи"
                aria-expanded={open}
                onClick={() => expand(open ? -1 : i.id)}
              >
                {i.kids.filter(k => k.done).length}/{i.kids.length}
                {open ? <ChevronDown /> : <ChevronRight />}
              </B>
            )}
            {!old && !i.done && (
              <B
                variant="ghost"
                aria-label={"Помодоро · " + i.title}
                onClick={() => {
                  tick(Date.now())
                  start({ title: i.title, end: Date.now() + 1500000 })
                }}
              >
                <Timer />
              </B>
            )}
          </div>
        </div>
        {!old && open && (
          <div className="tree">
            {i.kids.map(k => row(k, i))}
            <B
              variant="ghost"
              onClick={() => edit({ ...make("", -1, i.goal), category: i.category, parent: i })}
            >
              <Plus />
              Добавить подзадачу
            </B>
          </div>
        )}
      </div>
    )
  }
  const remaining = focus?.end ? Math.max(0, Math.ceil((focus.end - now) / 1000)) : (focus?.left ?? 0)
  return (
    <div className="task-preview mx-auto max-w-6xl px-3 pt-4 pb-10 lg:px-8">
      <header>
        <span>Макет 27 · Демонстрационные данные</span>
        <B variant="outline" onClick={exit}>
          К моим задачам
        </B>
      </header>
      <nav>
        <B variant={!goal ? "default" : "ghost"} onClick={() => route("")}>
          <ListChecks />
          Задачи
        </B>
        {available.map(g => (
          <B key={g} variant={goal === g ? "default" : "ghost"} onClick={() => route(g)}>
            <Target />
            {g}
          </B>
        ))}
      </nav>
      {items
        .flatMap(i => [i, ...i.kids])
        .map(i => {
          const key = i.id + "@" + i.date + i.time
          return (
            i.time &&
            i.date &&
            !i.done &&
            !seen.includes(key) &&
            new Date(i.date + "T" + i.time).getTime() <= now && (
              <aside key={key} role="alert">
                <Bell />
                {i.title}
                <B variant="outline" onClick={() => mark([...seen, key])}>
                  Понятно
                </B>
              </aside>
            )
          )
        })}
      {focus && (
        <aside>
          <Timer />
          {focus.title} · {fmt(remaining)}
          <B
            variant="outline"
            onClick={() =>
              start(
                focus.end
                  ? { ...focus, left: remaining, end: null }
                  : { ...focus, end: Date.now() + remaining * 1000 },
              )
            }
          >
            {focus.end ? "Пауза" : "Продолжить"}
          </B>
          <B variant="ghost" aria-label="Стоп" onClick={() => start(null)}>
            <X />
          </B>
        </aside>
      )}
      <section>
        <div className="hero">
          <div>
            <small>{goal ? "ЦЕЛЬ · " + goals[goal] : "АКТИВНЫЕ · " + all.length}</small>
            <h1>{goal || "Задачи"}</h1>
          </div>
          <B onClick={() => edit(make("", -1, goal || none))}>
            <Plus />
            Добавить
          </B>
        </div>
        {goal ? (
          <>
            <strong>{progress}%</strong>
            <div className="track">
              <div style={{ width: progress + "%" }} />
            </div>
          </>
        ) : (
          <>
            <div className="tabs">
              {["Все", ...cats, none].map(c => (
                <button
                  key={c}
                  aria-pressed={cat === c}
                  onClick={() => {
                    filter(c)
                    turn(0)
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="find">
              <Search size={17} />
              <Input
                aria-label="Поиск"
                placeholder="Поиск по задачам, подзадачам и целям"
                value={q}
                onChange={e => {
                  search(e.target.value)
                  expand(null)
                  turn(0)
                }}
              />
            </div>
          </>
        )}
        <div id="active">
          <div className="line columns" aria-hidden="true">
            <span />
            <span>Задача</span>
            <span>Категория</span>
            <span>Цель</span>
            <span>Срок</span>
            <span>Приоритет</span>
          </div>
          {all.slice(p * size, p * size + size).map(i => row(i))}
        </div>
        {!all.length && <small>Задач нет</small>}
        <Pager
          page={p}
          count={all.length}
          limit={size}
          onPage={v => {
            turn(v)
            document.getElementById("active")?.scrollIntoView?.()
          }}
        />
        {goal && (
          <B
            variant="ghost"
            className="hot"
            onClick={() => {
              ask("delete")
              flag(false)
              choose([])
            }}
          >
            <Trash2 />
            Удалить цель
          </B>
        )}
      </section>
      {!goal && (
        <section id="archive">
          <button
            className="bar"
            aria-expanded={history}
            onClick={() => {
              show(!history)
              flip(0)
            }}
          >
            <CheckCheck />
            Выполненные ({count}){history ? <ChevronDown /> : <ChevronRight />}
          </button>
          {history && (
            <>
              <small>Все категории · Сначала последние</small>
              {rows.map(i => row(i, null, true))}
              <Pager
                page={current}
                count={count}
                limit={10}
                onPage={v => {
                  flip(v)
                  document.getElementById("archive")?.scrollIntoView?.()
                }}
              />
            </>
          )}
        </section>
      )}
      <Dialog open={!!draft} onOpenChange={v => !v && edit(null)}>
        {draft && (
          <DialogContent className="task-preview-editor">
            <DialogTitle>
              {draft.parent ? "Подзадача" : draft.id >= 0 ? "Изменить задачу" : "Добавить задачу"}
            </DialogTitle>
            <DialogDescription>{draft.parent?.title || "Цель можно выбрать позже"}</DialogDescription>
            <Input
              autoFocus
              aria-label="Название"
              placeholder="Название"
              value={draft.title}
              onChange={e => edit({ ...draft, title: e.target.value })}
            />
            <Textarea
              aria-label="Описание"
              placeholder="Описание"
              value={draft.note}
              onChange={e => edit({ ...draft, note: e.target.value })}
            />
            {!draft.parent && pick("Цель", "goal", [none, ...available])}
            <div className="fields">
              {pick("Приоритет", "priority", ["Низкий", "Средний", "Высокий"])}
              {draft.goal === none && !draft.parent ? (
                pick("Категория", "category", cats)
              ) : (
                <small>Категория · {goals[draft.goal] || draft.category}</small>
              )}
            </div>
            <small>Срок и время напоминания</small>
            <DateTimeField
              date={draft.date}
              time={draft.time}
              placeholder="Выбрать дату"
              onDateChange={date => edit(d => d && { ...d, date, time: date ? d.time : null })}
              onTimeChange={time => edit(d => d && { ...d, time })}
            />
            {pick("Матрица", "box", [blank.box, ...quadrants])}
            <div className="actions">
              <B disabled={!draft.title.trim() || (!!draft.time && !draft.date)} onClick={save}>
                Сохранить
              </B>
              <B variant="ghost" onClick={() => edit(null)}>
                Отмена
              </B>
            </div>

            {!draft.parent &&
              draft.id >= 0 &&
              JSON.stringify({ ...draft, parent: undefined }) ===
                JSON.stringify(items.find(i => i.id === draft.id)) && (
                <B
                  variant="outline"
                  onClick={() =>
                    edit({
                      ...make("", -1, draft.goal),
                      category: draft.category,
                      parent: items.find(i => i.id === draft.id),
                    })
                  }
                >
                  <Plus />
                  Добавить подзадачу
                </B>
              )}
          </DialogContent>
        )}
      </Dialog>
      <Dialog open={!!confirm} onOpenChange={v => !v && ask(null)}>
        {confirm && (
          <DialogContent className="task-preview-editor">
            {confirm === "delete" ? (
              <>
                <DialogTitle>Удалить цель «{goal}»?</DialogTitle>
                <DialogDescription>
                  Цель исчезнет. По умолчанию все задачи и подзадачи останутся в категории «{goals[goal]}».
                </DialogDescription>
                <label>
                  <Checkbox checked={remove} onCheckedChange={v => flag(v === true)} />
                  Удалить задачи вместе с целью
                </label>
                {remove && (
                  <>
                    <b>Какие задачи оставить?</b>
                    <small>Подзадачи сохранятся вместе с задачей.</small>
                    {all.map(i => (
                      <label key={i.id}>
                        <Checkbox
                          checked={keep.includes(i.id)}
                          onCheckedChange={v => choose(v ? [...keep, i.id] : keep.filter(x => x !== i.id))}
                        />
                        {i.title}
                      </label>
                    ))}
                  </>
                )}
                <B variant="destructive" onClick={deleteGoal}>
                  Удалить цель{remove ? " и задач · " + (all.length - keep.length) : ""}
                </B>
              </>
            ) : (
              <>
                <DialogTitle>Завершить все подзадачи?</DialogTitle>
                <DialogDescription>
                  «{confirm.title}» и оставшиеся подзадачи ({confirm.kids.filter(k => !k.done).length}) будут
                  отмечены выполненными.
                </DialogDescription>
                <B
                  onClick={() => {
                    replace({ ...confirm, kids: confirm.kids.map(k => ({ ...k, done: true })) })
                    ask(null)
                  }}
                >
                  Завершить все
                </B>
              </>
            )}
            <B variant="outline" onClick={() => ask(null)}>
              Отмена
            </B>
          </DialogContent>
        )}
      </Dialog>
      <footer>Демонстрационные данные · При выходе изменения сбросятся</footer>
    </div>
  )
}
