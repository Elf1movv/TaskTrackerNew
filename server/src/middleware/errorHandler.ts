import { STATUS_CODES } from "node:http"
import type { ErrorRequestHandler } from "express"
import { requestLogArea } from "../lib/requestLogArea.js"

// Express 5 forwards a rejected promise from an async route handler to this
// automatically (Router awaits the handler and calls next(err) on rejection)
// — no extra wrapper around route handlers is needed for that to work.
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // body-parser's own "entity.too.large" error (a request over one of
  // app.ts's per-route JSON size limits) already carries the correct 413
  // on itself — without this, an oversized body looked identical to a
  // genuine server bug (500) instead of the client's own mistake.
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500
  console.error("Request failed", req.method, requestLogArea(req.originalUrl), status)
  if (res.headersSent) return next(new Error("Request failed"))
  res
    .status(status)
    .json({ error: status >= 500 ? "Internal server error" : (STATUS_CODES[status] ?? "Request failed") })
}
