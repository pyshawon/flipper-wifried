import { useState } from 'react'
import { FlaskConical, KeyRound, Unplug, ShieldCheck, History, ChevronDown, Trash2, Play, Square, Fingerprint, Globe, Copy, Waypoints, Music, Bluetooth, Siren } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Feed } from '@/screens/detect'
import { state, labCommands, broadcastCommands, startActivity, stopActivity, setTab, toast, render } from '@/core/controller.js'
import { store, type LabNetwork } from '@/core/store.js'
import { deauthTargetError } from '@/core/parsers.js'

// Each test, in plain words: what it does, and what to do about the result.
// They run top to bottom here, roughly from passive listening to active transmit.
const TESTS = {
  pmkid: {
    name: 'Password strength check', short: 'PMKID capture', seconds: 60, Icon: KeyRound,
    what: 'Listens for the key ID (PMKID) some routers hand out. With it, someone could try to guess your Wi-Fi password offline.',
    fix: 'If one is captured, use a long, random password (16+ characters), or WPA3 if your router has it.',
  },
  handshake: {
    name: 'Handshake capture', short: 'PMKID + deauth', seconds: 90, Icon: Fingerprint,
    what: 'Briefly knocks devices off, then grabs the 4-way handshake they send when they reconnect. That handshake lets someone guess your password offline.',
    fix: 'A long, random passphrase (16+ characters) makes offline guessing impractical. WPA3 stops this handshake capture entirely.',
  },
  deauth: {
    name: 'Disconnect test', short: 'Deauth', seconds: 15, Icon: Unplug,
    what: 'Sends disconnect frames to your router for a few seconds. Watch whether your phone or laptop drops off Wi-Fi.',
    fix: 'If they drop, turn on "Protected Management Frames" (PMF, 802.11w) in your router settings.',
  },
  evilportal: {
    name: 'Rogue portal', short: 'Evil Portal', seconds: 120, Icon: Globe,
    what: 'Stands up a fake "sign-in" Wi-Fi page, the trick a look-alike hotspot uses to capture what you type. Join it from a spare device to see how convincing it is.',
    fix: 'Check the exact network name before joining, never type real passwords into a captive page, and use a VPN on untrusted Wi-Fi. A custom page needs an SD card in the Flipper.',
  },
  eviltwin: {
    name: 'Evil-twin beacon', short: 'Beacon spam', seconds: 30, Icon: Copy, needsSsid: true,
    what: "Broadcasts a second network using your network's exact name, so a twin shows up in the Wi-Fi list right next to the real one.",
    fix: 'Be wary of duplicate network names. Business networks can use 802.1X / enterprise auth, so devices verify the network itself, not just its name.',
  },
} as const
type TestId = keyof typeof TESTS

// Broadcast tools: not aimed at one network. They transmit to every device in
// range, so they live in their own section with a loud warning, and don't take
// a BSSID or channel. Same consent gate and auto-stop timer as the tests above.
const CASTS = {
  beaconflood: {
    name: 'Fake network flood', short: 'Random SSIDs', seconds: 30, Icon: Waypoints,
    what: 'Fills the Wi-Fi list with a flood of made-up network names, so the real ones get buried in noise.',
    fix: 'Nothing to fix — it is clutter, not a break-in. It shows how easily the airwaves fill up.',
  },
  rickroll: {
    name: 'Rickroll networks', short: 'Rickroll beacon', seconds: 30, Icon: Music,
    what: 'The joke version of the flood — the fake network names spell out the lyrics to a certain song.',
    fix: 'Harmless. A fun way to watch beacon spam land in your own Wi-Fi list.',
  },
  blespam: {
    name: 'Bluetooth pairing spam', short: 'BLE spam', seconds: 30, Icon: Bluetooth,
    what: 'Pops fake pairing and notification prompts on nearby phones — the Apple, Android and Windows "connect?" popups.',
    fix: 'Turning Bluetooth off on the phone stops the popups. It is an annoyance, not a hack.',
  },
} as const
type CastId = keyof typeof CASTS

// What the confirm drawer and run() act on: a per-network test, or a broadcast tool.
type Pending = { kind: 'net'; test: TestId; net: LabNetwork } | { kind: 'cast'; tool: CastId }

