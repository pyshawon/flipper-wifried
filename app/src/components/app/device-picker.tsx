import { Bluetooth, Loader2, SearchX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { SignalBars } from '@/components/app/signal'
import { link, connectTo, explainBleError, toast } from '@/core/controller.js'

type Found = { id: string; name: string; rssi: number | null; seen: number }

// App only: our own list of nearby bridges, instead of a system chooser.
// Scans while open; tapping one connects and remembers it.
export function DevicePicker({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [found, setFound] = useState<Map<string, Found>>(new Map())
  const [slow, setSlow] = useState(false)
  const scanning = useRef(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setFound(new Map())
    setSlow(false)
    const slowTimer = setTimeout(() => setSlow(true), 8000)
    ;(async () => {
      try {
        if (!(await link.ensureEnabled())) throw new Error('Bluetooth is off.')
        if (cancelled) return
        scanning.current = true
        await link.scan((d) => {
          if (cancelled) return
          setFound((m) => new Map(m).set(d.id, { ...d, seen: Date.now() }))
        })
      } catch (err) {
        if (!cancelled) { toast(explainBleError(err), 'error'); onOpenChange(false) }
      }
    })()
    return () => {
      cancelled = true
      clearTimeout(slowTimer)
      if (scanning.current) { scanning.current = false; link.stopScan() }
    }
  }, [open, onOpenChange])

  const pick = (d: Found) => {
    onOpenChange(false) // closing stops the scan before connecting
    connectTo(d.id, d.name)
  }

  const list = [...found.values()].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999))
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="mx-auto w-full max-w-xl pb-6">
          <DrawerHeader className="text-left">
            <DrawerTitle>Nearby bridges</DrawerTitle>
            <DrawerDescription>Open WiFried Bridge on the Flipper (Apps, GPIO). It shows up here as WiFry.</DrawerDescription>
          </DrawerHeader>
          <ul className="mx-4 divide-y overflow-hidden rounded-xl border bg-card">
            {list.map((d) => (
              <li key={d.id}>
                <button onClick={() => pick(d)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted">
                  <span className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-foreground"><Bluetooth className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{d.name}</span>
                    <span className="block truncate font-mono text-xs text-muted-foreground">{d.id}</span>
                  </span>
                  {d.rssi !== null && <SignalBars rssi={d.rssi} />}
                </button>
              </li>
            ))}
            <li className="flex items-center gap-3 px-4 py-3.5 text-sm text-muted-foreground">
              {slow && !list.length ? <SearchX className="size-4" /> : <Loader2 className="size-4 animate-spin" />}
              {slow && !list.length
                ? 'Nothing yet. Is the Flipper close, with WiFried Bridge open?'
                : 'Searching…'}
            </li>
          </ul>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
