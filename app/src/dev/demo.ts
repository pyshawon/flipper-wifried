// Dev only (?demo, or ?demo=drive etc.): fills the app with sample data so the
// screens can be reviewed without a Flipper. Never included in a production build.
import { state, link, render } from '@/core/controller.js'

const tab = new URLSearchParams(location.search).get('demo')
const l = link as unknown as { state: string; use: (id: string, name: string) => void }
l.use('AA:BB:CC:DD:EE:FF', 'WiFry')
l.state = 'connected'
if (tab && tab !== '1' && tab !== '') state.tab = tab as typeof state.tab
state.info = { Hardware: 'ESP32-C5', Firmware: 'Marauder', Version: 'v1.18.0', 'SD Card': 'Connected', 'SD Card Size': '29.7 GB' }
state.settings = [{ name: 'ChanHop', value: 'true' }, { name: 'SavePCAP', value: 'false' }, { name: 'EnableLED', value: 'true' }]
state.gps = { fix: true, sats: 7, lat: 23.78123, lon: 90.40712, accuracy: 4, at: Date.now() }
const names = ['Home-5G', 'TP-Link_2C1A', '', 'Starbucks WiFi', 'DIRECT-7F-HP', 'Pixel_4411', 'NETGEAR42', 'eduroam', 'Office Guest', 'ASUS_RT']
names.forEach((ssid, i) => {
  const ch = i % 3 === 0 ? [36, 44, 149][i % 3 === 0 ? (i / 3) % 3 : 0] : [1, 6, 11, 3][i % 4]
  const rssi = -40 - i * 5
  const bssid = `a4:2b:b0:1${i}:9c:${(10 + i).toString(16)}`
  state.networks.set(bssid, { bssid, ssid, rssi, channel: ch, band: ch > 14 ? '5 GHz' : '2.4 GHz', secured: i !== 3, seen: Date.now() - (i === 9 ? 90000 : 0), history: Array.from({ length: 30 }, (_, k) => rssi + Math.round(Math.sin(k / 3) * 6)) })
})
for (let i = 0; i < 6; i++) state.bt.set(i % 2 ? `5c:f3:70:2${i}:aa:0${i}` : ['Galaxy Buds2', 'Apple Watch', 'JBL Flip 5'][i / 2], { name: '', rssi: -50 - i * 7, seen: Date.now() - i * 4000 })
for (const [k, v] of state.bt) v.name = k
for (let i = 0; i < 120; i++) {
  const a = i / 12
  state.drive.points.push({ mac: `00:11:22:33:44:${i}`, ssid: 'x', auth: 'WPA2', time: '', channel: 6, rssi: -45 - (i % 40), lat: 23.78 + Math.sin(a) * 0.002 + i * 0.00002, lon: 90.40 + Math.cos(a) * 0.002, alt: 10, accuracy: 4, type: 'WIFI' })
  state.drive.wifi.add(`m${i}`)
}
state.drive.ble.add('b1'); state.drive.ble.add('b2')
state.lastDetect = 'bt'
if (new URLSearchParams(location.search).has('run')) {
  state.activity = { kind: 'scan', label: 'Scanning Wi-Fi', startedAt: Date.now() - 42000, meta: {} }
}
render()
