// Bluetooth link to the WiFried Bridge app on the Flipper (Nordic UART Service).
// The only Bluetooth-specific file. It runs on the Capacitor Bluetooth LE plugin:
// Android's own Bluetooth in the app, Web Bluetooth in a browser.
import { BleClient } from '@capacitor-community/bluetooth-le';
import { Capacitor } from '@capacitor/core';

const NUS = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const RX = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // we write commands here
const TX = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // board output arrives here
const MAX_CHUNK = 180; // stays under the smallest MTU Chrome negotiates in practice

export const isNative = Capacitor.isNativePlatform();
export const bluetoothSupported = () => isNative || (typeof navigator !== 'undefined' && !!navigator.bluetooth);

export class BleLink extends EventTarget {
  #id = null;
  #name = '';
  #known = false; // the plugin can open #id without a chooser (always in the app)
  #init = null;
  #chunk = 20;
  #writes = Promise.resolve();
  #decoder = new TextDecoder();
  #attempt = 0; // only the newest connect may change the link's state

  state = 'disconnected'; // disconnected | connecting | connected

  get deviceName() {
    return this.#name;
  }

  get deviceId() {
    return this.#id;
  }

  get canReconnect() {
    return !!this.#id && this.#known;
  }

  // Asks for the Nearby devices permission (app) once; later calls reuse the answer.
  #ready() {
    this.#init ??= BleClient.initialize({ androidNeverForLocation: true }).catch((err) => {
      this.#init = null; // let the next tap ask again
      throw err;
    });
    return this.#init;
  }

  // App only: makes sure Bluetooth is on, asking Android to turn it on if not.
  async ensureEnabled() {
    await this.#ready();
    if (!isNative || (await BleClient.isEnabled())) return true;
    try { await BleClient.requestEnable(); } catch { return false; }
    return BleClient.isEnabled();
  }

  // App only: lists nearby bridges as they are heard. Call stopScan() when done.
  async scan(onDevice) {
    await this.#ready();
    await BleClient.requestLEScan({ services: [NUS], allowDuplicates: true }, (r) => {
      onDevice({ id: r.device.deviceId, name: r.device.name || r.localName || 'Unnamed bridge', rssi: r.rssi ?? null });
    });
  }

  async stopScan() {
    try { await BleClient.stopLEScan(); } catch { /* not scanning */ }
  }

  // Browser only: shows Chrome's device chooser. Must be called from a tap.
  async choose() {
    await this.#ready();
    const d = await BleClient.requestDevice({ services: [NUS] });
    this.use(d.deviceId, d.name);
    await this.connect();
  }

  // Points the link at a remembered or picked device without connecting.
  use(id, name = '') {
    this.#id = id;
    this.#name = name;
    this.#known = isNative || this.#known;
  }

  // Browser: picks up a device this site was allowed before, where Chrome offers
  // that (getDevices). The app can always open a remembered device directly.
  async restore(id, name) {
    if (this.#id || !id) return false;
    if (isNative) { this.use(id, name); return true; }
    if (!navigator.bluetooth?.getDevices) return false;
    await this.#ready();
    const found = await BleClient.getDevices([id]);
    if (this.#id || !found.length) return false;
    this.#id = id;
    this.#name = found[0].name || name;
    this.#known = true;
    return true;
  }

  // App only: whether Bluetooth is on, without asking to turn it on.
  async isEnabled() {
    if (!isNative) return true;
    await this.#ready();
    return BleClient.isEnabled();
  }

  // `pair`: only a connect the user asked for may show Android's PIN dialog.
  // An automatic one fails with NOT_PAIRED instead of popping it up again and again.
  async connect({ pair = true } = {}) {
    if (!this.#id) throw new Error('Choose a device first.');
    const id = this.#id;
    const mine = ++this.#attempt;
    await this.#ready();
    this.#state('connecting');
    try {
      await BleClient.connect(id, () => this.#onDisconnect(id), { timeout: 10000 });
      if (isNative) {
        // Pair before subscribing, so Android shows its PIN dialog in the app
        // (not as a notification), and give the user time to compare PINs.
        if (!(await BleClient.isBonded(id))) {
          if (!pair) throw Object.assign(new Error('Not paired.'), { code: 'NOT_PAIRED' });
          await BleClient.createBond(id, { timeout: 60000 });
        }
        const mtu = await BleClient.getMtu(id).catch(() => 23);
        this.#chunk = Math.max(20, Math.min(MAX_CHUNK, mtu - 3));
      } else {
        this.#chunk = MAX_CHUNK;
      }
      this.#decoder = new TextDecoder();
      // Subscribing touches a protected attribute (PIN pairing the first time in
      // a browser). The bridge only sends output once we are subscribed.
      await BleClient.startNotifications(id, NUS, TX, (view) => {
        const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
        this.dispatchEvent(new CustomEvent('data', { detail: this.#decoder.decode(bytes, { stream: true }) }));
      }, { timeout: 60000 });
      this.#known = true;
      if (mine !== this.#attempt) throw new Error('Superseded by a newer connect.');
      this.#state('connected');
    } catch (err) {
      // An older attempt failing late must not tear down a newer, working one.
      if (mine === this.#attempt) {
        await BleClient.disconnect(id).catch(() => {});
        this.#state('disconnected');
      }
      throw err;
    }
  }

  async disconnect() {
    this.#attempt++; // a connect still in flight must not finish as 'connected' after this
    if (!this.#id) return;
    const id = this.#id;
    await BleClient.disconnect(id).catch(() => {});
    this.#onDisconnect(id); // the plugin doesn't always report our own disconnect
  }

  // Forgets the device (it stays paired in Android's settings).
  async forget() {
    await this.disconnect();
    this.#id = null;
    this.#name = '';
    this.#known = false;
    this.#state('disconnected');
  }

  #onDisconnect(id) {
    if (id !== this.#id || this.state === 'disconnected') return;
    this.#state('disconnected');
  }

  // Writes are queued so commands never interleave on the wire.
  write(text) {
    const bytes = new TextEncoder().encode(text);
    const job = this.#writes.then(async () => {
      if (this.state !== 'connected') throw new Error('Not connected.');
      for (let i = 0; i < bytes.length; i += this.#chunk) {
        const part = bytes.slice(i, i + this.#chunk);
        await BleClient.write(this.#id, NUS, RX, new DataView(part.buffer));
      }
    });
    this.#writes = job.catch(() => {}); // a failed write must not block later ones
    return job;
  }

  #state(s) {
    if (this.state === s) return;
    this.state = s;
    this.dispatchEvent(new CustomEvent('state', { detail: s }));
  }
}
