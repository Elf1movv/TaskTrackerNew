import type { Target } from "../timer"
export const openRequest = "mytracker:open-pomodoro"
export function openPomodoro(target: Target) {
  window.dispatchEvent(new CustomEvent(openRequest, { detail: target }))
}
