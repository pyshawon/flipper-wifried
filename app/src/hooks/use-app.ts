import { useSyncExternalStore } from 'react'
import { subscribe, version } from '@/core/controller.js'

// Re-renders the caller whenever app state changes (at most once per frame).
export function useApp() {
  return useSyncExternalStore(subscribe, version)
}
