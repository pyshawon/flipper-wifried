// Types for controller.js, so the React screens are type-checked against it.
export interface Network {
  bssid: string; ssid: string; rssi: number; channel: number; band: string
  secured: boolean; seen: number; history: number[]
}
export interface DrivePoint {
  mac: string; ssid: string; auth: string; time: string; channel: number; rssi: number
  lat: number; lon: number; alt: number; accuracy: number; type: 'WIFI' | 'BLE'
}
export interface BtDevice { name: string; rssi: number; seen: number }
export interface Activity {
  kind: 'scan' | 'drive' | 'detect' | 'lab'; label: string; startedAt: number
  meta: { maxSeconds?: number; id?: string; bt?: boolean; action?: string; bssid?: string }
}
export interface Gps { fix: boolean | null; sats: number | null; lat: number | null; lon: number | null; accuracy: number | null; at: number }
export interface Setting { name: string; value: string }

export interface State {
  tab: 'scan' | 'drive' | 'detect' | 'lab' | 'more'
  lostConnection: boolean
  reconnecting: boolean
  needsTap: '' | 'off' | 'pair' | 'permission'
  connectingManually: boolean
  settingUp: boolean
  info: Record<string, string>
  settings: Setting[]
  settingsRev: number
  gps: Gps
  activity: Activity | null
  networks: Map<string, Network>
  drive: { points: DrivePoint[]; wifi: Set<string>; ble: Set<string>; file: string }
  bt: Map<string, BtDevice>
  lastDetect: string | null
  detectLines: string[]
  labLines: string[]
  console: string[]
}

export interface Link {
  state: 'disconnected' | 'connecting' | 'connected'
  readonly deviceName: string
  readonly deviceId: string | null
  readonly canReconnect: boolean
  ensureEnabled(): Promise<boolean>
  scan(onDevice: (d: { id: string; name: string; rssi: number | null }) => void): Promise<void>
  stopScan(): Promise<void>
}

export const isNative: boolean
export const supported: boolean
export const state: State
export const link: Link
export const board: { run(cmd: string, opts?: { timeout?: number }): Promise<string[] & { timedOut?: boolean }> }

export function subscribe(fn: () => void): () => void
export function version(): number
export function render(): void
export function setTab(tab: State['tab']): void
export function hasFix(): boolean
export function toast(message: string, kind?: 'info' | 'error' | 'success'): void
export function openExternal(url: string): Promise<void>
export function busyWith(kind: Activity['kind']): boolean
export function startActivity(
  kind: Activity['kind'], label: string, commands: string[],
  opts?: { meta?: Activity['meta']; maxSeconds?: number; onStop?: (reason: string) => void; confirm?: boolean },
): Promise<boolean>
export function stopActivity(reason?: string): Promise<void>
export function pollGps(): Promise<void>
export function loadSettings(): Promise<void>
export function setSetting(name: string, on: boolean): Promise<void>
export function disconnect(): void
export function forgetDevice(): Promise<void>
export function stopReconnecting(): void
export function connect(opts: { choose: boolean }): Promise<void>
export function connectTo(id: string, name: string): Promise<void>
export function reconnectNow(): Promise<void>
export function explainBleError(err: unknown): string
export function labCommands(action: string, target: { bssid: string; ssid?: string; channel: number }, opts?: { clientMac?: string }): string[]
export function broadcastCommands(action: string): string[]
