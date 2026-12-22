import { useCallback, useEffect, useRef, useState } from "react"

const cues = {
  start: [523.25, 659.25],
  pause: [440],
  resume: [659.25],
  stop: [523.25, 392],
  rest: [659.25, 523.25, 392],
  focus: [392, 523.25, 659.25, 784],
  finish: [784, 659.25, 523.25],
} as const
type Cue = keyof typeof cues
export type IntervalCue = "rest" | "focus" | "finish"
function play(audio: AudioContext, kind: Cue) {
  const base = audio.currentTime + 0.02
  cues[kind].forEach((frequency, i) => {
    const at = base + i * (kind === "rest" ? 0.28 : kind === "focus" ? 0.17 : kind === "finish" ? 0.2 : 0.14)
    const decay = kind === "rest" || kind === "focus" ? 0.95 : 0.48
    const tone = audio.createOscillator(),
      gain = audio.createGain()
    tone.frequency.value = frequency
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(kind === "pause" || kind === "resume" ? 0.12 : 0.22, at + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + decay)
    tone.connect(gain)
    gain.connect(audio.destination)
    tone.start(at)
    tone.stop(at + decay + 0.02)
  })
}

// Unlock audio synchronously within a real gesture, before awaiting the API.
// Never assume that autoplay permission survived a reload.
export function useChime() {
  const context = useRef<AudioContext | null>(null)
  const [blocked, setBlocked] = useState(false)
  const unlock = useCallback(async () => {
    try {
      if (!context.current || context.current.state === "closed") context.current = new AudioContext()
      const audio = context.current
      if (audio.state !== "running") {
        await Promise.race([audio.resume(), new Promise(resolve => window.setTimeout(resolve, 900))])
      }
      if (audio.state !== "running") throw Error("Audio suspended")
      setBlocked(false)
      return audio
    } catch {
      setBlocked(true)
      return null
    }
  }, [])
  const cue = useCallback(
    async (kind: Cue) => {
      const audio = await unlock()
      if (!audio) return
      try {
        play(audio, kind)
      } catch {
        setBlocked(true)
      }
    },
    [unlock],
  )
  const finish = useCallback((id: string, kind: IntervalCue) => {
    const audio = context.current
    if (!audio || audio.state !== "running") {
      setBlocked(true)
      return
    }
    const signal = () => {
      try {
        play(audio, kind)
      } catch {
        setBlocked(true)
      }
    }
    if (!navigator.locks) {
      signal()
      return
    }
    // Keep ownership through the late-event window, so sibling tabs stay quiet.
    void navigator.locks
      .request("pomo-finish:" + id, { ifAvailable: true }, async lock => {
        if (!lock) return
        signal()
        await new Promise(resolve => window.setTimeout(resolve, 6000))
      })
      .catch(signal)
  }, [])
  useEffect(() => {
    return () => {
      const audio = context.current
      context.current = null
      if (audio) void audio.close().catch(() => {})
    }
  }, [])
  return { blocked, cue, unlock, finish }
}
