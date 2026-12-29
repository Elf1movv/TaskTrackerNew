import { createCipheriv, createDecipheriv, randomBytes, createHash } from "node:crypto"
import { setTimeout as wait } from "node:timers/promises"
import { z } from "zod"

const scopes = ["openid", "email", "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.readonly"]
const api = "https://www.googleapis.com/calendar/v3"
const random = () => randomBytes(32).toString("base64url")

export function calendarConfig() {
  const { CALENDAR_CLIENT_ID: id, CALENDAR_CLIENT_SECRET: secret, CALENDAR_VAULT_KEY: encoded,
    BETTER_AUTH_URL: origin } = process.env
  if (!id || !secret || !encoded || !origin || id === process.env.GOOGLE_CLIENT_ID) return
  const key = Buffer.from(encoded, "base64")
  if (key.length !== 32) return
  return { id, secret, key, redirect: new URL("/api/google-calendar/callback", origin).href }
}
type Config = NonNullable<ReturnType<typeof calendarConfig>>

export function seal(config: Config, purpose: string, value: unknown) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", config.key, iv)
  cipher.setAAD(Buffer.from(purpose))
  const data = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")
}

export function open(config: Config, purpose: string, text: string) {
  const data = Buffer.from(text, "base64url")
  const cipher = createDecipheriv("aes-256-gcm", config.key, data.subarray(0, 12))
  cipher.setAAD(Buffer.from(purpose))
  cipher.setAuthTag(data.subarray(12, 28))
  return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString())
}

export function authorization(config: Config, session: string, subject?: string) {
  const verifier = random()
  const state = seal(config, "oauth:" + session, { verifier, subject, until: Date.now() + 600000 })
  const params = new URLSearchParams({
    client_id: config.id, redirect_uri: config.redirect, response_type: "code",
    access_type: "offline", prompt: "consent select_account", scope: scopes.join(" "), state,
    code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  })
  return "https://accounts.google.com/o/oauth2/v2/auth?" + params
}

export class ConsentExpired extends Error {}

const errorBody = z.object({
  error: z.union([z.string(), z.object({ errors: z.array(z.object({ reason: z.string() })) })]),
})

function request(url: string, options: RequestInit) {
  return fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(6500) })
}
async function json(url: string, options: RequestInit, operation: "read" | "exchange" | "refresh" = "read") {
  // An authorization code is single-use. Retry only reads and token refreshes.
  const retries = operation === "exchange" ? 0 : 2
  for (let attempt = 0; attempt <= retries; attempt++) {
    let response: Response | undefined
    try { response = await request(url, options) }
    catch { /* Treat transport errors as temporary. */ }
    if (response?.ok) return response.json()
    const error = errorBody.safeParse(await response?.json().catch(() => null)).data?.error
    if (operation === "refresh" && response?.status === 400 && error === "invalid_grant") {
      throw new ConsentExpired()
    }
    const reason = typeof error === "object" ? error.errors[0]?.reason ?? "" : ""
    const temporary = !response || response.status >= 500 || response.status === 429 ||
      (response.status === 403 && ["rateLimitExceeded", "userRateLimitExceeded"].includes(reason))
    if (!temporary || attempt === retries) break
    const retryAfter = response?.headers.get("retry-after")
    const delay = Math.max(1000 * 2 ** attempt + Math.random() * 500, Number(retryAfter) * 1000)
    if (!Number.isFinite(delay) || delay > 3500) break
    await wait(delay)
  }
  throw new Error("Calendar service unavailable")
}
async function token(config: Config, params: Record<string, string>) {
  const body = new URLSearchParams({ client_id: config.id, client_secret: config.secret, ...params })
  return z.object({ access_token: z.string().min(1), refresh_token: z.string().optional() })
    .parse(await json("https://oauth2.googleapis.com/token", { method: "POST", body },
      params.grant_type === "refresh_token" ? "refresh" : "exchange"))
}
const bearer = (access: string) => ({ headers: { Authorization: "Bearer " + access } })

export async function exchange(config: Config, session: string, state: string, code: string) {
  const { verifier, until, subject } = open(config, "oauth:" + session, state)
  if (until <= Date.now()) throw new Error("Expired consent")
  const tokens = await token(config, { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: config.redirect })
  const user = z.object({ sub: z.string().min(1), email: z.string(), email_verified: z.literal(true) })
    .parse(await json("https://openidconnect.googleapis.com/v1/userinfo", bearer(tokens.access_token)))
  if (subject && subject !== user.sub) throw new Error("Wrong calendar account")
  const calendars = await listCalendars(tokens.access_token)
  if (!calendars.length || !tokens.refresh_token) throw new Error("Missing calendar grant")
  return { subject: user.sub, email: user.email, refresh: tokens.refresh_token, calendars }
}
export async function access(config: Config, refresh: string) {
  return (await token(config, { grant_type: "refresh_token", refresh_token: refresh })).access_token
}
export async function revoke(refresh: string) {
  const result = await request("https://oauth2.googleapis.com/revoke", {
    method: "POST", body: new URLSearchParams({ token: refresh }),
  })
  return result.ok
}

async function pages<T>(path: string, access: string, params: URLSearchParams, item: z.ZodType<T>) {
  const items: T[] = []
  const schema = z.object({ items: z.array(item).default([]), nextPageToken: z.string().optional() })
  for (let page = 0; page < 10; page++) {
    const data = schema.parse(await json(api + path + "?" + params, bearer(access)))
    items.push(...data.items)
    if (!data.nextPageToken) return items
    params.set("pageToken", data.nextPageToken)
  }
  throw new Error("Incomplete calendar result")
}
export async function listCalendars(access: string) {
  const params = new URLSearchParams({ minAccessRole: "reader", maxResults: "250", fields: "nextPageToken,items(id,summary,primary)" })
  return pages("/users/me/calendarList", access, params, z.object({
    id: z.string().min(1), summary: z.string(), primary: z.boolean().optional(),
  }))
}

const point = z.object({ date: z.iso.date().optional(), dateTime: z.iso.datetime({ offset: true }).optional() })
const event = z.object({ id: z.string(), status: z.string().optional(), summary: z.string().optional(),
  start: point.optional(), end: point.optional() })
export async function meetings(access: string, id: string, from: string, to: string) {
  const params = new URLSearchParams({ timeMin: from, timeMax: to, timeZone: "UTC", singleEvents: "true",
    showDeleted: "false", orderBy: "startTime", maxResults: "250", fields: "nextPageToken,items(id,status,summary,start,end)" })
  const items = await pages("/calendars/" + encodeURIComponent(id) + "/events", access, params, event)
  return items.filter(e => e.status !== "cancelled").map(e => {
    const start = e.start?.date ?? e.start?.dateTime
    const end = e.end?.date ?? e.end?.dateTime
    if (!start || !end || !!e.start?.date !== !!e.end?.date) throw new Error("Incomplete event")
    return { id: e.id, title: e.summary?.slice(0, 512) ?? "", start, end }
  })
}
