export function TomatoClock({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 6C6 3.2 2 7.3 2 13c0 5.3 4.2 9.8 10 8.5 5.8 1.3 10-3.2 10-8.5C22 7.3 18 3.2 12 6Z" />
      <path d="M12 6c0-2 .6-3 2-4M7.5 3.2 12 6l4.5-2.8M9 8l3-2 3 2M12 10.5v3.4l2.8 1.6M5.5 13.5h.5m12 0h.5M12 18v.5" />
    </svg>
  )
}
