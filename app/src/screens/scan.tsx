import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ChevronDown, Info, Lock, LockOpen, Play, Search, ShieldAlert, Square, Wifi } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle, DrawerDescription } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Rssi, SignalBars, Sparkline } from '@/components/app/signal'
import { state, startActivity, stopActivity, toast, render, type Network } from '@/core/controller.js'
import { airspaceReport } from '@/core/report.js'
import type { Finding } from '@/core/report'
import { store } from '@/core/store.js'
import { ago, heat, signalLevel } from '@/lib/format'
import { cn } from '@/lib/utils'

const STALE_MS = 60000
type Band = '2.4' | '5'
type Sort = 'signal' | 'name' | 'channel'

export function ScanScreen() {
  const [band, setBand] = useState<Band>('2.4')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('signal')
  const [open, setOpen] = useState<Network | null>(null)

  const scanning = state.activity?.kind === 'scan'
  const now = Date.now()
  const nets = [...state.networks.values()]
  const fresh = nets.filter((n) => now - n.seen < STALE_MS)
  const openCount = nets.filter((n) => !n.secured).length
  const yours = nets.filter((n) => store.isLab(n.bssid)).length

  const q = query.trim().toLowerCase()
  const shown = nets
    .filter((n) => !q || n.ssid.toLowerCase().includes(q) || n.bssid.includes(q))
    .sort((a, b) => {
      // Recently heard networks first, then by the chosen order.
      const fa = now - a.seen < STALE_MS, fb = now - b.seen < STALE_MS
      if (fa !== fb) return fb ? 1 : -1
      if (sort === 'name') return (a.ssid || '￿').localeCompare(b.ssid || '￿')
      if (sort === 'channel') return a.channel - b.channel || b.rssi - a.rssi
      return b.rssi - a.rssi
    })

  return (
    <div className="flex flex-col gap-4">
      <Spectrum band={band} setBand={setBand} nets={fresh} />

      {/* A channel is set first: the board's Wi-Fi sometimes ignored scanall until one was. */}
      <Button size="xl" variant={scanning ? 'outline' : 'default'}
        onClick={() => (scanning ? stopActivity() : startActivity('scan', 'Scanning Wi-Fi', ['channel -s 1', 'scanall'], { confirm: true }))}>
        {scanning ? <><Square className="fill-current" /> Stop scan</> : <><Play className="fill-current" /> Start scan</>}
      </Button>

      {nets.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-live="polite">
          <Badge variant="secondary" className="h-7 px-3">{nets.length} network{nets.length === 1 ? '' : 's'}</Badge>
          {openCount > 0 && <Badge variant="secondary" className="h-7 px-3">{openCount} open</Badge>}
          {yours > 0 && <Badge className="h-7 px-3">{yours} yours</Badge>}
        </div>
      )}

      {fresh.length > 0 && <ReportCard nets={fresh} />}

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or BSSID" aria-label="Search networks" className="h-11 rounded-xl pl-9 text-base md:text-sm" />
        </div>
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger className="h-11! w-32 rounded-xl" aria-label="Sort by"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="signal">Strongest</SelectItem>
            <SelectItem value="name">Name</SelectItem>
            <SelectItem value="channel">Channel</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {shown.length === 0 ? (
        <Empty icon={<Wifi />} text={nets.length ? 'No networks match that search.'
          : scanning ? 'Listening. Networks appear within a few seconds.'
            : 'Start a scan to see the Wi-Fi networks around you.'} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {shown.map((n) => <NetworkRow key={n.bssid} n={n} stale={now - n.seen >= STALE_MS} onOpen={() => setOpen(n)} />)}
        </ul>
      )}

      <NetworkDrawer n={open} onClose={() => setOpen(null)} />
    </div>
  )
}

