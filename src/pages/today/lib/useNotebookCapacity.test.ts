import { expect, it } from "vitest"
import { notebookCapacity } from "./useNotebookCapacity"

it("uses the available space after the notebook header and pager", () => {
  expect(notebookCapacity(320, 120)).toBe(7)
  expect(notebookCapacity(590, 120)).toBe(10)
  expect(notebookCapacity(590, 162)).toBe(9)
  expect(notebookCapacity(1600, 120)).toBe(15)
})
