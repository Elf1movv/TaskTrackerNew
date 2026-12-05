export function animateTaskMove(button: HTMLButtonElement, taskId: string) {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
  const row = button.closest<HTMLElement>("[data-task-id]")
  const main = row?.closest("main")
  if (!row?.animate || !main) return

  const rect = row.getBoundingClientRect()
  const ghost = row.cloneNode(true) as HTMLElement
  ghost.removeAttribute("data-task-id")
  ghost.querySelectorAll("[id]").forEach(element => element.removeAttribute("id"))
  ghost.inert = true
  ghost.setAttribute("aria-hidden", "true")
  Object.assign(ghost.style, {
    position: "fixed",
    zIndex: "20",
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    margin: "0",
    background: "var(--card)",
    pointerEvents: "none",
  })

  requestAnimationFrame(() => {
    // The optimistic update has moved the real row. No movement is needed
    // when the button was used in a place that keeps the row in view.
    if (row.isConnected || !main.isConnected) return
    document.body.append(ghost)
    const leave = ghost.animate(
      [
        { opacity: 1, transform: "translateY(0)" },
        { opacity: 0, transform: "translateY(-4px)" },
      ],
      { duration: 170, easing: "ease-out" },
    )
    void leave.finished.then(
      () => ghost.remove(),
      () => ghost.remove(),
    )

    const next = main.querySelector<HTMLElement>(`[data-task-id="${CSS.escape(taskId)}"]`)
    next?.animate(
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 210, easing: "ease-out", id: "task-arrival" },
    )
  })
}
