import { useState } from 'react'
import { Bluetooth, ChevronDown, Loader2, TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Wordmark } from '@/components/app/logo'
import { ThemeToggle } from '@/components/app/theme-toggle'
import { DevicePicker } from '@/components/app/device-picker'
import { state, link, supported, isNative, connect, reconnectNow, stopReconnecting } from '@/core/controller.js'

const STEPS = [
  'Attach the board to the Flipper and screw on its antenna.',
  'On the Flipper, open Apps, then GPIO, then WiFried Bridge.',
  'Tap Find my Flipper and pick WiFry. The first time, check the PIN on the phone matches the Flipper, then confirm on both.',
]

const NEEDS = {
  off: { title: 'Bluetooth is off', text: 'Turn on Bluetooth, then tap Connect.' },
  pair: { title: 'Pair again', text: 'The phone no longer has this Flipper paired. Tap Connect to pair it.' },
  permission: { title: 'Allow Nearby devices', text: 'WiFried needs the Nearby devices permission to use Bluetooth. Tap Connect to allow it.' },
}

export function ConnectScreen() {
  const [picking, setPicking] = useState(false)
  // Only a connect the user started shows "Connecting"; automatic tries keep Stop and Other device on screen.
  // (In a browser, Chrome's own chooser is open until the state reaches 'connecting'.)
  const busy = state.connectingManually && (isNative || link.state === 'connecting')
  const name = link.deviceName || 'WiFry'
  // In the app the picker is our own list; in a browser it is Chrome's chooser.
  // Pause automatic tries first, or a retry can grab the old bridge while the user picks another.
  const find = () => { stopReconnecting(); if (isNative) setPicking(true); else connect({ choose: true }) }

  return (
    <div className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-xl flex-col px-5">
      <div className="flex h-14 items-center justify-end"><ThemeToggle /></div>

      <div className="flex flex-1 flex-col justify-center gap-8 pb-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <Wordmark size="lg" />
          <p className="max-w-xs text-balance text-muted-foreground">
            See the Wi-Fi and Bluetooth around you, from your Flipper and Scout Lite.
          </p>
        </div>

        {!supported ? (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertTitle>Bluetooth isn't available here</AlertTitle>
            <AlertDescription>Use the WiFried Android app, or open this page in Chrome on Android or a computer.</AlertDescription>
          </Alert>
        ) : (
          <div className="flex flex-col gap-3">
            {state.lostConnection && !busy && !state.reconnecting && (
              <Alert>
                <TriangleAlert />
                <AlertTitle>Connection lost</AlertTitle>
                <AlertDescription>Is the Flipper in range, with WiFried Bridge open?</AlertDescription>
              </Alert>
            )}

            {state.needsTap && !busy && (
              <Alert>
                <TriangleAlert />
                <AlertTitle>{NEEDS[state.needsTap].title}</AlertTitle>
                <AlertDescription>{NEEDS[state.needsTap].text}</AlertDescription>
              </Alert>
            )}

            {busy || (state.reconnecting && !state.needsTap) ? (
              <div className="flex flex-col items-center gap-4 rounded-2xl border bg-card p-6 text-center">
                <span className="relative flex size-14 items-center justify-center rounded-full bg-accent text-accent-foreground">
                  <Bluetooth className="size-6" />
                  <Loader2 className="absolute size-14 animate-spin text-primary/40" strokeWidth={1.2} />
                </span>
                <div>
                  <p className="font-medium">{busy ? `Connecting to ${name}…` : `Looking for ${name}…`}</p>
                  <p className="mt-1 text-sm text-balance text-muted-foreground">
                    {busy
                      ? 'If the phone asks to pair, check the PIN matches the Flipper, then confirm on both.'
                      : 'Keep the Flipper close with WiFried Bridge open. It connects on its own.'}
                  </p>
                </div>
                {!busy && (
                  <div className="flex w-full gap-2">
                    <Button variant="outline" size="touch" className="flex-1" onClick={find}>Other device</Button>
                    <Button variant="ghost" size="touch" className="flex-1" onClick={stopReconnecting}>Stop</Button>
                  </div>
                )}
              </div>
            ) : link.canReconnect ? (
              <>
                <Button size="xl" onClick={reconnectNow}><Bluetooth /> Connect to {name}</Button>
                <Button size="touch" variant="ghost" onClick={find}>Choose another device</Button>
              </>
            ) : (
              <Button size="xl" onClick={find}><Bluetooth /> Find my Flipper</Button>
            )}
          </div>
        )}

        <Collapsible className="rounded-2xl border bg-card">
          <CollapsibleTrigger className="group flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-medium outline-none">
            First time? Set up in three steps
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ol className="flex flex-col gap-3 px-4 pb-4">
              {STEPS.map((s, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{i + 1}</span>
                  <span className="pt-0.5 text-muted-foreground">{s}</span>
                </li>
              ))}
            </ol>
          </CollapsibleContent>
        </Collapsible>

        <p className="text-center text-xs text-muted-foreground">For learning on equipment you own or are allowed to test.</p>
      </div>

      {isNative && <DevicePicker open={picking} onOpenChange={setPicking} />}
    </div>
  )
}
