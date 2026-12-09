import { useRef, useState } from 'react'
import { ChevronDown, Folder, File, RefreshCw, SendHorizonal, Monitor, Sun, Moon, Unplug, Trash2, ExternalLink, ArrowUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Feed } from '@/screens/detect'
import { state, link, board, setSetting, disconnect, forgetDevice, toast, openExternal, isNative } from '@/core/controller.js'
import { parseLs } from '@/core/parsers.js'
import { useTheme, type ThemeChoice } from '@/lib/theme'
import { bytes } from '@/lib/format'

const TOGGLES = [
  ['ChanHop', 'Hop channels', 'Needed to hear networks on every channel.'],
  ['SavePCAP', 'Save captures', 'Write packet captures to the SD card.'],
  ['EnableLED', 'Board light', 'Turn the board’s status light on or off.'],
] as const

export function MoreScreen() {
  return (
    <div className="flex flex-col gap-4">
      <Appearance />
      <Bridge />
      <BoardSettings />
      <SdCard />
      <Console />
      <Author />
      <About />
    </div>
  )
}

function Card({ title, children, description }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card">
      <div className="px-4 pt-4 pb-3">
        <h2 className="font-medium">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  )
}

function Appearance() {
  const { choice, setTheme } = useTheme()
  return (
    <Card title="Appearance">
      <div className="px-4 pb-4">
        <ToggleGroup type="single" variant="outline" value={choice} onValueChange={(v) => v && setTheme(v as ThemeChoice)} className="w-full">
          <ToggleGroupItem value="system" className="h-11 flex-1"><Monitor /> Phone</ToggleGroupItem>
          <ToggleGroupItem value="light" className="h-11 flex-1"><Sun /> Light</ToggleGroupItem>
          <ToggleGroupItem value="dark" className="h-11 flex-1"><Moon /> Dark</ToggleGroupItem>
        </ToggleGroup>
      </div>
    </Card>
  )
}

function Bridge() {
  const i = state.info
  const sd = i['SD Card'] === 'Connected' ? `Connected, ${i['SD Card Size'] ?? ''}` : (i['SD Card'] ?? 'Unknown')
  return (
    <Card title={link.deviceName || 'Bridge'} description="Connects on its own whenever you open the app and the Flipper is near.">
      <dl className="mx-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl bg-muted/50 p-3 text-sm">
        <dt className="text-muted-foreground">Board</dt><dd>{i.Hardware ?? 'Unknown'}</dd>
        <dt className="text-muted-foreground">Firmware</dt><dd>{i.Firmware ? `${i.Firmware} ${i.Version ?? ''}` : 'No answer'}</dd>
        <dt className="text-muted-foreground">SD card</dt><dd>{sd}</dd>
      </dl>
      <div className="grid grid-cols-2 gap-2 p-4">
        <Button size="touch" variant="outline" onClick={disconnect}><Unplug /> Disconnect</Button>
        <Button size="touch" variant="ghost" className="text-destructive" onClick={() => forgetDevice()}><Trash2 /> Forget</Button>
      </div>
    </Card>
  )
}

