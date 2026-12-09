import { Toaster } from '@/components/ui/sonner'
import { ActivityBar, BottomNav, Header } from '@/components/app/shell'
import { ConnectScreen } from '@/screens/connect'
import { ScanScreen } from '@/screens/scan'
import { DriveScreen } from '@/screens/drive'
import { DetectScreen } from '@/screens/detect'
import { LabScreen } from '@/screens/lab'
import { MoreScreen } from '@/screens/more'
import { useApp } from '@/hooks/use-app'
import { state, link } from '@/core/controller.js'

const SCREENS = { scan: ScanScreen, drive: DriveScreen, detect: DetectScreen, lab: LabScreen, more: MoreScreen }

export default function App() {
  useApp()
  const connected = link.state === 'connected'
  const Screen = SCREENS[state.tab]
  return (
    <>
      {connected ? (
        <div className="flex min-h-dvh flex-col">
          <Header />
          <ActivityBar />
          {/* Nothing can start until the board has answered. */}
          <main inert={state.settingUp} className="mx-auto w-full max-w-xl flex-1 px-3 pt-4 pb-[calc(6rem+max(env(safe-area-inset-bottom),var(--safe-area-inset-bottom,0px)))] transition-opacity data-[inert=true]:opacity-50" data-inert={state.settingUp}>
            <Screen />
          </main>
          <BottomNav />
        </div>
      ) : (
        <ConnectScreen />
      )}
      <Toaster position="top-center" offset={{ top: 'calc(4rem + env(safe-area-inset-top))' }} mobileOffset={{ top: 'calc(4rem + env(safe-area-inset-top))' }} />
    </>
  )
}
