import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { chromeIntentUrl, initPwa, usePwaInstall } from "./pwa"

const ANDROID_YANDEX =
  "Mozilla/5.0 (Linux; Android 13; CPH2381) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 YaBrowser/24.4.1.99.00 SA/3 Mobile Safari/537.36"
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
const DESKTOP_YANDEX =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 YaBrowser/24.4.0.0 Safari/537.36"

function withUserAgent(ua: string) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua)
}

afterEach(() => vi.restoreAllMocks())

describe("usePwaInstall — Android browsers that can't install (2026-11-15)", () => {
  it("suggests Chrome in Yandex Browser on Android", () => {
    withUserAgent(ANDROID_YANDEX)
    expect(renderHook(() => usePwaInstall()).result.current.mode).toBe("chrome")
  })

  it("keeps Android instructions available without a browser offer", () => {
    withUserAgent(ANDROID_CHROME)
    expect(renderHook(() => usePwaInstall()).result.current.mode).toBe("android")
  })

  it("does not suggest Chrome to Yandex Browser on a computer", () => {
    withUserAgent(DESKTOP_YANDEX)
    expect(renderHook(() => usePwaInstall()).result.current.mode).toBe("desktop")
  })

  it("keeps iOS instructions and hides the action in standalone mode", () => {
    withUserAgent("iPhone")
    expect(renderHook(() => usePwaInstall()).result.current.mode).toBe("ios")
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(display-mode: standalone)" }))
    try {
      expect(renderHook(() => usePwaInstall()).result.current.mode).toBeNull()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("consumes native offers once, falls back on failure, and hides after installation", async () => {
    withUserAgent(ANDROID_CHROME)
    initPwa()
    const { result } = renderHook(() => usePwaInstall())
    const prompt = vi.fn().mockRejectedValueOnce(Error("blocked")).mockResolvedValueOnce(undefined)
    const offer = () => act(() => {
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt }))
    })
    offer()
    expect(result.current.mode).toBe("prompt")
    await act(async () => { expect(await result.current.promptInstall()).toBe(false) })
    expect(result.current.mode).toBe("android")
    offer()
    await act(async () => { expect(await result.current.promptInstall()).toBe(true) })
    expect(prompt).toHaveBeenCalledTimes(2)
    act(() => { window.dispatchEvent(new Event("appinstalled")) })
    expect(result.current.mode).toBeNull()
  })

  it("links to this site's Today page in Chrome, with Google Play as the fallback", () => {
    const url = chromeIntentUrl()
    expect(
      url.startsWith(`intent://${location.host}/today#Intent;scheme=https;package=com.android.chrome;`),
    ).toBe(true)
    expect(url).toContain("S.browser_fallback_url=https%3A%2F%2Fplay.google.com")
    expect(url.endsWith(";end")).toBe(true)
  })
})

it("updates the visible form area on keyboard resize, pan and initial focus", () => {
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 })
  const style = document.documentElement.style
  vi.stubGlobal("visualViewport", viewport)
  try {
    initPwa()
    viewport.height = 340
    viewport.offsetTop = 90
    document.dispatchEvent(new Event("focusin"))
    expect(style.getPropertyValue("--vv-height")).toBe("340px")
    expect(style.getPropertyValue("--vv-top")).toBe("90px")
    viewport.offsetTop = 110
    viewport.dispatchEvent(new Event("scroll"))
    expect(style.getPropertyValue("--vv-top")).toBe("110px")
    viewport.height = 800
    viewport.dispatchEvent(new Event("resize"))
    expect(style.getPropertyValue("--vv-height")).toBe("800px")
  } finally {
    vi.unstubAllGlobals()
    style.removeProperty("--vv-height")
    style.removeProperty("--vv-top")
  }
})
