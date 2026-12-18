import { useCallback, useEffect, useRef, useState } from "react"

// Create the audio context only from a user gesture. A hidden or suspended
// browser may decline playback, but the timer must still run.
export async function playCue(audio: AudioContext, finish: boolean) {
  try {
    if (audio.state === "suspended") await audio.resume()
    if (audio.state !== "running") return
    const base = audio.currentTime
    const notes = finish ? [784, 659.25, 523.25] : [523.25, 659.25]
    notes.forEach((frequency, index) => {
      const at = base + index * (finish ? 0.18 : 0.11)
      const tone = audio.createOscillator()
      const gain = audio.createGain()
      tone.frequency.value = frequency
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(0.09, at + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.38)
      tone.connect(gain)
      gain.connect(audio.destination)
      tone.start(at)
      tone.stop(at + 0.4)
    })
  } catch {
    // Sound is optional.
  }
}

function enabled(key: string) {
  try {
    return localStorage.getItem(key) !== "off"
  } catch {
    return true
  }
}

export function useChime(timerKey: string) {
  const key = timerKey + ":sound"
  const [sound, setSound] = useState(() => enabled(key))
  const context = useRef<AudioContext | null>(null)
  const deadline = useRef<number | null>(null)

  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === key || event.key === null) setSound(enabled(key))
      if (event.key === timerKey || event.key === key || event.key === null) deadline.current = null
    }
    window.addEventListener("storage", refresh)
    return () => {
      window.removeEventListener("storage", refresh)
      void context.current?.close().catch(() => {})
    }
  }, [key, timerKey])

  function arm(end: number | null, playStart: boolean, audible = sound) {
    deadline.current = end
    if (!audible || !end || !window.AudioContext) return
    try {
      const audio = (context.current ??= new AudioContext())
      if (playStart) void playCue(audio, false)
      else if (audio.state === "suspended") void audio.resume().catch(() => {})
    } catch {
      // Playback may be unavailable on this device.
    }
  }

  function toggle(end: number | null) {
    const next = !sound
    setSound(next)
    try {
      localStorage.setItem(key, next ? "on" : "off")
    } catch {
      // Keep the preference for this tab.
    }
    if (next) arm(end, false, true)
  }

  const finish = useCallback(
    (end: number) => {
      // Only the tab that started or resumed this interval signals its end.
      if (deadline.current !== end) return
      deadline.current = null
      if (context.current && sound && Date.now() - end < 5000) void playCue(context.current, true)
    },
    [sound],
  )

  return { sound, toggle, arm, finish }
}
