import { cn } from '@/lib/utils'
import { heat, signalLevel, signalWord } from '@/lib/format'

// Four bars, filled and coloured by strength (heat), like a phone's signal icon.
export function SignalBars({ rssi, className }: { rssi: number; className?: string }) {
  const level = signalLevel(rssi)
  const filled = Math.max(1, Math.ceil(level * 4))
  const color = heat(level)
  return (
    <span className={cn('inline-flex h-4 items-end gap-[2px]', className)} role="img" aria-label={`Signal ${signalWord(rssi)}`}>
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className="w-[3px] rounded-[1px]"
          style={{ height: `${(i + 1) * 25}%`, background: i < filled ? color : 'var(--border)' }}
        />
      ))}
    </span>
  )
}

// Signal history (dBm) as a small area chart.
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const w = 300, h = 64, lo = -95, hi = -35
  if (values.length < 2) {
    return <p className="text-sm text-muted-foreground">Signal history appears after a few readings.</p>
  }
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w
    const y = h - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (h - 4) - 2
    return [x, y]
  })
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const last = values[values.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn('h-16 w-full', className)} aria-hidden="true">
      <polygon points={`0,${h} ${line} ${w},${h}`} fill={heat(signalLevel(last))} opacity="0.15" />
      <polyline points={line} fill="none" stroke={heat(signalLevel(last))} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

export function Rssi({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn('flex items-baseline gap-0.5 tabular', className)}>
      <span className="font-display text-[0.95rem] font-semibold">{value}</span>
      <span className="text-[0.7rem] text-muted-foreground">dBm</span>
    </span>
  )
}