export function LabScreen() {
  const [pending, setPending] = useState<Pending | null>(null)
  const consented = store.consented()
  const nets = store.labNetworks()

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border bg-card p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground"><FlaskConical className="size-5" /></span>
          <div>
            <h2 className="font-medium">Test your own Wi-Fi</h2>
            <p className="text-sm text-muted-foreground">A handful of checks show how your network holds up, from passive listening to active attacks.</p>
          </div>
        </div>
        <ul className="mt-4 flex flex-col gap-3">
          {Object.values(TESTS).map((t) => (
            <li key={t.name} className="flex gap-3 rounded-xl bg-muted/50 p-3">
              <t.Icon className="mt-0.5 size-4 shrink-0 text-primary" />
              <div className="text-sm">
                <p className="font-medium">{t.name} <span className="font-normal text-muted-foreground">({t.short}, {t.seconds} s)</span></p>
                <p className="mt-0.5 text-muted-foreground">{t.what}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {!consented ? <Consent /> : (
        <>
          {nets.length === 0 ? <EmptyLab /> : (
            <>
              <h2 className="mt-2 px-1 text-sm font-medium text-muted-foreground">Your networks</h2>
              {nets.map((n) => <LabCard key={n.bssid} net={n} onRun={(test) => setPending({ kind: 'net', test, net: n })} />)}
            </>
          )}
          <h2 className="mt-2 px-1 text-sm font-medium text-muted-foreground">Broadcast tools</h2>
          <BroadcastSection onRun={(tool) => setPending({ kind: 'cast', tool })} />
        </>
      )}

      {consented && (state.activity?.kind === 'lab' || state.labLines.length > 0) && (
        <section className="overflow-hidden rounded-2xl border bg-card">
          <h2 className="border-b px-4 py-3 text-sm font-medium">Board output</h2>
          <Feed lines={state.labLines.length ? state.labLines.slice(-60) : ['Waiting for output…']} />
        </section>
      )}

      {consented && <RunLog />}
      <ConfirmRun pending={pending} onClose={() => setPending(null)} />
    </div>
  )
}

function Consent() {
  const [ok, setOk] = useState(false)
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-card p-4">
      <div className="flex items-center gap-2 font-medium"><ShieldCheck className="size-4 text-primary" /> Before you start</div>
      <p className="text-sm text-muted-foreground">
        These tests send real frames. Running them on networks you don't own, or without written permission, is illegal in most countries.
        They only run on networks you add yourself, and each one stops on its own.
      </p>
      <Label className="flex items-start gap-3 rounded-xl border p-3 text-sm leading-snug font-normal">
        <Checkbox checked={ok} onCheckedChange={(v) => setOk(v === true)} className="mt-0.5" />
        I will only test networks I own or have written permission to test.
      </Label>
      <Button size="touch" disabled={!ok} onClick={() => { store.giveConsent(); render() }}>Open the lab</Button>
    </section>
  )
}

function EmptyLab() {
  const steps = ['Go to Scan and start a scan.', 'Tap your own network in the list.', 'Tick the box and choose Add to my lab.']
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-dashed p-4">
      <p className="font-medium">Add your network first</p>
      <ol className="flex flex-col gap-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{i + 1}</span>
            <span className="pt-0.5 text-muted-foreground">{s}</span>
          </li>
        ))}
      </ol>
      <Button size="touch" variant="outline" onClick={() => setTab('scan')}>Go to Scan</Button>
    </section>
  )
}

const CH24 = Array.from({ length: 13 }, (_, i) => i + 1) // 14 is Japan-only
const CH5 = [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165, 169, 173, 177]
// Channels in the same band as the scanned one, always including it.
function channelsFor(ch: number) {
  const list = ch <= 14 ? CH24 : CH5
  const ok = Number.isInteger(ch) && ch >= 1 && ch <= 177
  return !ok || list.includes(ch) ? list : [...list, ch].sort((a, b) => a - b)
}

