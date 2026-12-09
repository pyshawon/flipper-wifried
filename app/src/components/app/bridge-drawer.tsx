import { Unplug, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Drawer, DrawerContent, DrawerDescription, DrawerFooter, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { state, link, disconnect, forgetDevice } from '@/core/controller.js'

// The connected bridge: what it is, and how to let go of it.
export function BridgeDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const i = state.info
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="mx-auto w-full max-w-xl">
          <DrawerHeader className="text-left">
            <DrawerTitle>{link.deviceName || 'Bridge'}</DrawerTitle>
            <DrawerDescription>Connected. The app reconnects to it on its own each time you open it.</DrawerDescription>
          </DrawerHeader>
          <dl className="mx-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-xl border bg-muted/40 p-4 text-sm">
            <dt className="text-muted-foreground">Board</dt><dd>{i.Hardware ?? 'Unknown'}</dd>
            <dt className="text-muted-foreground">Firmware</dt><dd>{i.Firmware ? `${i.Firmware} ${i.Version ?? ''}` : 'No answer yet'}</dd>
          </dl>
          <DrawerFooter>
            <Button size="touch" variant="outline" onClick={() => { onOpenChange(false); disconnect() }}>
              <Unplug /> Disconnect
            </Button>
            <Button size="touch" variant="ghost" className="text-destructive" onClick={() => { onOpenChange(false); forgetDevice() }}>
              <Trash2 /> Forget this bridge
            </Button>
          </DrawerFooter>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
