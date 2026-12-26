import { useId, useState } from "react"
import { Button } from "@/shared/ui/button"
import "./sleep-sky.css"

const stars = [
  [87, 101],
  [94, 135],
  [120, 81],
  [145, 117],
  [166, 61],
  [195, 79],
  [220, 57],
  [245, 88],
  [267, 131],
  [290, 105],
  [315, 142],
  [63, 160],
  [159, 144],
  [230, 130],
]
export function SleepSky({ nap, ru }: { nap: boolean; ru: boolean }) {
  const id = useId()
  const [pulse, setPulse] = useState(0)
  const label = nap
    ? ru
      ? "Подсветить солнце"
      : "Light up the sun"
    : ru
      ? "Подсветить луну"
      : "Light up the moon"
  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={label}
      className="sleep-sky w-full h-auto p-0 hover:bg-transparent dark:hover:bg-transparent"
      onPointerMove={event => {
        if (event.pointerType !== "mouse") return
        const el = event.currentTarget
        const rect = el.getBoundingClientRect()
        el.style.setProperty("--sky-x", ((event.clientX - rect.left) / rect.width - 0.5) * 18 + "px")
        el.style.setProperty("--sky-y", ((event.clientY - rect.top) / rect.height - 0.5) * 10 + "px")
      }}
      onPointerLeave={event => {
        event.currentTarget.style.removeProperty("--sky-x")
        event.currentTarget.style.removeProperty("--sky-y")
      }}
      onClick={() => setPulse(n => n + 1)}
    >
      <svg className="size-full max-h-36 sm:max-h-56" aria-hidden="true" viewBox="0 0 400 225">
        <defs>
          <clipPath id={id + "window"}>
            <path d="M25 214a175 175 0 1 1 350 0Z" />
          </clipPath>
          <linearGradient id={id + "light"} x2="0" y2="1">
            <stop stopColor={nap ? "#5da5d9" : "#355885"} />
            <stop offset=".52" stopColor={nap ? "#91d5f3" : "#7d98cc"} />
            <stop offset=".85" stopColor={nap ? "#ffedbc" : "#ffd0ab"} />
          </linearGradient>
          <radialGradient id={id + "halo"}>
            <stop stopColor="#fff4bb" stopOpacity=".6" />
            <stop offset="1" stopColor="#fff4bb" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g clipPath={"url(#" + id + "window)"}>
          <rect width="400" height="225" fill={nap ? "#91d5f3" : "#142b54"} />
          <rect
            key={nap ? "day" : "night"}
            className={nap ? "" : "sky-dawn"}
            width="400"
            height="225"
            fill={"url(#" + id + "light)"}
          />
          {!nap && (
            <g className="sky-stars" fill="white">
              {stars.map(([x, y], i) => (
                <circle key={x} cx={x} cy={y} r={i % 3 === 0 ? 1.9 : 1.15} />
              ))}
            </g>
          )}
          <g className="sky-body">
            <g className="sky-arrive" key={nap ? "sun" : "moon"}>
              <g key={pulse} className={pulse ? "sky-bounce" : ""}>
                <circle cx="200" cy="111" r="67" fill={"url(#" + id + "halo)"} />
                {nap ? (
                  <circle cx="200" cy="111" r="32" fill="#fff5c3" />
                ) : (
                  <path d="M202 76a36 36 0 1 0 35 44A33 33 0 0 1 202 76" fill="#fff8d8" />
                )}
                {pulse > 0 && (
                  <g className="sky-sparks">
                    <circle cx="200" cy="111" r="46" fill="none" stroke="#fff9cd" strokeWidth="1.5" />
                    {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
                      <path
                        key={i}
                        transform={"rotate(" + i * 45 + " 200 111)"}
                        d="M200 45l2 7 6 2-6 2-2 7-2-7-6-2 6-2Z"
                        fill="#fff8db"
                      />
                    ))}
                  </g>
                )}
              </g>
            </g>
          </g>
          {nap && (
            <g className="sky-clouds" fill="white" opacity=".8">
              <path d="M49 138q0-12 18-13a19 19 0 0 1 36-4q21-5 25 17Z" />
              <path d="M252 112q2-12 16-11a16 16 0 0 1 30-3q17-1 20 14Z" />
            </g>
          )}
          <path d="M0 130Q80 125 205 183T400 130V225H0" fill={nap ? "#93cabb" : "#adc8e5"} />
          <path
            className="sky-far"
            d="M0 192Q190 205 278 165T400 158V225H0"
            fill={nap ? "#63afa9" : "#7098c5"}
          />
          <path
            className="sky-near"
            d="M0 185Q90 150 220 193T400 160V225H0"
            fill={nap ? "#408885" : "#35557f"}
          />
          <path d="M0 204Q90 192 208 210T400 175V225H0" fill={nap ? "#285e6b" : "#1e3c62"} />
        </g>
      </svg>
    </Button>
  )
}
