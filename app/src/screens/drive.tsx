import { useEffect, useRef } from 'react'
import { Bluetooth, Download, MapPin, Play, Satellite, Square, Wifi } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { state, hasFix, busyWith, startActivity, stopActivity, pollGps, toast, isNative, type DrivePoint, type Gps } from '@/core/controller.js'
import { useTheme } from '@/lib/theme'
import { heat, signalLevel } from '@/lib/format'
import { cn } from '@/lib/utils'

export function DriveScreen() {
  useEffect(() => { pollGps() }, [])
  const g = state.gps
  const fix = hasFix()
  const d = state.drive
  const driving = state.activity?.kind === 'drive'

  const toggle = () => {
    if (driving) return stopActivity()
    if (busyWith('drive')) return
    if (!fix) toast('No GPS fix yet. The board logs networks only once it has one.')
    startActivity('drive', 'Wardriving', ['channel -s 1', 'wardrive'], { confirm: true })
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex items-center gap-4 rounded-2xl border bg-card p-4" aria-live="polite">
        <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-full',
          fix ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>
          <Satellite className="size-6" />
        </span>
        <div className="min-w-0">
          <p className="font-medium">{fix ? (g.sats ? `GPS fix, ${g.sats} satellites` : 'GPS fix') : 'Waiting for a GPS fix'}</p>
          <p className="text-sm text-muted-foreground tabular">
            {fix && g.lat !== null && g.lon !== null && Number.isFinite(g.lat) && Number.isFinite(g.lon)
              ? `${g.lat.toFixed(5)}, ${g.lon.toFixed(5)}${Number.isFinite(g.accuracy) && g.accuracy !== null ? `, within ${Math.round(g.accuracy)} m` : ''}`
              : 'Go outside with a clear view of the sky. The first fix can take a few minutes.'}
          </p>
        </div>
      </section>

      <Button size="xl" variant={driving ? 'outline' : 'default'} onClick={toggle}>
        {driving ? <><Square className="fill-current" /> Stop wardrive</> : <><Play className="fill-current" /> Start wardrive</>}
      </Button>

      <div className="grid grid-cols-3 gap-2">
        <Stat icon={<Wifi />} value={d.wifi.size} label="Wi-Fi" />
        <Stat icon={<Bluetooth />} value={d.ble.size} label="Bluetooth" />
        <Stat icon={<MapPin />} value={d.points.length} label="Points" />
      </div>

      <section className="overflow-hidden rounded-2xl border bg-card">
        <Track points={d.points} gps={fix ? g : null} />
        <div className="flex items-center gap-2 border-t px-4 py-2.5 text-xs text-muted-foreground">
          Weak
          <span className="h-1.5 flex-1 rounded-full" style={{ background: `linear-gradient(90deg, ${heat(0)}, ${heat(0.5)}, ${heat(1)})` }} />
          Strong
        </div>
      </section>

      <p className="text-sm text-muted-foreground">
        {d.file ? `The board is also saving this drive to its SD card as ${d.file}.` : 'Each drive is also saved to the board’s SD card.'}
      </p>
      <Button size="touch" variant="outline" disabled={!d.points.length} onClick={() => exportCsv(d.points)}>
        <Download /> Export CSV for WiGLE
      </Button>
    </div>
  )
}

function Stat({ icon, value, label }: { icon: React.ReactNode; value: number; label: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border bg-card p-3">
      <span className="text-muted-foreground [&_svg]:size-4">{icon}</span>
      <span className="font-display text-2xl font-semibold tabular">{value}</span>
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

// Logged points on a plain equal-area projection, coloured by signal (heat).
function Track({ points, gps }: { points: DrivePoint[]; gps: Gps | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { resolved } = useTheme()
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    const w = canvas.clientWidth || 320
    const h = canvas.clientHeight || 220
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr) }
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const css = getComputedStyle(document.documentElement)
    if (!points.length) {
      ctx.fillStyle = css.getPropertyValue('--muted-foreground')
      ctx.font = '14px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('Points appear here as the board logs them.', w / 2, h / 2)
      return
    }
    const lat0 = points[0].lat, lon0 = points[0].lon
    const k = Math.cos((lat0 * Math.PI) / 180)
    const xy = (p: { lat: number; lon: number }) => [(p.lon - lon0) * k, p.lat - lat0]
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const p of points) {
      const [x, y] = xy(p)
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
    }
    const pad = 18
    const span = Math.max(maxX - minX, maxY - minY, 0.0002) // ~20 m minimum so one spot isn't a blob
    const scale = Math.min(w - pad * 2, h - pad * 2) / span
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
    const toScreen = (p: { lat: number; lon: number }) => {
      const [x, y] = xy(p)
      return [w / 2 + (x - cx) * scale, h / 2 - (y - cy) * scale]
    }
    ctx.globalAlpha = 0.8
    for (const p of points) {
      const [x, y] = toScreen(p)
      ctx.fillStyle = heat(signalLevel(p.rssi))
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill()
    }
    ctx.globalAlpha = 1
    if (gps && gps.lat !== null && gps.lon !== null) {
      const [x, y] = toScreen({ lat: gps.lat, lon: gps.lon })
      ctx.strokeStyle = css.getPropertyValue('--foreground')
      ctx.lineWidth = 2
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke()
    }
  }, [points, points.length, points[points.length - 1], gps?.lat, gps?.lon, resolved])
  return <canvas ref={ref} className="block h-56 w-full" role="img" aria-label={`${points.length} logged points, coloured by signal strength`} data-theme={resolved} />
}

// A cell that starts with = + - @ would run as a formula in Excel or Sheets.
const cell = (s: unknown) => {
  if (typeof s === 'number') return Number.isFinite(s) ? String(s) : '' // RSSI and coordinates stay numbers
  let v = String(s ?? '')
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

async function exportCsv(points: DrivePoint[]) {
  const rows = [
    `WigleWifi-1.4,appRelease=${__APP_VERSION__},model=Scout Lite,release=Marauder,device=Flipper-WiFried,display=,board=,brand=`,
    'MAC,SSID,AuthMode,FirstSeen,Channel,RSSI,CurrentLatitude,CurrentLongitude,AltitudeMeters,AccuracyMeters,Type',
    ...points.map((p) => [p.mac, p.ssid, `[${p.auth}]`, p.time, p.channel, p.rssi, p.lat, p.lon, p.alt, p.accuracy, p.type].map(cell).join(',')),
  ]
  const csv = rows.join('\n')
  const name = `wifried-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`
  try {
    if (isNative) {
      // Android: write to the app's cache and open the share sheet (Drive, email, WiGLE…).
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
      const { Share } = await import('@capacitor/share')
      const { uri } = await Filesystem.writeFile({ path: name, data: csv, directory: Directory.Cache, encoding: Encoding.UTF8 })
      await Share.share({ title: 'Wardrive CSV', files: [uri] })
      return
    }
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: name })
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (!/cancel/i.test(msg)) toast(`Couldn't export: ${msg}`, 'error')
  }
}
