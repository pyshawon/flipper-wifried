// Small display helpers shared by the screens.
import { signalLevel } from '@/core/parsers.js'

export function ago(ms: number) {
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 5) return 'just now'
  if (s < 60) return `${s} s ago`
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  return `${Math.floor(s / 3600)} h ago`
}

export function bytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function duration(s: number) {
  const m = Math.floor(s / 60)
  return m ? `${m}:${String(s % 60).padStart(2, '0')}` : `${s} s`
}

// Heat scale: weak = steel, medium = amber, strong = ember. t is 0..1.
// Slightly deeper stops in light mode, so bars keep their contrast on white.
const DARK = [[0x6b, 0x8a, 0xa8], [0xe8, 0xa8, 0x3e], [0xff, 0x5a, 0x1f]]
const LIGHT = [[0x55, 0x74, 0x94], [0xd4, 0x8b, 0x12], [0xe6, 0x45, 0x0c]]

export function heat(t: number) {
  const stops = document.documentElement.classList.contains('dark') ? DARK : LIGHT
  const x = Math.min(1, Math.max(0, t)) * (stops.length - 1)
  const i = Math.min(stops.length - 2, Math.floor(x))
  const f = x - i
  const c = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * f))
  return `rgb(${c[0]} ${c[1]} ${c[2]})`
}

export const rssiHeat = (rssi: number) => heat(signalLevel(rssi))
export { signalLevel }

// How a signal reads to a person, for screen readers and labels.
export function signalWord(rssi: number) {
  const l = signalLevel(rssi)
  return l > 0.66 ? 'strong' : l > 0.33 ? 'fair' : 'weak'
}
