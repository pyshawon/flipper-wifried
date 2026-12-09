export interface LabNetwork { bssid: string; ssid: string; channel: number; addedAt: number }
export interface RunEntry { at: number; action: string; ssid: string; bssid: string; seconds: number; reason: string }
export const store: {
  labNetworks(): LabNetwork[]
  isLab(bssid: string): boolean
  addLab(n: { bssid: string; ssid: string; channel: number }): void
  setLabChannel(bssid: string, channel: number): void
  removeLab(bssid: string): void
  consented(): boolean
  giveConsent(): void
  device(): { id: string; name: string } | null
  runLog(): RunEntry[]
  logRun(entry: Omit<RunEntry, 'at'>): void
  clearLog(): void
}
