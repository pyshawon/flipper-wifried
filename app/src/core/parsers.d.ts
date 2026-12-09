export function signalLevel(rssi: number): number
export function isMac(text: string): boolean
export function deauthTargetError(clientMac?: string, bssid?: string): string | null
export function parseLs(lines: string[]): { name: string; size: number }[]
