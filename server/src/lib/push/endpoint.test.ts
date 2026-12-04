import { describe, expect, it } from "vitest"
import { parsePushEndpoint } from "./endpoint.js"

describe("push service URLs", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/subscription",
    "https://updates.push.services.mozilla.com/wpush/v2/subscription",
    "https://web.push.apple.com/Qsubscription",
    "https://dm3p.notify.windows.com/?token=subscription",
  ])("accepts a supported provider: %s", endpoint => {
    expect(parsePushEndpoint(endpoint)?.href).toBe(endpoint)
  })

  it.each([
    "https://push.example.invalid/subscription",
    "https://push.apple.com.example.invalid/subscription",
    "http://fcm.googleapis.com/subscription",
    "https://fcm.googleapis.com:8443/subscription",
    "https://user@web.push.apple.com/subscription",
    "https://web.push.apple.com/subscription#fragment",
  ])("rejects an unsupported endpoint: %s", endpoint => {
    expect(parsePushEndpoint(endpoint)).toBeUndefined()
  })
})
