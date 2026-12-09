// Light, dark, or follow the phone. Stored on this device only.
import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'
const KEY = 'wifried.theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

function read(): ThemeChoice {
  let v: string | null = null
  try { v = localStorage.getItem(KEY) } catch { /* storage blocked: follow the phone */ }
  return v === 'light' || v === 'dark' ? v : 'system'
}

let choice = read()

export const resolved = () => (choice === 'system' ? (media.matches ? 'dark' : 'light') : choice)

function apply() {
  const dark = resolved() === 'dark'
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#171412' : '#fcfbfa')
  listeners.forEach((fn) => fn())
}

export function setTheme(next: ThemeChoice) {
  choice = next
  try { localStorage.setItem(KEY, next) } catch { /* private mode: still applies now */ }
  apply()
}

media.addEventListener('change', () => { if (choice === 'system') apply() })
apply()

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

export function useTheme() {
  const value = useSyncExternalStore(subscribe, () => `${choice}|${resolved()}`)
  const [c, r] = value.split('|') as [ThemeChoice, 'light' | 'dark']
  return { choice: c, resolved: r, setTheme }
}
