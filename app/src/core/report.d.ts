import type { Network } from './controller'

export type FindingLevel = 'info' | 'warn' | 'risk'
export interface Finding {
  level: FindingLevel
  title: string
  detail: string
}
export interface AirspaceReport {
  total: number
  open: number
  secured: number
  hidden: number
  on24: number
  on5: number
  busyChannel: number
  busyCount: number
  duplicates: { ssid: string; count: number }[]
  score: number
  grade: 'A' | 'B' | 'C' | 'D' | 'F'
  findings: Finding[]
}

export function airspaceReport(nets: Network[]): AirspaceReport
