import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/lib/theme' // applies the saved theme before the first paint
import './index.css'
import App from './App.tsx'
import { isNative } from '@/core/controller.js'

if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo')) await import('@/dev/demo')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// The browser build works offline once loaded; the Android app ships its files.
if (!isNative && 'serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}