function LabCard({ net, onRun }: { net: LabNetwork; onRun: (t: TestId) => void }) {
  const live = state.networks.get(net.bssid)
  const a = state.activity
  const running = a?.kind === 'lab' && a.meta.bssid === net.bssid ? (a.meta.action as TestId) : null
  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex items-start gap-3 p-4">
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{net.ssid || 'Hidden network'}</p>
          <p className="font-mono text-xs text-muted-foreground">{net.bssid}</p>
        </div>
        {live && <Badge variant="secondary" className="shrink-0 tabular">{live.rssi} dBm</Badge>}
      </div>
      {/* Marauder's scan reports the channel its radio was tuned to, not the one the
          router announces, so a nearby router can show up a channel or two off. */}
      <div className="flex items-center gap-3 border-t px-4 py-2.5">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">Channel from the scan; it can be a channel or two off for a router close by. Check your router's settings.</p>
        <Select value={String(net.channel)} disabled={!!a}
          onValueChange={(v) => { store.setLabChannel(net.bssid, Number(v)); render() }}>
          <SelectTrigger className="h-11! w-24 shrink-0 rounded-xl tabular" aria-label="Channel"><SelectValue /></SelectTrigger>
          <SelectContent>
            {channelsFor(net.channel).map((c) => <SelectItem key={c} value={String(c)}>Ch {c}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <ul className="divide-y border-t">
        {(Object.keys(TESTS) as TestId[]).map((id) => {
          const t = TESTS[id]
          const on = running === id
          const noName = 'needsSsid' in t && t.needsSsid && !net.ssid
          return (
            <li key={id} className="flex items-center gap-3 px-4 py-3">
              <t.Icon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t.name}</p>
                <p className="text-xs text-muted-foreground">
                  {noName ? 'Needs a network name (hidden network)' : `${t.short}, stops after ${t.seconds} s`}
                </p>
              </div>
              <Button size="touch" variant={on ? 'destructive' : 'secondary'} disabled={(!!a && !on) || noName}
                onClick={() => (on ? stopActivity() : onRun(id))}>
                {on ? <><Square className="fill-current" /> Stop</> : <><Play className="fill-current" /> Run</>}
              </Button>
            </li>
          )
        })}
      </ul>
      {!live && <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">Not heard in this session's scan. Scan first to check it's in range.</p>}
      <div className="border-t px-2 py-1">
        <Button variant="ghost" size="sm" className="text-muted-foreground" disabled={!!a}
          onClick={() => { store.removeLab(net.bssid); render() }}>
          <Trash2 /> Remove from lab
        </Button>
      </div>
    </section>
  )
}

function BroadcastSection({ onRun }: { onRun: (t: CastId) => void }) {
  const a = state.activity
  return (
    <section className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex items-start gap-3 border-b border-destructive/20 bg-destructive/5 p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-destructive/15 text-destructive"><Siren className="size-5" /></span>
        <p className="text-sm text-muted-foreground">
          These transmit to <span className="font-medium text-foreground">every device in range</span>, not just your own — a neighbour's phone can't opt out. Run them only when you know nobody else is nearby.
        </p>
      </div>
      <ul className="divide-y">
        {(Object.keys(CASTS) as CastId[]).map((id) => {
          const c = CASTS[id]
          const on = a?.kind === 'lab' && a.meta.action === id
          return (
            <li key={id} className="flex items-center gap-3 px-4 py-3">
              <c.Icon className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{c.name}</p>
                <p className="text-xs text-muted-foreground">{c.short}, stops after {c.seconds} s</p>
              </div>
              <Button size="touch" variant={on ? 'destructive' : 'secondary'} disabled={!!a && !on}
                onClick={() => (on ? stopActivity() : onRun(id))}>
                {on ? <><Square className="fill-current" /> Stop</> : <><Play className="fill-current" /> Run</>}
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ConfirmRun({ pending, onClose }: { pending: Pending | null; onClose: () => void }) {
  const [clientMac, setClientMac] = useState('')
  const close = () => { setClientMac(''); onClose() }
  // One drawer for both kinds: a per-network test, or a broadcast tool.
  const meta = pending ? (pending.kind === 'net' ? TESTS[pending.test] : CASTS[pending.tool]) : null
  const net = pending?.kind === 'net' ? pending.net : null
  const isCast = pending?.kind === 'cast'
  const canTarget = pending?.kind === 'net' && pending.test === 'deauth'
  // Same check the command builder uses, so Run can't start an invalid target.
  const macErr = canTarget ? deauthTargetError(clientMac, net?.bssid) : null
  const macBad = !!macErr
  const run = () => {
    if (!pending || !meta) return
    if (state.activity) { toast('Another test is already running. Stop it first.', 'error'); return close() }
    let commands: string[]
    try {
      commands = pending.kind === 'net'
        ? labCommands(pending.test, pending.net, canTarget ? { clientMac } : {})
        : broadcastCommands(pending.tool)
    } catch (err) {
      toast((err as Error).message, 'error')
      return close()
    }
    close()
    const started = Date.now()
    const action = pending.kind === 'net' ? pending.test : pending.tool
    const label = net ? `${meta.name} on ${net.ssid || net.bssid}` : meta.name
    startActivity('lab', label, commands, {
      maxSeconds: meta.seconds,
      // Broadcast tools send a single fire-and-forget attack command; Marauder
      // occasionally ignores one right after another command, so confirm it
      // actually started (retry once, else surface the failure) like detectors do.
      confirm: pending.kind === 'cast',
      meta: { action, bssid: net?.bssid ?? '' },
      onStop: (reason) => {
        store.logRun({ action: meta.name, ssid: net?.ssid ?? 'nearby devices', bssid: net?.bssid ?? '', seconds: Math.round((Date.now() - started) / 1000), reason })
        render()
      },
    }).catch((e) => toast((e as Error).message, 'error'))
  }
  return (
    <Drawer open={!!pending} repositionInputs={false} onOpenChange={(v) => { if (!v) close() }}>
      <DrawerContent>
        {pending && meta && (
          <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col">
            <DrawerHeader className="text-left">
              <DrawerTitle>{meta.name}</DrawerTitle>
              <DrawerDescription>{meta.what}</DrawerDescription>
            </DrawerHeader>
            {/* Body shrinks and scrolls so the footer (Run/Cancel) always stays
                on screen — including on short viewports and once the keyboard is
                up for the target field. */}
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4">
              {net ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl border bg-muted/40 p-4 text-sm">
                  <dt className="text-muted-foreground">Network</dt><dd className="truncate">{net.ssid || 'Hidden network'}</dd>
                  <dt className="text-muted-foreground">BSSID</dt><dd className="font-mono">{net.bssid}</dd>
                  <dt className="text-muted-foreground">Channel</dt><dd>{net.channel}</dd>
                  <dt className="text-muted-foreground">Stops after</dt><dd>{meta.seconds} seconds</dd>
                </dl>
              ) : (
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl border bg-muted/40 p-4 text-sm">
                  <dt className="text-muted-foreground">Reaches</dt><dd>Every device in range</dd>
                  <dt className="text-muted-foreground">Stops after</dt><dd>{meta.seconds} seconds</dd>
                </dl>
              )}
              {isCast && (
                <p className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                  <Siren className="mt-0.5 size-4 shrink-0" />
                  <span>This hits every nearby device, not just yours — a neighbour's phone can't opt out. Only run it when nobody else is in range.</span>
                </p>
              )}
              <p className="rounded-xl bg-accent p-3 text-sm text-accent-foreground">{meta.fix}</p>
              {canTarget && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="deauth-target" className="text-sm font-medium">Target device <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input id="deauth-target" inputMode="text" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                    placeholder="e.g. 12:34:56:78:9a:bc" value={clientMac}
                    onChange={(e) => setClientMac(e.target.value)}
                    aria-invalid={macBad} className={macBad ? 'border-destructive' : ''} />
                  <p className="text-xs text-muted-foreground">
                    {macErr ? macErr
                      : 'Leave blank to broadcast — which modern phones ignore. Enter one of your own devices’ Wi-Fi MAC to actually knock it off. Find it in that device’s Wi-Fi settings.'}
                  </p>
                </div>
              )}
            </div>
            <DrawerFooter>
              <Button size="touch" disabled={macBad} onClick={run}><Play className="fill-current" /> Run {meta.name.toLowerCase()}</Button>
              <Button size="touch" variant="ghost" onClick={close}>Cancel</Button>
            </DrawerFooter>
          </div>
        )}
      </DrawerContent>
    </Drawer>
  )
}

function RunLog() {
  const log = store.runLog()
  if (!log.length) return null
  return (
    <Collapsible className="rounded-2xl border bg-card">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 px-4 py-3.5 text-left text-sm font-medium outline-none">
        <History className="size-4 text-muted-foreground" /> Run log
        <span className="text-muted-foreground tabular">({log.length})</span>
        <ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="divide-y border-t">
          {log.slice(-20).reverse().map((r) => (
            <li key={r.at} className="px-4 py-2.5 text-sm">
              <p>{r.action} on {r.ssid || r.bssid}</p>
              <p className="text-xs text-muted-foreground">{new Date(r.at).toLocaleString()}, {r.seconds} s, {r.reason}</p>
            </li>
          ))}
        </ul>
        <div className="border-t px-2 py-1">
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { store.clearLog(); render() }}>Clear log</Button>
        </div>
      </CollapsibleContent>
    </Collapsible>
  )
}
