import { FlaskConical, MapPinned, Radar, Settings2, Wifi, Satellite, Square } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Wordmark } from '@/components/app/logo'
import { ThemeToggle } from '@/components/app/theme-toggle'
import { BridgeDrawer } from '@/components/app/bridge-drawer'
import { state, link, hasFix, setTab, stopActivity, type State } from '@/core/controller.js'
import { duration } from '@/lib/format'
import { cn } from '@/lib/utils'

export function Header() {
  const [open, setOpen] = useState(false)
  const g = state.gps
  const fix = hasFix()
  return (
    <header className="pt-safe sticky top-0 z-30 border-b bg-background/85 backdrop-blur-lg">
      <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-3">
        <Wordmark />
        <div className="ml-auto flex items-center gap-1">
          <span
            className={cn('hidden items-center gap-1 rounded-full px-2 py-1 text-xs font-medium min-[380px]:inline-flex',
              fix ? 'text-success' : 'text-muted-foreground')}
            aria-label={fix ? 'GPS fix' : 'No GPS fix'}
          >
            <Satellite className="size-3.5" />
            {fix ? (g.sats ? `${g.sats}` : 'Fix') : 'No fix'}
          </span>
          <button
            onClick={() => setOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-full border bg-card px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={`Connected to ${link.deviceName || 'bridge'}. Bridge options`}
          >
            <span className="size-2 rounded-full bg-success" aria-hidden="true" />
            <span className="max-w-24 truncate">{link.deviceName || 'Bridge'}</span>
          </button>
          <ThemeToggle />
        </div>
      </div>
      <BridgeDrawer open={open} onOpenChange={setOpen} />
    </header>
  )
}

// What the board is doing right now, with one way to stop it. Stays under the header.
export function ActivityBar() {
  const a = state.activity
  if (!a && !state.settingUp) return null
  if (!a) {
    return (
      <div className="mx-auto w-full max-w-xl px-3 pt-3" aria-live="polite">
        <div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
          <span className="live-dot" aria-hidden="true" />
          <span className="font-medium">Reading the board…</span>
        </div>
      </div>
    )
  }
  const secs = Math.floor((Date.now() - a.startedAt) / 1000)
  const max = a.meta.maxSeconds ?? 0
  return (
    <div className="sticky top-[calc(3.5rem+max(env(safe-area-inset-top),var(--safe-area-inset-top,0px)))] z-20 mx-auto w-full max-w-xl px-3 pt-3" aria-live="polite">
      <div className="overflow-hidden rounded-xl border border-primary/30 bg-card shadow-sm">
        <div className="flex items-center gap-3 py-2 pr-2 pl-4">
          <span className="live-dot shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{a.label}</p>
            <p className="text-xs text-muted-foreground tabular">
              {max ? `${Math.max(0, max - secs)} s left` : duration(secs)}
            </p>
          </div>
          <Button variant="destructive" size="touch" onClick={() => stopActivity()}>
            <Square className="fill-current" /> Stop
          </Button>
        </div>
        {max > 0 && <Progress value={Math.min(100, (secs / max) * 100)} className="h-1 rounded-none" />}
      </div>
    </div>
  )
}

const TABS: { id: State['tab']; label: string; Icon: typeof Wifi }[] = [
  { id: 'scan', label: 'Scan', Icon: Wifi },
  { id: 'drive', label: 'Drive', Icon: MapPinned },
  { id: 'detect', label: 'Detect', Icon: Radar },
  { id: 'lab', label: 'Lab', Icon: FlaskConical },
  { id: 'more', label: 'More', Icon: Settings2 },
]

export function BottomNav() {
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 backdrop-blur-lg" aria-label="Sections">
      <div className="mx-auto grid max-w-xl grid-cols-5">
        {TABS.map(({ id, label, Icon }) => {
          const on = state.tab === id
          const running = state.activity && TAB_OF[state.activity.kind] === id
          return (
            <button
              key={id}
              onClick={() => { setTab(id); window.scrollTo({ top: 0 }) }}
              aria-current={on ? 'page' : undefined}
              className="group flex flex-col items-center gap-1 pt-2 pb-2 text-[11px] font-medium outline-none"
            >
              <span className={cn(
                'relative flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 group-focus-visible:ring-3 group-focus-visible:ring-ring/50',
                on ? 'bg-accent text-accent-foreground' : 'text-muted-foreground',
              )}>
                <Icon className="size-[22px]" strokeWidth={on ? 2.2 : 1.8} />
                {running && <span className="live-dot absolute top-1 right-3 size-1.5!" aria-label="running" />}
              </span>
              <span className={on ? 'text-foreground' : 'text-muted-foreground'}>{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

const TAB_OF: Record<string, State['tab']> = { scan: 'scan', drive: 'drive', detect: 'detect', lab: 'lab' }
