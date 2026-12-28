import { ProgressRing } from "@/shared/ui/progress-ring"
import { ChevronLeft } from "lucide-react"
import { useState, useEffect, useLayoutEffect, useRef } from "react"

import { Button as B } from "@/shared/ui/button"
import { Input } from "@/shared/ui/input"
import { Toggle } from "@/shared/ui/toggle"
import { Checkbox } from "@/shared/ui/checkbox"
import { DateTimeField } from "@/shared/ui/date-time-field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select"
import { Popover, PopoverTrigger, PopoverContent } from "@/shared/ui/popover"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/dialog"
import {
  Target,
  ListChecks,
  Plus,
  ChevronRight,
  ChevronDown,
  Ellipsis,
  Grid2x2,
  Folder,
  ArrowUpRight,
  Pencil,
  CheckCheck,
  Search,
} from "lucide-react"
import "./BoardPreview.css"
import { useIsMobile } from "@/shared/ui/use-mobile"
type Goal = { title: string; cat: string; id: number }
type Item = {
  id: number
  title: string
  goal: number | null
  priority: string
  date: string | null
  cat: string
  box: string
  done: boolean
  kids: Item[]
}
type Draft = Item & { field?: string; parent?: number; isGoal?: boolean }
const extra = ["Здоровье", "Финансы", "Учёба", "Семья", "Покупки"]
const cats = ["Проекты", "Дом", "Личное", "Работа"]
const colors = [
  "#7b8ef3",
  "#35b497",
  "#d99a49",
  "#bc80cd",
  "#25a2a4",
  "#be8757",
  "#648cea",
  "#c0758c",
  "#689358",
]
const boxes = ["Вне Матрицы", "Сделать", "Запланировать", "Делегировать", "Отложить"]
const priorities = ["Высокий", "Средний", "Низкий"]
const day = (n = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString("sv-SE")
}
const dateText = (d: string | null) =>
  !d
    ? "Без срока"
    : d === day()
      ? "Сегодня"
      : d === day(1)
        ? "Завтра"
        : d.split("-").reverse().slice(0, 2).join(".")
