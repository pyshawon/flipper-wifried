import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.pyshawon.wifried',
  appName: 'WiFried',
  webDir: 'dist',
  android: { backgroundColor: '#171412' },
  plugins: {
    BluetoothLe: {
      displayStrings: { scanning: 'Looking for your Flipper…', cancel: 'Cancel', availableDevices: 'Nearby bridges', noDeviceFound: 'No bridge found' },
    },
  },
}

export default config
