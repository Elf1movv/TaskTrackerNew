import { useLayoutEffect, useRef, useState } from "react"

// A compact notebook row has a 28px handle, 12px padding and a divider.
// Use this baseline, not the current page's height: wrapping titles and
// switching pages must not change the page boundaries.
export function notebookCapacity(height: number, header: number) {
  const pager = 57
  const rows = Math.floor((height - header - pager - 2) / 41)
  return Math.min(15, Math.max(7, rows))
}

export function useNotebookCapacity(descriptionOpen: boolean, order: readonly string[]) {
  const boardRef = useRef<HTMLDivElement>(null)
  const [pageSize, setPageSize] = useState(8)

  useLayoutEffect(() => {
    const board = boardRef.current
    if (!board || typeof ResizeObserver === "undefined") return
    const notes = board.querySelector<HTMLElement>('[data-block="notes"]')
    const header = notes?.querySelector<HTMLElement>("[data-notes-header]")
    if (!header || !notes) return
    const peers = Array.from(board.querySelectorAll<HTMLElement>(":scope > [data-block]")).filter(
      el => el !== notes,
    )
    const slot = Number(notes.dataset.slot)

    function measure() {
      if (!board || !header) return
      const available = window.innerHeight - 180
      let target = 0
      if (board.clientWidth >= 700) {
        const height = (index: number) =>
          peers.find(el => Number(el.dataset.slot) === index)?.offsetHeight ?? 0
        const gap = parseFloat(getComputedStyle(board).rowGap) || 16
        if (!descriptionOpen) {
          target = Math.max(
            ...peers
              .filter(el => el.dataset.block === "goals" || el.dataset.block === "reminders")
              .map(el => el.offsetHeight),
          )
        } else if (slot === 0) {
          target = height(1) + gap + height(2)
        } else if (slot === 1 || slot === 2) {
          target = Math.max(0, height(0) - gap - height(3 - slot))
        }
      }
      setPageSize(notebookCapacity(Math.min(available, target || available), header.offsetHeight))
    }

    const observer = new ResizeObserver(measure)
    for (const el of [board, header, ...peers]) observer.observe(el)
    window.addEventListener("resize", measure)
    measure()
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [descriptionOpen, order])

  return { boardRef, pageSize }
}
