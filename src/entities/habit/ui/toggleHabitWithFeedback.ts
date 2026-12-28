const pendingRows = new WeakSet<Element>()
const ease = "cubic-bezier(.22,.62,.36,1)"

export function toggleHabitWithFeedback(
  button: HTMLButtonElement,
  marked: boolean,
  color: string,
  outline: boolean,
  toggle: () => Promise<void>,
) {
  const row = button.closest<HTMLElement>("[data-onboarding-habit]")
  if (!row) {
    void toggle()
    return
  }
  if (pendingRows.has(row)) return

  const previous = row.querySelector("[data-habit-streak]")?.textContent
  pendingRows.add(row)
  const unlock = () => pendingRows.delete(row)
  void Promise.resolve(toggle()).then(unlock, unlock)
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !row.animate) return

  if (outline) {
    row
      .querySelector("[data-habit-icon]")
      ?.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.2)", offset: 0.39 }, { transform: "scale(1)" }],
        { duration: 480, easing: "ease-out" },
      )
    row.animate(
      [
        { backgroundColor: "transparent" },
        { backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)`, offset: 0.3 },
        { backgroundColor: "transparent" },
      ],
      { duration: 620, easing: "ease-out" },
    )
    row
      .getAnimations()
      .filter(animation => animation.id === "habit-frame")
      .forEach(animation => animation.cancel())
    row.animate(
      [
        { outlineColor: `color-mix(in srgb, ${color} 86%, transparent)` },
        { outlineColor: `color-mix(in srgb, ${color} 72%, transparent)`, offset: 0.32 },
        { outlineColor: "transparent" },
      ].map(frame => ({ ...frame, outlineStyle: "solid", outlineWidth: "2px", outlineOffset: "-2px" })),
      { duration: 640, easing: ease, id: "habit-frame" },
    )
  }

  requestAnimationFrame(() => {
    if (!row.isConnected || button.getAttribute("aria-pressed") !== String(marked)) return
    const streak = row.querySelector("[data-habit-streak]")
    if (streak && streak.textContent !== previous) {
      streak
        .getAnimations()
        .filter(animation => animation.id === "habit-streak")
        .forEach(animation => animation.cancel())
      streak.animate([{ opacity: 0.74 }, { opacity: 1 }], { duration: 170, easing: ease, id: "habit-streak" })
    }

    const indicator = button.hasAttribute("data-week-cell") ? button : row.querySelector("[data-habit-check]")
    if (!indicator) return
    indicator
      .getAnimations({ subtree: true })
      .filter(animation => animation.id.startsWith("habit-check"))
      .forEach(animation => animation.cancel())
    indicator.animate(
      marked
        ? [
            { transform: "scale(.84)", boxShadow: `0 0 0 0 ${color}` },
            {
              transform: "scale(1.17)",
              boxShadow: `0 0 0 4px color-mix(in srgb, ${color} 48%, transparent)`,
              offset: 0.38,
            },
            { transform: "scale(1)", boxShadow: "0 0 0 8px transparent" },
          ]
        : [{ transform: "scale(.85)" }, { transform: "scale(1)" }],
      { duration: marked ? 330 : 150, easing: "ease-out", id: "habit-check" },
    )
    const stroke = marked && indicator.querySelector<SVGPathElement>("svg path")
    if (stroke) {
      const length = stroke.getTotalLength()
      stroke.animate(
        [
          { strokeDasharray: length, strokeDashoffset: length },
          { strokeDasharray: length, strokeDashoffset: 0 },
        ],
        { duration: 185, easing: "ease-out", id: "habit-check-stroke" },
      )
    }
  })
}
