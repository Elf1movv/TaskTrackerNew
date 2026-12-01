export const POINTER_DRAG_FEEDBACK = "calendar-pointer-drag-feedback"

export interface PointerDragFeedback {
  id: string
  x: number
  y: number
}

export function publishPointerDragFeedback(feedback: PointerDragFeedback | null) {
  window.dispatchEvent(new CustomEvent(POINTER_DRAG_FEEDBACK, { detail: feedback }))
}