function Spectrum({ band, setBand, nets }: { band: Band; setBand: (b: Band) => void; nets: Network[] }) {
  const in24 = nets.filter((n) => n.channel <= 14)
  const in5 = nets.filter((n) => n.channel > 14)
  const list = band === '2.4' ? in24 : in5
  const channels = band === '2.4'
    ? Array.from({ length: 14 }, (_, i) => i + 1)
    : [...new Set(in5.map((n) => n.channel))].sort((a, b) => a - b)
  const most = Math.max(1, ...channels.map((ch) => list.filter((n) => n.channel === ch).length))

  return (
    <section className="rounded-2xl border bg-card p-4" aria-label="Networks by channel">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">Channels</h2>
        <ToggleGroup type="single" variant="outline" size="sm" value={band} onValueChange={(v) => v && setBand(v as Band)}>
          <ToggleGroupItem value="2.4" className="px-3">2.4 GHz <span className="text-muted-foreground tabular">{in24.length}</span></ToggleGroupItem>
          <ToggleGroupItem value="5" className="px-3">5 GHz <span className="text-muted-foreground tabular">{in5.length}</span></ToggleGroupItem>
        </ToggleGroup>
      </div>
      {channels.length === 0 ? (
        <p className="flex h-28 items-center justify-center text-sm text-muted-foreground">No 5 GHz networks heard yet</p>
      ) : (
        <div className="flex h-28 items-end gap-1" role="img"
          aria-label={channels.map((ch) => `channel ${ch}: ${list.filter((n) => n.channel === ch).length}`).join(', ')}>
          {channels.map((ch) => {
            const here = list.filter((n) => n.channel === ch)
            const best = here.length ? Math.max(...here.map((n) => n.rssi)) : null
            return (
              <div key={ch} className="flex h-full min-w-0 flex-1 flex-col items-center gap-1">
                <div className="flex w-full flex-1 items-end rounded-md bg-muted/60">
                  <div className="w-full rounded-md transition-[height] duration-500"
                    style={{ height: here.length ? `${Math.max(10, (here.length / most) * 100)}%` : 0, background: best === null ? undefined : heat(signalLevel(best)) }} />
                </div>
                <span className="text-[10px] text-muted-foreground tabular">{ch}</span>
              </div>
            )
          })}
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Bar height is how many networks share a channel; colour is the strongest signal.</p>
    </section>
  )
}

function NetworkRow({ n, stale, onOpen }: { n: Network; stale: boolean; onOpen: () => void }) {
  const mine = store.isLab(n.bssid)
  return (
    <li>
      <button onClick={onOpen} className={cn('flex w-full items-center gap-3 px-4 py-3 text-left outline-none active:bg-muted/70 focus-visible:bg-muted', stale && 'opacity-50')}>
        <SignalBars rssi={n.rssi} />
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate font-medium', !n.ssid && 'italic text-muted-foreground')}>{n.ssid || 'Hidden network'}</span>
          <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            {n.secured ? <Lock className="size-3" aria-label="Password protected" /> : <LockOpen className="size-3 text-primary" aria-label="Open" />}
            {`Ch ${n.channel}, ${n.band}${stale ? `, not heard for ${ago(n.seen).replace(' ago', '')}` : ''}`}
            {mine && <Badge className="h-4 px-1.5 text-[10px]">yours</Badge>}
          </span>
        </span>
        <Rssi value={n.rssi} />
      </button>
    </li>
  )
}

function NetworkDrawer({ n, onClose }: { n: Network | null; onClose: () => void }) {
  const [owned, setOwned] = useState(false)
  const live = n ? state.networks.get(n.bssid) ?? n : null // keep the numbers current while open
  const mine = live ? store.isLab(live.bssid) : false
  return (
    <Drawer open={!!n} onOpenChange={(v) => { if (!v) { onClose(); setOwned(false) } }}>
      <DrawerContent>
        {live && (
          <div className="mx-auto w-full max-w-xl overflow-y-auto">
            <DrawerHeader className="text-left">
              <DrawerTitle>{live.ssid || 'Hidden network'}</DrawerTitle>
              <DrawerDescription>{live.secured ? 'Password protected' : 'Open, no password'}</DrawerDescription>
            </DrawerHeader>
            <div className="flex flex-col gap-4 px-4">
              <div className="rounded-xl border bg-muted/40 p-4">
                <div className="mb-2 flex items-baseline justify-between">
                  <span className="text-sm text-muted-foreground">Signal</span>
                  <span className="text-xs text-muted-foreground">heard {ago(live.seen)}</span>
                </div>
                <Rssi value={live.rssi} className="mb-2 [&>span:first-child]:text-2xl" />
                <Sparkline values={live.history} />
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
                <dt className="text-muted-foreground">BSSID</dt><dd className="font-mono">{live.bssid}</dd>
                <dt className="text-muted-foreground">Channel</dt><dd>{live.channel} ({live.band})</dd>
              </dl>
              {!mine && (
                <Label className="flex items-start gap-3 rounded-xl border p-3 text-sm leading-snug font-normal">
                  <Checkbox checked={owned} onCheckedChange={(v) => setOwned(v === true)} className="mt-0.5" />
                  I own this network or have written permission to test it.
                </Label>
              )}
            </div>
            <DrawerFooter>
              {mine ? (
                <Button size="touch" variant="outline" onClick={() => { store.removeLab(live.bssid); toast('Removed from your lab'); onClose(); render() }}>
                  Remove from my lab
                </Button>
              ) : (
                <Button size="touch" disabled={!owned} onClick={() => {
                  store.addLab({ bssid: live.bssid, ssid: live.ssid, channel: live.channel })
                  toast('Added to your lab. Open the Lab tab to test it.', 'success')
                  setOwned(false); onClose(); render()
                }}>
                  Add to my lab
                </Button>
              )}
            </DrawerFooter>
          </div>
        )}
      </DrawerContent>
    </Drawer>
  )
}

// A plain-language read of the airspace, from the current scan. The number is a
// rough guide; the findings are the point. Collapsible so it never crowds the list.
function ReportCard({ nets }: { nets: Network[] }) {
  const r = airspaceReport(nets)
  const hasRisk = r.findings.some((f) => f.level === 'risk')
  // Open once when a risk first appears, then leave it to the user: re-renders
  // (the 1 s ticker) must not keep forcing it back open after they close it.
  const [open, setOpen] = useState(hasRisk)
  const announced = useRef(hasRisk)
  useEffect(() => {
    if (hasRisk && !announced.current) { announced.current = true; setOpen(true) }
    if (!hasRisk) announced.current = false
  }, [hasRisk])
  const tone = r.score >= 80 ? 'text-success' : r.score >= 60 ? 'text-primary' : 'text-destructive'
  const levelTone = (l: Finding['level']) => (l === 'risk' ? 'text-destructive' : l === 'warn' ? 'text-primary' : 'text-muted-foreground')
  const LevelIcon = (l: Finding['level']) => (l === 'risk' ? ShieldAlert : l === 'warn' ? AlertTriangle : Info)
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="overflow-hidden rounded-2xl border bg-card">
      <CollapsibleTrigger className="group flex w-full items-center gap-3 p-4 text-left outline-none focus-visible:bg-muted/50">
        <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-current text-lg font-bold', tone)}>{r.grade}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">Airspace report</p>
          <p className="text-xs text-muted-foreground">
            {r.total} network{r.total === 1 ? '' : 's'} · {r.secured} secured · {r.open} open
            {r.findings.length ? ` · ${r.findings.length} to check` : ' · nothing stands out'}
          </p>
        </div>
        <span className={cn('tabular text-sm font-semibold', tone)}>{r.score}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        {r.findings.length === 0 ? (
          <p className="border-t px-4 py-3 text-sm text-muted-foreground">Nothing stands out. The nearby airspace looks clean.</p>
        ) : (
          <ul className="divide-y border-t">
            {r.findings.map((f, i) => {
              const Icon = LevelIcon(f.level)
              return (
                <li key={i} className="flex gap-3 px-4 py-3">
                  <Icon className={cn('mt-0.5 size-4 shrink-0', levelTone(f.level))} />
                  <div className="text-sm">
                    <p className="font-medium">{f.title}</p>
                    <p className="mt-0.5 text-muted-foreground">{f.detail}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">A rough guide to the airspace around you, not a grade of any one network.</p>
      </CollapsibleContent>
    </Collapsible>
  )
}

export function Empty({ icon, text, children }: { icon: React.ReactNode; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-10 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5">{icon}</span>
      <p className="max-w-xs text-sm text-balance text-muted-foreground">{text}</p>
      {children}
    </div>
  )
}
