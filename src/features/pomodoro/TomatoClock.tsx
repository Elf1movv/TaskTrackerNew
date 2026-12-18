export function TomatoClock({ size = 25 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        fill="#ee584a"
        stroke="#c63f36"
        strokeWidth="1.2"
        d="M16 8C8 3 2 10 2.7 18c.6 7.5 6.7 12.3 13.3 11 6.5 1.3 12.7-3.5 13.3-11C30 10 24 3 16 8Z"
      />
      <path d="M4.6 16c.4-3.4 2.2-5.8 4.7-6.5" stroke="#ffafa0" strokeWidth="1.6" />
      <path d="M16 7Q15 4 18 2" stroke="#32834e" strokeWidth="2.7" />
      <path
        fill="#35975b"
        stroke="#287545"
        strokeWidth=".8"
        d="M16 6Q10 2 7 5q3 0 5 3l-3 2q4 0 7-2 2 2 7 2l-3-2q2-3 5-3-4-2-9 1Z"
      />
      <circle cx="16" cy="18.2" r="8.5" fill="#fffaf3" />
      <path d="M16 11.4v.9m6 5.9h.9M16 24v.9m-6.8-6.7h.9" stroke="#9e7167" strokeWidth="1.4" />
      <path d="M16 13.8v4.4l3.6 2" stroke="#24354a" strokeWidth="2" />
      <circle cx="16" cy="18.2" r="1.25" fill="#24354a" />
    </svg>
  )
}