function BoardSettings() {
  const rows = TOGGLES.map(([name, label, help]) => ({ name, label, help, s: state.settings.find((x) => x.name === name) }))
    .filter((r) => r.s)
  return (
    <Card title="Board settings" description="Saved on the board itself.">
      {rows.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-muted-foreground">The board hasn't reported its settings yet.</p>
      ) : (
        <ul className="divide-y border-t">
          {rows.map(({ name, label, help, s }) => (
            <li key={`${name}-${state.settingsRev}`}>
              <label className="flex items-center gap-4 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">{help}</span>
                </span>
                <Switch defaultChecked={s!.value === 'true'} onCheckedChange={(on) => setSetting(name, on)} aria-label={label} />
              </label>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function SdCard() {
  const [path, setPath] = useState('/')
  const [entries, setEntries] = useState<{ name: string; size: number }[] | null>(null)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const token = useRef(0) // only the latest folder tapped may fill the list

  const load = async (p: string) => {
    if (state.activity) return toast('Stop the current activity first. Commands would mix with its output.', 'error')
    const mine = ++token.current
    setLoaded(true); setPath(p); setEntries(null); setError('')
    let list: { name: string; size: number }[] = []
    let err = ''
    try {
      // Quoted so folders with spaces work; Marauder's parser keeps a "quoted arg" whole.
      if (p.includes('"')) throw new Error('this folder name has a quote in it')
      list = parseLs(await board.run(`ls "${p}"`, { timeout: 5000 }))
    } catch (e) {
      err = `Couldn't read the SD card: ${(e as Error).message}`
    }
    if (mine !== token.current) return
    setEntries(list); setError(err)
  }
  const parent = path.replace(/\/?[^/]+\/?$/, '') || '/'
  const isDir = (f: { name: string; size: number }) => f.size === 0 && !f.name.includes('.')

  return (
    <Card title="SD card" description="Files the board saved, like wardrive logs and captures.">
      {!loaded ? (
        <div className="px-4 pb-4"><Button size="touch" variant="outline" className="w-full" onClick={() => load('/')}><Folder /> Browse files</Button></div>
      ) : (
        <div className="border-t">
          <div className="flex items-center gap-2 px-4 py-2">
            <code className="min-w-0 flex-1 truncate text-sm">{path}</code>
            <Button size="icon-touch" variant="ghost" onClick={() => load(path)} aria-label="Refresh"><RefreshCw /></Button>
          </div>
          {error && <p className="px-4 pb-3 text-sm text-destructive">{error}</p>}
          <ul className="divide-y border-t">
            {path !== '/' && (
              <li><button onClick={() => load(parent)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm"><ArrowUp className="size-4 text-muted-foreground" /> Up one folder</button></li>
            )}
            {entries === null ? (
              <li className="px-4 py-3 text-sm text-muted-foreground">Reading…</li>
            ) : error ? null : entries.length === 0 ? (
              <li className="px-4 py-3 text-sm text-muted-foreground">Nothing listed. If this folder has files, the board may not have answered: tap refresh.</li>
            ) : entries.map((f) => (
              <li key={f.name}>
                {isDir(f) ? (
                  <button onClick={() => load(`${path.replace(/\/$/, '')}/${f.name}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm">
                    <Folder className="size-4 text-primary" /> <span className="truncate">{f.name}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3 text-sm">
                    <File className="size-4 text-muted-foreground" /> <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <span className="text-xs text-muted-foreground tabular">{bytes(f.size)}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  )
}

function Console() {
  const [cmd, setCmd] = useState('')
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const c = cmd.trim()
    if (!c) return
    if (state.activity) return toast('Stop the current activity first. Commands would mix with its output.', 'error')
    setCmd('')
    try { await board.run(c, { timeout: 2000 }) } catch (err) { toast((err as Error).message, 'error') }
  }
  return (
    <Collapsible className="rounded-2xl border bg-card">
      <CollapsibleTrigger className="group flex w-full items-center justify-between px-4 py-4 text-left outline-none">
        <span>
          <span className="block font-medium">Console</span>
          <span className="block text-sm text-muted-foreground">Type Marauder commands directly. For advanced use.</span>
        </span>
        <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t">
        <Feed lines={state.console.slice(-200)} className="h-64 max-h-none" />
        <form onSubmit={send} className="flex gap-2 border-t p-3">
          <Input value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="e.g. help" aria-label="Command"
            autoCapitalize="off" autoComplete="off" spellCheck={false} className="h-11 rounded-xl font-mono text-base md:text-sm" />
          <Button size="icon-touch" type="submit" aria-label="Send"><SendHorizonal /></Button>
        </form>
      </CollapsibleContent>
    </Collapsible>
  )
}

// On native the WebView can't open a new window, so intercept and hand the link's
// own href to the OS (single source of truth). On web, do nothing and let the
// <a target="_blank"> open a tab as usual.
const onExternal = (e: React.MouseEvent<HTMLAnchorElement>) => {
  if (isNative) { e.preventDefault(); void openExternal(e.currentTarget.href) }
}

const LinkedInIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 110-4.12 2.06 2.06 0 010 4.12zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0z"/>
  </svg>
)
const GitHubIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M12 .5A11.5 11.5 0 0 0 .5 12a11.5 11.5 0 0 0 7.86 10.92c.57.1.78-.25.78-.55v-2c-3.2.7-3.88-1.38-3.88-1.38-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.2 1.77 1.2 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.26.73-1.55-2.56-.3-5.26-1.28-5.26-5.7 0-1.26.45-2.3 1.2-3.11-.12-.3-.52-1.48.1-3.08 0 0 .97-.31 3.2 1.18a11 11 0 0 1 5.8 0c2.2-1.49 3.18-1.18 3.18-1.18.63 1.6.23 2.78.12 3.08.75.81 1.2 1.85 1.2 3.11 0 4.43-2.7 5.4-5.28 5.68.42.36.78 1.06.78 2.14v3.18c0 .3.2.66.8.54A11.5 11.5 0 0 0 23.5 12 11.5 11.5 0 0 0 12 .5z"/>
  </svg>
)

function Author() {
  return (
    <Card title="Author">
      <div className="flex items-start gap-3 px-4 pb-4">
        <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent text-base font-semibold text-accent-foreground">SHS</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">Shaid Hasan Shawon</p>
          <p className="text-sm text-muted-foreground">Senior Software Engineer &amp; Cyber Security Researcher</p>
          <div className="mt-3 flex gap-2">
            <Button asChild size="touch" variant="outline" className="flex-1">
              <a href="https://www.linkedin.com/in/pyshawon/" target="_blank" rel="noopener noreferrer" onClick={onExternal}><LinkedInIcon className="size-4" /> LinkedIn</a>
            </Button>
            <Button asChild size="touch" variant="outline" className="flex-1">
              <a href="https://github.com/pyshawon" target="_blank" rel="noopener noreferrer" onClick={onExternal}><GitHubIcon className="size-4" /> GitHub</a>
            </Button>
          </div>
        </div>
      </div>
    </Card>
  )
}

function About() {
  return (
    <Card title="About" description={`Flipper-WiFried ${__APP_VERSION__}, MIT licensed. For learning on equipment you own or are allowed to test. Nothing leaves this phone except what you export.`}>
      <div className="px-4 pb-4">
        <Button asChild size="touch" variant="outline" className="w-full">
          <a href="https://github.com/pyshawon/flipper-wifried" target="_blank" rel="noopener noreferrer" onClick={onExternal}><ExternalLink /> Source code and docs</a>
        </Button>
      </div>
    </Card>
  )
}
