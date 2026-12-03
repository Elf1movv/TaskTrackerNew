import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { chartAnimation } from "@/shared/ui/chart-animation"

type HistoryPoint = { label: string; value: number; future?: boolean }

export function HabitHistoryChart({
  data,
  seriesName,
  onPoint,
}: {
  data: HistoryPoint[]
  seriesName: string
  onPoint?: (index: number) => void
}) {
  return (
    <div className="h-36 tabular-nums">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 12, right: 0, bottom: 0, left: 0 }}
          accessibilityLayer
          onClick={state => {
            const index = state?.activeTooltipIndex
            if (index !== undefined && data[index] && !data[index].future) onPoint?.(index)
          }}
        >
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.7} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
            tickMargin={8}
          />
          <YAxis
            allowDecimals={false}
            domain={[0, (max: number) => Math.max(1, max)]}
            width={28}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: "var(--popover)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              fontSize: 12,
            }}
            labelStyle={{ color: "var(--foreground)" }}
            cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
          />
          <Area
            type="monotone"
            dataKey="value"
            name={seriesName}
            stroke="var(--primary)"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="var(--primary)"
            fillOpacity={0.08}
            dot={{ r: 2.5, fill: "var(--card)", stroke: "var(--primary)", strokeWidth: 2 }}
            activeDot={{ r: 4.5, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }}
            {...chartAnimation()}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
