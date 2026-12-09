import { useEffect, useRef } from 'react'
import { Bluetooth, Bot, CreditCard, Radio, Tag, WifiOff, Ear, Rss, Wifi, Users, Plane, RadioTower } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Rssi, SignalBars } from '@/components/app/signal'
import { Empty } from '@/screens/scan'
import { state, busyWith, startActivity, stopActivity } from '@/core/controller.js'
import { isMac } from '@/core/parsers.js'
import { ago } from '@/lib/format'
import { cn } from '@/lib/utils'

const DETECTORS = [
  { id: 'bt', name: 'Bluetooth devices', short: 'Bluetooth', Icon: Bluetooth, cmd: 'sniffbt', bt: true, learn: 'Everything advertising over Bluetooth nearby, from earbuds to watches.' },
  { id: 'airtag', name: 'AirTags', short: 'AirTags', Icon: Tag, cmd: 'sniffbt -t airtag', bt: true, learn: 'Apple trackers nearby. One that keeps following you is worth checking.' },
  { id: 'ibeacon', name: 'iBeacons', short: 'iBeacons', Icon: Rss, cmd: 'sniffbt -t ibeacon', bt: true, learn: 'Bluetooth location beacons that shops and venues use to notice nearby phones.' },
  { id: 'flipper', name: 'Flippers', short: 'Flippers', Icon: Radio, cmd: 'sniffbt -t flipper', bt: true, learn: 'Other Flipper Zeros advertising over Bluetooth.' },
  { id: 'skim', name: 'Card skimmers', short: 'Skimmers', Icon: CreditCard, cmd: 'sniffskim', bt: false, learn: 'Bluetooth modules often hidden inside card skimmers.' },
  { id: 'deauth', name: 'Deauth attacks', short: 'Deauth', Icon: WifiOff, cmd: 'sniffdeauth', bt: false, learn: 'Someone knocking devices off Wi-Fi near you.' },
  { id: 'probe', name: 'Probe requests', short: 'Probes', Icon: RadioTower, cmd: 'sniffprobe', bt: false, learn: "Phones nearby calling out for networks they've joined before — the names can hint at where someone has been." },
  { id: 'pwn', name: 'Pwnagotchis', short: 'Pwnagotchi', Icon: Bot, cmd: 'sniffpwn', bt: false, learn: 'Pwnagotchi devices collecting Wi-Fi handshakes nearby.' },
  { id: 'pineapple', name: 'Wi-Fi Pineapples', short: 'Pineapple', Icon: Wifi, cmd: 'sniffpinescan', bt: false, learn: 'A Wi-Fi Pineapple or similar rogue access point impersonating networks nearby.' },
  { id: 'karma', name: 'Karma attacks', short: 'Karma', Icon: Users, cmd: 'sniffmultissid', bt: false, learn: 'An access point answering to many network names at once, the sign of a Karma/MANA attack luring devices in.' },
  { id: 'drone', name: 'Drones (Remote ID)', short: 'Drones', Icon: Plane, cmd: 'remoteid scan', bt: false, learn: 'Drones broadcasting the Remote ID beacon that regulators require, with their ID and location.' },
] as const

// A compact picker on top, and the chosen detector's results right under it,
// so nothing needs scrolling to find.
export function DetectScreen() {
  const active = state.activity?.kind === 'detect' ? state.activity.meta.id : null
  const det = DETECTORS.find((d) => d.id === (active ?? state.lastDetect))
  const listening = !!det && active === det.id

  const toggle = (d: (typeof DETECTORS)[number]) => {
    if (active === d.id) return stopActivity()
    if (busyWith('detect')) return
    startActivity('detect', `Listening for ${d.name.toLowerCase()}`, [d.cmd], { meta: { id: d.id, bt: d.bt }, confirm: true })
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">Listen for one kind of device at a time. Detectors only receive; nothing is sent.</p>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label="What to listen for">
        {DETECTORS.map((d) => {
          const on = active === d.id
          return (
            <button key={d.id} onClick={() => toggle(d)} aria-pressed={on}
              className={cn('relative flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-2xl border bg-card px-1 py-3 text-xs font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
                on ? 'border-primary bg-accent text-accent-foreground' : 'active:bg-muted')}>
              {on && <span className="live-dot absolute top-2 right-2" aria-hidden="true" />}
              <d.Icon className="size-5" />
              {d.short}
            </button>
          )
        })}
      </div>

      <section className="overflow-hidden rounded-2xl border bg-card">
        {det ? (
          <>
            <div className="flex items-start gap-3 border-b p-4">
              <div className="min-w-0 flex-1">
                <h2 className="font-medium">{det.name}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{det.learn}</p>
              </div>
              <Badge variant={listening ? 'default' : 'secondary'} className="h-6 shrink-0 tabular">
                {det.bt ? `${state.bt.size} heard` : listening ? 'Listening' : 'Stopped'}
              </Badge>
            </div>
            <Results det={det} listening={listening} />
          </>
        ) : (
          <div className="p-4"><Empty icon={<Ear />} text="Tap a detector above to start listening. Tap it again to stop." /></div>
        )}
      </section>
    </div>
  )
}

function Results({ det, listening }: { det: (typeof DETECTORS)[number]; listening: boolean }) {
  if (det.bt) {
    if (!state.bt.size) return <p className="p-6 text-center text-sm text-muted-foreground">{listening ? 'Listening…' : 'Nothing heard.'}</p>
    const list = [...state.bt.values()].sort((x, y) => y.rssi - x.rssi)
    return (
      <ul className="divide-y">
        {list.map((d) => (
          <li key={d.name} className="flex items-center gap-3 px-4 py-3">
            <SignalBars rssi={d.rssi} />
            <span className="min-w-0 flex-1">
              <span className={cn('block truncate font-medium', isMac(d.name) && 'font-mono text-sm')}>{d.name}</span>
              <span className="text-xs text-muted-foreground">heard {ago(d.seen)}</span>
            </span>
            <Rssi value={d.rssi} />
          </li>
        ))}
      </ul>
    )
  }
  if (!state.detectLines.length) {
    return <p className="p-6 text-center text-sm text-muted-foreground">
      {listening ? 'Nothing detected yet. That is usually good news.' : 'Nothing detected.'}
    </p>
  }
  return <Feed lines={state.detectLines.slice(-80)} />
}

// Raw board lines, pinned to the newest unless the user scrolled up to read.
export function Feed({ lines, className }: { lines: string[]; className?: string }) {
  const ref = useRef<HTMLPreElement>(null)
  const pinned = useRef(true)
  const text = lines.join('\n')
  useEffect(() => {
    const el = ref.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [text])
  return (
    <pre ref={ref}
      onScroll={(e) => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24 }}
      className={cn('max-h-72 overflow-auto bg-muted/40 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all', className)}>
      {text}
    </pre>
  )
}