const seedGoals = ["Запустить MyTracker", "Переезд", "Пробежать 10 км"].map((title, id) => ({
  title,
  id,
  cat: cats[id],
}))
function item(
  title: string,
  goal: number | null = null,
  priority = 1,
  delta: number | null = null,
  kids: string[] = [],
  id = 0,
): Item {
  return {
    title,
    goal,
    id,
    priority: priorities[priority],
    date: delta === null ? null : day(delta),
    cat: seedGoals[goal ?? -1]?.cat || "Работа",
    box: boxes[0],
    done: false,
    kids: kids.map((k, j) => ({
      ...item(k.replace(/^\+/, ""), goal, 1, null, [], 100 + id * 10 + j),
      done: k.startsWith("+"),
    })),
  }
}
const seed = (
  [
    [
      "Подготовить лендинг",
      0,
      0,
      0,
      ["+Собрать скриншоты", "Написать заголовок", "Проверить мобильную версию"],
    ],
    ["Заказать машину", 1, 0, 0, ["+Сравнить цены", "Подтвердить время"]],
    ["Ответить на письмо", null, 1, -1],
    ["Согласовать макеты", 0, 1, 1],
    ["Собрать вещи", 1, 1, 1, ["+Упаковать книги", "Подписать коробки"]],
    ["Пробежать 5 км", 2, 2, 1],
    ["Записаться на старт", 2, 2, null],
    ["Заказать визитки", null, 2, null],
    ["Передать ключи", 1, 1, 4],
    ["Проверить аналитику", 0, 1, null],
    ["Выбрать кроссовки", 2, 1, null],
    ["Выбрать тариф", 0, 1, null],
    ["Уточнить маршрут", 2, 1, null],
    ["Настроить уведомления", 0, 0, null],
    ["Записать ролик", 0, 2, null],
    ["Получить договор", 1, 1, null],
    ["Составить план тренировок", 2, 1, null],
  ] as [string, number | null, number, number | null, string[]?][]
).map((r, i) => item(r[0], r[1], r[2], r[3], r[4], i))
seed[0].box = boxes[1]
seed[1].box = boxes[2]
seed.slice(-3).forEach(i => (i.done = true))
const read = () => (location.hash.startsWith("#goal") ? "goals" : "tasks")
function preferred(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem("mt-preview30") || "{}") || {}
  } catch {
    return {}
  }
}
function Pick({
  name,
  value,
  choices,
  set,
}: {
  name: string
  value: string
  choices: string[]
  set: (v: string) => void
}) {
  return (
    <div className="pick28">
      <small>{name}</small>
      <Select value={value} onValueChange={set}>
        <SelectTrigger aria-label={name}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map(v => (
            <SelectItem key={v} value={v}>
              {v}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
export default function BoardPreview({ exit }: { exit: () => void }) {
  const [key, mode] = useState(read)
  const [goals, update] = useState(seedGoals),
    [items, set] = useState(seed),
    [g, select] = useState(0)
  const [draft, edit] = useState<Draft | null>(null),
    [fold, toggle] = useState([1, 2]),
    [expanded, expand] = useState<number[]>([]),
    [history, show] = useState(false)
  const [filter, category] = useState("Все"),
    [q, search] = useState(""),
    [page, turn] = useState(0)
  const [confirm, ask] = useState<Item | null>(null),
    [pop, menu] = useState<number | null>(null)
  const [prefs, remember] = useState<Record<string, boolean>>(() =>
      location.hash === "#goals-board" ? { ...preferred(), goalsMobile: true } : preferred(),
    ),
    [many, setMany] = useState(false),
    [full, unfold] = useState<number[]>([]),
    [highlight, point] = useState<number | null>(null)
  const mobile = useIsMobile(),
    G = key === "goals",
    profile = key + (mobile ? "Mobile" : "Desktop")
  const alt = !!prefs[profile],
    v = G ? (alt ? (mobile ? 3 : 2) : 1) : alt ? 2 : 1
  function choose(b: boolean) {
    const next = { ...prefs, [profile]: b }
    remember(next)
    turn(0)
    try {
      localStorage.setItem("mt-preview30", JSON.stringify(next))
    } catch {
      return
    }
  }
  useEffect(() => {
    const on = () => {
      mode(read())
      menu(null)
      edit(null)
    }
    window.addEventListener("hashchange", on)
    return () => window.removeEventListener("hashchange", on)
  }, [])
  useEffect(() => {
    if (highlight == null) return
    const el = document.getElementById((G ? "goal-" : "task-") + highlight)
    el?.scrollIntoView?.({ block: "center" })
    const timer = setTimeout(() => point(null), 2400)
    return () => clearTimeout(timer)
  }, [key, highlight, G])

  const tabs = (arr: string[], val: string, fn: (x: string) => void) => (
    <div className="tabs28">
      {arr.map(x => (
        <button
          key={x}
          aria-pressed={val === x}
          onClick={e => {
            fn(x)
            e.currentTarget.scrollIntoView?.({ inline: "nearest", block: "nearest" })
          }}
        >
          {x}
        </button>
      ))}
    </div>
  )
  const byGoal = (id: number) => items.filter(i => i.goal === id)
  const goal = goals.find(h => h.id === g) ?? goals[0]
  const rail = useRef<HTMLDivElement>(null),
    activeIndex = useRef(0)
  const index = goals.findIndex(h => h.id === g)
  useLayoutEffect(() => {
    activeIndex.current = index
  }, [index])
  function destination(list: HTMLDivElement, card: Element) {
    return Math.max(0, Math.min((card as HTMLElement).offsetLeft, list.scrollWidth - list.clientWidth))
  }
  function moveTo(n: number) {
    const list = rail.current
    const card = list?.children[n]
    if (!list || !card) return
    list.scrollLeft = destination(list, card)
    select(goals[n].id)
  }
  useLayoutEffect(() => {
    if (!G || v !== 3) return
    const list = rail.current
    if (!list) return
    const align = () => {
      const card = list.children[activeIndex.current]
      if (card) list.scrollLeft = destination(list, card)
    }
    align()
    let width = list.clientWidth
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(() => {
      if (list.clientWidth !== width) {
        width = list.clientWidth
        align()
      }
    })
    observer.observe(list)
    return () => observer.disconnect()
  }, [G, v, goals.length, mobile])
  function followSwipe(e: React.UIEvent<HTMLDivElement>) {
    const list = e.currentTarget
    const targets = Array.from(list.children, card => destination(list, card))
    const n = targets.reduce(
      (best, x, j) => (Math.abs(list.scrollLeft - x) < Math.abs(list.scrollLeft - targets[best]) ? j : best),
      0,
    )
    select(goals[n].id)
  }
  const prog = (id: number) => {
    const rows = byGoal(id)
    return Math.round(
      (100 *
        rows.reduce(
          (n, i) => n + (i.kids.length ? i.kids.filter(k => k.done).length / i.kids.length : Number(i.done)),
          0,
        )) /
        (rows.length || 1),
    )
  }
  const track = (id: number) => (
    <div className="meter28">
      <div
        style={{
          width: prog(id) + "%",
          background: colors[[...cats, ...extra].indexOf(goals.find(h => h.id === id)?.cat ?? cats[0])],
        }}
      />
    </div>
  )
  const cat = (c: string) => (
    <span className="cat28">
      <i style={{ background: colors[[...cats, ...extra].indexOf(c)] }} />
      {c}
    </span>
  )
  const change = (array: number[], x: number) =>
    array.includes(x) ? array.filter(y => y !== x) : [...array, x]
  function patch(ids: number[], data: Partial<Item>) {
    const linked = items.filter(i => ids.includes(i.id) && i.goal !== null).map(i => i.goal)
    if (data.cat) update(goals.map(h => (linked.includes(h.id) ? { ...h, cat: data.cat ?? h.cat } : h)))
    set(
      items.map(i => {
        const d = ids.includes(i.id) ? data : data.cat && linked.includes(i.goal) ? { cat: data.cat } : null
        if (!d) return i
        return { ...i, ...d, kids: (d.kids || i.kids).map(k => ({ ...k, cat: d.cat || i.cat })) }
      }),
    )
  }
  function child(i: Item, k?: Item) {
    edit(k ? { ...k, parent: i.id } : { ...item("", i.goal), id: -1, parent: i.id, cat: i.cat })
  }
  function add(id: number | null = null) {
    edit({
      ...item("", id),
      id: -1,
      cat: goals.find(h => h.id === id)?.cat || (filter === "Все" ? "Работа" : filter),
    })
  }
  function save() {
    if (!draft) return
    if (draft.isGoal) {
      const h = { id: Date.now(), title: draft.title.trim(), cat: draft.cat }
      update([h, ...goals])
      select(h.id)
      toggle(fold.filter(n => n !== h.id))
    } else {
      const { parent, ...fields } = draft
      const x = { ...fields, id: fields.id < 0 ? Date.now() : fields.id, title: fields.title.trim() }
      if (parent != null) {
        const i = items.find(r => r.id === parent)
        if (!i) return
        const kids = x.id === fields.id ? i.kids.map(k => (k.id === x.id ? x : k)) : [...i.kids, x]
        patch([parent], { kids, done: kids.every(k => k.done) })
        expand([...new Set([...expanded, parent])])
      } else if (fields.id < 0) {
        set([x, ...items])
        turn(0)
        category("Все")
        search("")
      } else patch([x.id], x)
    }
    edit(null)
  }
  function done(i: Item, k?: Item) {
    if (k) {
      const kids = i.kids.map(t => (t.id === k.id ? { ...t, done: !t.done } : t))
      patch([i.id], { kids, done: kids.every(t => t.done) })
    } else if (i.kids.length && !i.done) ask(i)
    else patch([i.id], { done: !i.done, kids: i.kids.map(k => ({ ...k, done: false })) })
  }
  const action = (x: Item, field: string) => {
    menu(null)
    edit({ ...x, field })
  }
  const more = (i: Item) => (
    <Popover open={pop === i.id} onOpenChange={b => menu(b ? i.id : -1)}>
      <PopoverTrigger asChild>
        <B variant="ghost" size="icon" aria-label={"Действия · " + i.title}>
          <Ellipsis />
        </B>
      </PopoverTrigger>
      <PopoverContent className="menu28" align="end">
        {(
          [
            ["cat", "Сменить категорию", Folder],
            ["box", "Добавить в Матрицу", Grid2x2],
            ["edit", "Изменить", Pencil],
          ] as const
        ).map(([f, t, I]) => (
          <B key={f} variant="ghost" onClick={() => action(i, f)}>
            <I />
            {t}
          </B>
        ))}
      </PopoverContent>
    </Popover>
  )

  function kids(i: Item, always = false) {
    if (!always && !expanded.includes(i.id)) return null
    return (
      <div className="kids28">
        {i.kids.map(k => (
          <div key={k.id}>
            <Checkbox checked={k.done} aria-label={k.title} onCheckedChange={() => done(i, k)} />
            <button className={k.done ? "strike28" : ""} onClick={() => child(i, k)}>
              {k.title}
            </button>
          </div>
        ))}
        <button className="add28" onClick={() => child(i)}>
          <Plus />
          Добавить подзадачу
        </button>
      </div>
    )
  }
  function check(i: Item) {
    return <Checkbox aria-label={i.title} checked={i.done} onCheckedChange={() => done(i)} />
  }
  function counter(i: Item) {
    return (
      i.kids.length > 0 && (
        <button
          className="counter28"
          aria-expanded={expanded.includes(i.id)}
          onClick={() => expand(change(expanded, i.id))}
        >
          {i.kids.filter(k => k.done).length}/{i.kids.length}
          {expanded.includes(i.id) ? <ChevronDown /> : <ChevronRight />}
        </button>
      )
    )
  }
  const link = (i: Item) => {
    const target = i.goal
    return target !== null ? (
      <button
        className="goal28"
        onClick={() => {
          select(target)
          toggle(fold.filter(x => x !== target))
          if (byGoal(target).indexOf(i) >= 3) unfold([...new Set([...full, target])])
          point(i.id)
          mode("goals")
        }}
      >
        <Target />
        {goals.find(h => h.id === target)?.title}
      </button>
    ) : (
      <small>—</small>
    )
  }
  const categories = many
    ? [...cats, ...extra]
    : [...cats, ...extra.filter(c => items.some(i => i.cat === c) || goals.some(h => h.cat === c))]
  const filtered = items.filter(
    i =>
      (filter === "Все" || i.cat === filter) &&
      [i.title, ...i.kids.map(k => k.title), goals.find(h => h.id === i.goal)?.title]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  )
  const order = (rows: Item[]) =>
    v === 2 && !G ? rows.sort((x, y) => (x.date || "9999").localeCompare(y.date || "9999")) : rows
  const active = order(filtered.filter(i => !i.done)),
    archive = filtered.filter(i => i.done)
  const p = Math.min(page, Math.max(0, Math.ceil(active.length / 8) - 1)),
    visible = active.slice(p * 8, p * 8 + 8)
  const groupName = (d: string | null) =>
    !d ? "Без срока" : d < day() ? "Просрочено" : d <= day(1) ? dateText(d) : "Далее"
  function toTask(i: Item) {
    const all = items.filter(x => !x.done)
    if (prefs["tasks" + (mobile ? "Mobile" : "Desktop")])
      all.sort((x, y) => (x.date || "9999").localeCompare(y.date || "9999"))
    category("Все")
    search("")
    show(i.done)
    turn(i.done ? 0 : Math.floor(all.indexOf(i) / 8))
    point(i.id)
    mode("tasks")
  }
  function fields(x: Draft, fn: (d: Draft) => void) {
    const pickField = (name: string, f: "cat" | "priority" | "box", choices: string[]) => (
      <Pick name={name} value={x[f]} choices={choices} set={val => fn({ ...x, [f]: val })} />
    )
    return (
      <>
        {(!x.field || x.field === "edit") && (
          <>
            <Input
              aria-label="Название"
              placeholder="Название"
              value={x.title}
              onChange={e => fn({ ...x, title: e.target.value })}
            />
            {!x.isGoal && (
              <>
                {pickField("Приоритет", "priority", priorities)}
                <DateTimeField
                  date={x.date}
                  placeholder="Выбрать срок"
                  onDateChange={date => fn({ ...x, date })}
                />
              </>
            )}
          </>
        )}
        {x.parent == null && x.field !== "box" && (
          <>
            {pickField("Категория", "cat", categories)}
            {x.goal != null && <small>Категория изменится у всей связанной цели и её задач.</small>}
          </>
        )}
        {!x.isGoal && x.field !== "cat" && pickField("Матрица", "box", boxes)}
      </>
    )
  }
  function task(i: Item) {
    return (
      <div key={i.id} id={"task-" + i.id} className={"task28 " + (highlight === i.id ? "sel28" : "")}>
        <div className="tr28">
          {check(i)}
          <div className="subject28">
            <button className={i.done ? "strike28" : ""} onClick={() => edit(i)}>
              {i.title}
            </button>
            {counter(i)}
            {i.box !== boxes[0] && (
              <span title={i.box} aria-label={i.box} className="ink28">
                <Grid2x2 />
              </span>
            )}
          </div>
          <button className="category28" onClick={() => action(i, "cat")}>
            {cat(i.cat)}
          </button>
          <div className="rel28">{link(i)}</div>
          {alt && (
            <small className="due28" data-overdue={!i.done && !!i.date && i.date < day()}>
              {dateText(i.date)}
            </small>
          )}
          {more(i)}
        </div>
        {kids(i)}
      </div>
    )
  }
  const viewSwitch = (
    <Toggle size="sm" variant="outline" className="view30" pressed={alt} onPressedChange={choose}>
      {G ? "Доска" : "Дата"}
    </Toggle>
  )
  const tasks = (
    <>
      <div className="head28">
        <h1>
          Задачи <small>{active.length}</small>
        </h1>
        {viewSwitch}
        <B onClick={() => add()}>
          <Plus />
          Добавить задачу
        </B>
      </div>
      <div className="filter28">
        {tabs(["Все", ...categories], filter, x => {
          category(x)
          turn(0)
        })}
        <div className="search28">
          <Search />
          <Input
            placeholder="Поиск задач"
            aria-label="Поиск"
            value={q}
            onChange={e => {
              search(e.target.value)
              turn(0)
            }}
          />
        </div>
      </div>
      <div className="panel28">
        <div className="tr28 cols28">
          <span />
          <span>Задача</span>
          <span>Категория</span>
          <span>Цель</span>
          {alt && <span>Дата</span>}
        </div>
        {v === 2
          ? [...new Set(visible.map(i => groupName(i.date)))].map(n => (
              <div className="dategroup29" key={n}>
                <h3>{n}</h3>
                {visible.filter(i => groupName(i.date) === n).map(task)}
              </div>
            ))
          : visible.map(task)}
        {!visible.length && <p className="empty29">Задач не найдено</p>}
      </div>
      {active.length > 8 && (
        <div className="pager28">
          <B variant="ghost" disabled={!p} onClick={() => turn(p - 1)}>
            Назад
          </B>
          {p + 1} / {Math.ceil(active.length / 8)}
          <B variant="ghost" disabled={(p + 1) * 8 >= active.length} onClick={() => turn(p + 1)}>
            Далее
          </B>
        </div>
      )}
      <button className="archive28" aria-expanded={history} onClick={() => show(!history)}>
        <CheckCheck />
        Выполненные ({archive.length}){history ? <ChevronDown /> : <ChevronRight />}
      </button>
      {history && archive.map(task)}
    </>
  )
  function branch(i: Item) {
    return (
      <div key={i.id} id={"goal-" + i.id} className={"branch28 " + (highlight === i.id ? "sel28" : "")}>
        <div className="node28">
          {check(i)}
          <button className={"name28 " + (i.done ? "strike28" : "")} onClick={() => edit(i)}>
            {i.title}
          </button>
          {v === 3 && <small className="cardMeta30">{i.done ? "Выполнено" : dateText(i.date)}</small>}
          {counter(i)}
          <B
            variant="ghost"
            size="icon"
            title="Открыть в задачах"
            aria-label={"Открыть в задачах · " + i.title}
            onClick={() => toTask(i)}
          >
            <ArrowUpRight />
          </B>
          <B
            variant="ghost"
            size="icon"
            title="Добавить подзадачу"
            aria-label={"Добавить подзадачу · " + i.title}
            onClick={() => child(i)}
          >
            <Plus />
          </B>
        </div>
        {kids(i)}
      </div>
    )
  }
  function group(h: Goal) {
    const rows = byGoal(h.id),
      hide = v === 1 && fold.includes(h.id)
    const plus = (
      <button className="add28" onClick={() => add(h.id)}>
        <Plus />
        Добавить задачу
      </button>
    )
    const tone = colors[[...cats, ...extra].indexOf(h.cat)]
    return (
      <article key={h.id} style={{ "--tone": tone } as React.CSSProperties} aria-label={h.title}>
        {v === 3 ? (
          <div className="boardTitle30">
            <div>
              {cat(h.cat)}
              <h2>{h.title}</h2>
              <small>
                Выполнено {rows.filter(i => i.done).length} из {rows.length}
              </small>
            </div>
            <div className="ring30">
              <ProgressRing
                progress={prog(h.id)}
                color={tone}
                labelColor="var(--foreground)"
                trackColor="color-mix(in srgb,var(--tone) 17%,transparent)"
                animate
              />
            </div>
          </div>
        ) : (
          <div className="gh28">
            {v === 1 ? (
              <button aria-expanded={!hide} onClick={() => toggle(change(fold, h.id))}>
                {hide ? <ChevronRight /> : <ChevronDown />}
                {h.title}
              </button>
            ) : (
              <h2>{h.title}</h2>
            )}
            {cat(h.cat)}
            <small>
              {rows.filter(i => i.done).length} из {rows.length}
            </small>
            {track(h.id)}
            <b>{prog(h.id)}%</b>
          </div>
        )}
        {!hide && (
          <div className="details28">
            {v === 2 && plus}
            {(v === 3 && !full.includes(h.id) ? rows.slice(0, 3) : rows).map(branch)}
            {v === 3 && rows.length > 3 && (
              <button
                className="more29"
                aria-expanded={full.includes(h.id)}
                onClick={() => unfold(change(full, h.id))}
              >
                {full.includes(h.id) ? "Свернуть" : "Показать ещё " + (rows.length - 3)}
              </button>
            )}
            {v !== 2 && plus}
          </div>
        )}
      </article>
    )
  }
  const goalsPage = (
    <>
      <div className="head28">
        <h1>
          Цели <small>{goals.length}</small>
        </h1>
        {viewSwitch}
        <B onClick={() => edit({ ...item(""), isGoal: true, title: "", cat: cats[0] })}>
          <Plus />
          Добавить цель
        </B>
      </div>
      {v === 3 && (
        <div className="boardNav30">
          <B
            variant="outline"
            size="icon"
            aria-label="Предыдущая цель"
            disabled={index <= 0}
            onClick={() => moveTo(index - 1)}
          >
            <ChevronLeft />
          </B>
          <span aria-live="polite">
            Цель {index + 1} из {goals.length}
          </span>
          <B
            variant="outline"
            size="icon"
            aria-label="Следующая цель"
            disabled={index === goals.length - 1}
            onClick={() => moveTo(index + 1)}
          >
            <ChevronRight />
          </B>
        </div>
      )}
      <div
        className="goals28"
        ref={rail}
        role={v === 3 ? "region" : undefined}
        aria-label={v === 3 ? "Доска целей" : undefined}
        onScroll={v === 3 ? followSwipe : undefined}
        key={v}
      >
        {v === 2 ? (
          <>
            <aside>
              {goals.map(h => (
                <button key={h.id} aria-pressed={g === h.id} onClick={() => select(h.id)}>
                  {h.title}
                  <small>{prog(h.id)}%</small>
                  {track(h.id)}
                </button>
              ))}
            </aside>
            {group(goal)}
          </>
        ) : (
          goals.map(group)
        )}
      </div>
    </>
  )
  return (
    <div id="board-preview">
      <header>
        <small>Макет 30 · Демо-данные</small>
        <B variant="outline" onClick={exit}>
          К моим задачам
        </B>
      </header>
      <nav>
        <a
          aria-current={!G}
          href="#tasks"
          onClick={e => {
            e.preventDefault()
            mode("tasks")
          }}
        >
          <ListChecks />
          Задачи
        </a>
        <a
          aria-current={G}
          href="#goals"
          onClick={e => {
            e.preventDefault()
            mode("goals")
          }}
        >
          <Target />
          Цели
        </a>
      </nav>
      <div className="frame28">
        <div className={G ? "g" + v : alt ? "t1 dated30" : "t1 plain30"}>{G ? goalsPage : tasks}</div>
      </div>
      <footer>
        {!G && (
          <div className="options30">
            <B
              variant="outline"
              size="sm"
              aria-pressed={many}
              onClick={() => {
                if (many && extra.includes(filter)) {
                  category("Все")
                  turn(0)
                }
                setMany(!many)
              }}
            >
              {many ? "Вернуть короткий ряд" : "Проверить длинный ряд категорий"}
            </B>
          </div>
        )}
        Демо · Задачи сбрасываются при перезагрузке. Выбранный вид запоминается отдельно для ПК и телефона.
      </footer>
      <Dialog open={!!draft} onOpenChange={b => !b && edit(null)}>
        {draft && (
          <DialogContent className="edit28">
            <DialogTitle>
              {draft.isGoal
                ? "Добавить цель"
                : draft.field === "cat"
                  ? "Сменить категорию"
                  : draft.field === "box"
                    ? "Матрица"
                    : draft.parent != null
                      ? "Подзадача"
                      : draft.id < 0
                        ? "Добавить задачу"
                        : "Изменить задачу"}
            </DialogTitle>
            <DialogDescription>
              {draft.title || goals.find(h => h.id === draft.goal)?.title || "Самостоятельная запись"}
            </DialogDescription>
            {fields(draft, edit)}
            <B disabled={!draft.title.trim()} onClick={save}>
              Сохранить
            </B>
          </DialogContent>
        )}
      </Dialog>
      <Dialog open={!!confirm} onOpenChange={b => !b && ask(null)}>
        {confirm && (
          <DialogContent>
            <DialogTitle>Завершить все подзадачи?</DialogTitle>
            <DialogDescription>{confirm.title}</DialogDescription>
            <B
              onClick={() => {
                patch([confirm.id], { done: true, kids: confirm.kids.map(k => ({ ...k, done: true })) })
                ask(null)
              }}
            >
              Завершить все
            </B>
            <B variant="outline" onClick={() => ask(null)}>
              Отмена
            </B>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}
