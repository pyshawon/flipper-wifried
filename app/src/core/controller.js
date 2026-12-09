// Flipper-WiFried: app state and the board activities (scan, wardrive, detect, lab).
// Plain JS on purpose: no React here, so the logic stays testable and portable.
// The UI subscribes with subscribe()/version() and reads `state` directly.
import { KeepAwake } from '@capacitor-community/keep-awake';
import { AppLauncher } from '@capacitor/app-launcher';
import { toast as sonner } from 'sonner';
import { BleLink, bluetoothSupported, isNative } from './ble.js';
import { Board } from './board.js';
import * as P from './parsers.js';
import { store } from './store.js';

export { isNative };
export const link = new BleLink();
export const board = new Board(link);

const MAX_FEED = 300;
const GPS_STALE_MS = 5 * 60000; // a position older than this no longer counts as a fix

export const state = {
  tab: 'scan',
  lostConnection: false,
  reconnecting: false, // trying a remembered bridge on our own
  needsTap: '', // why automatic reconnecting stopped: 'off' (Bluetooth), 'pair', 'permission', or ''
  connectingManually: false,
  settingUp: false, // true from connect until board info and settings are read
  info: {},
  settings: [],
  settingsRev: 0,
  gps: { fix: null, sats: null, lat: null, lon: null, accuracy: null, at: 0 },
  activity: null, // { kind, label, startedAt, timer?, meta }
  networks: new Map(), // bssid -> { bssid, ssid, rssi, channel, band, secured, seen, history }
  drive: { points: [], wifi: new Set(), ble: new Set(), file: '' },
  bt: new Map(), // name -> { name, rssi, seen }
  lastDetect: null,
  detectLines: [],
  labLines: [],
  console: [],
};

export const supported = bluetoothSupported();

export function toast(message, kind = 'info') {
  if (kind === 'error') sonner.error(message);
  else if (kind === 'success') sonner.success(message);
  else sonner(message);
}

// Open an external link in the system browser. Native only: in the Capacitor
// WebView a plain <a> (even target=_blank) can't open a new window, so AppLauncher
// hands the URL to the OS. On web the caller lets the <a target=_blank> work
// instead (see more.tsx), which keeps noopener and modified-click behaviour.
export async function openExternal(url) {
  try {
    const { completed } = await AppLauncher.openUrl({ url });
    if (!completed) toast("Couldn't open the link — no browser found on this device.", 'error');
  } catch {
    toast("Couldn't open the link.", 'error');
  }
}

/* ---------- UI subscription: at most one redraw per frame ---------- */

let rev = 0;
let scheduled = false;
const listeners = new Set();

export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const version = () => rev;

export function render() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    rev++;
    for (const fn of listeners) fn();
  });
}

setInterval(render, 1000); // keeps timers and "heard … ago" fresh

export function setTab(tab) {
  state.tab = tab;
  render();
}

// A fix counts only while recent, so an old one never passes for current.
export function hasFix() {
  const g = state.gps;
  // Polls (every 10 s) and logged drive rows refresh it; polls pause while a job runs.
  return !!g.fix && Date.now() - g.at < GPS_STALE_MS;
}

function pushFeed(arr, line) {
  arr.push(line);
  if (arr.length > MAX_FEED) arr.splice(0, arr.length - MAX_FEED);
}

// Lines we never want in result feeds: command echoes, banners, empty lines.
const isNoise = (line) => !line.trim() || line.startsWith('#') || /Stop with stopscan|Stopping WiFi/.test(line);

/* ---------- board output routing ---------- */

let btBuffer = '';

board.addEventListener('line', (e) => {
  const line = e.detail;
  // Mirror lab-run output to logcat so a test can be watched over adb. Capacitor only
  // forwards console to logcat in debug builds. Control bytes are escaped (SSIDs come
  // off the air) and anything credential-like (Evil Portal captures) is redacted.
  if (state.activity?.kind === 'lab') {
    const safe = /pass|user|login|email|pwd/i.test(line) ? '[redacted]'
      : line.replace(/[\u0000-\u001f\u007f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
    console.debug('[board]', safe);
  }
  pushFeed(state.console, line);
  const a = state.activity;
  if (!a) return render();
  if (a.kind === 'scan') onScanLine(line);
  else if (a.kind === 'drive') onDriveLine(line);
  else if (a.kind === 'detect' && !a.meta.bt && !isNoise(line)) pushFeed(state.detectLines, line);
  else if (a.kind === 'lab' && !isNoise(line)) pushFeed(state.labLines, line);
  render();
});

board.addEventListener('raw', (e) => {
  const a = state.activity;
  if (a?.kind !== 'detect' || !a.meta.bt) return;
  btBuffer += e.detail;
  const { devices, rest } = P.parseBtStream(btBuffer);
  btBuffer = rest.length > 4096 ? '' : rest;
  // Keyed by the advertised name. The board prints the MAC only for devices with
  // no name, so two devices sharing one name are indistinguishable here and merge
  // into one row (the "N heard" count can undercount them). That's a limit of the
  // serial output, not something we can split apart after the fact.
  for (const d of devices) state.bt.set(d.name, { ...d, seen: Date.now() });
  if (devices.length) render();
});

const MAX_NETWORKS = 2000; // a long scan shouldn't grow the map without bound

// Drops the network heard longest ago, to keep the map bounded on long sessions.
function capNetworks() {
  if (state.networks.size <= MAX_NETWORKS) return;
  let oldestKey = null;
  let oldest = Infinity;
  for (const [key, net] of state.networks) if (net.seen < oldest) { oldest = net.seen; oldestKey = key; }
  if (oldestKey !== null) state.networks.delete(oldestKey);
}

function onScanLine(line) {
  const n = P.parseScanLine(line);
  if (!n) return;
  const prev = state.networks.get(n.bssid);
  const history = prev ? prev.history : [];
  history.push(n.rssi);
  if (history.length > 60) history.shift();
  state.networks.set(n.bssid, { ...n, ssid: n.ssid || prev?.ssid || '', seen: Date.now(), history });
  capNetworks();
}

function onDriveLine(line) {
  const r = P.parseWardriveLine(line);
  if (!r) {
    const file = /^\/(wardrive_\d+\.log)$/.exec(line.trim());
    if (file) state.drive.file = file[1];
    return;
  }
  (r.type === 'WIFI' ? state.drive.wifi : state.drive.ble).add(r.mac);
  if (Number.isFinite(r.lat) && Number.isFinite(r.lon) && (r.lat !== 0 || r.lon !== 0)) {
    state.drive.points.push(r);
    if (state.drive.points.length > 20000) state.drive.points.shift();
    // Logged rows carry a position but no satellite count, so drop the stale one.
    state.gps = { ...state.gps, fix: true, sats: null, lat: r.lat, lon: r.lon, accuracy: r.accuracy, at: Date.now() };
  }
}

/* ---------- activities: one long-running board job at a time ---------- */

let awake = false;

// Android keeps the screen on until told otherwise. In a browser the lock is
// dropped when the page is hidden, so it is asked for again on return.
async function keepScreenOn(on) {
  awake = on;
  try {
    if (on) await KeepAwake.keepAwake();
    else await KeepAwake.allowSleep();
  } catch {
    // Not supported or not allowed right now; not important enough to report.
  }
}

// Starts run one after another, so two quick taps can't leave two commands running.
let starting = Promise.resolve();

const RUNNING = { scan: 'A scan', drive: 'A wardrive', detect: 'A detector', lab: 'A lab test' };
// Toasts and returns true when a different kind of job is running.
export function busyWith(kind) {
  if (!state.activity || state.activity.kind === kind) return false;
  toast(`${RUNNING[state.activity.kind] || state.activity.label} is running. Stop it first.`, 'error');
  return true;
}

export function startActivity(...args) {
  const run = starting.then(() => startNow(...args));
  starting = run.catch(() => {});
  return run;
}

// `confirm: true`: the board must answer the last command with something (Marauder
// prints "Stop with stopscan" and a file name). An echo and prompt with nothing
// between means it ignored the command. The board does that now and then right after
// other commands, and a second try works, so it is retried once before giving up.
// A reply that only timed out counts as started; the user can stop it.
// A new drive starts empty; if its start fails for any reason, the previous drive
// comes back so it can still be exported.
async function startNow(kind, ...rest) {
  const prev = state.drive;
  const ok = await startInner(kind, ...rest);
  if (!ok && kind === 'drive' && state.drive !== prev && !state.drive.points.length) {
    state.drive = prev;
    render();
  }
  return ok;
}

async function startInner(kind, label, commands, { meta = {}, maxSeconds = 0, onStop, confirm } = {}) {
  // Right after connecting, board info and settings are still loading; their
  // replies would mix with the activity's output. Refuse rather than start later.
  if (state.settingUp) {
    toast('Still reading the board. Try again in a moment.', 'error');
    return false;
  }
  // One kind of job replaces another only by the user stopping it first, so a tap
  // elsewhere never silently ends a wardrive or a lab run. Checked here, after the
  // start queue, so a queued start can't slip past.
  if (busyWith(kind)) return false;
  await stopActivity();
  btBuffer = '';
  if (kind === 'detect') { // cleared here, after the old detector has stopped
    state.bt.clear();
    state.detectLines.length = 0;
    state.lastDetect = meta.id;
  }
  if (kind === 'drive') state.drive = { points: [], wifi: new Set(), ble: new Set(), file: '' };
  if (kind === 'lab') state.labLines.length = 0;
  const activity = { kind, label, startedAt: Date.now(), meta: { ...meta, maxSeconds }, onStop };
  state.activity = activity;
  // The limit counts from the tap, so a slow start can't stretch a lab run.
  if (maxSeconds > 0) {
    activity.timer = setTimeout(() => {
      if (state.activity === activity) stopActivity('time limit');
    }, maxSeconds * 1000);
  }
  render();
  try {
    let reply = [];
    for (const cmd of commands) {
      if (state.activity !== activity) return false; // stopped while starting: send nothing more
      reply = await board.run(cmd);
    }
    const ignored = (r) => confirm && !r.timedOut && !r.some((l) => l.trim());
    if (ignored(reply) && state.activity === activity) {
      await board.run('stopscan', { timeout: 3000 });
      await new Promise((r) => setTimeout(r, 500));
      for (const cmd of commands) {
        if (state.activity !== activity) return false;
        reply = await board.run(cmd);
      }
    }
    if (ignored(reply) && state.activity === activity && link.state === 'connected') {
      await stopActivity('board did not start');
      toast("The board didn't start. Try again.", 'error');
      return false;
    }
  } catch (err) {
    if (state.activity === activity) {
      state.activity = null;
      clearTimeout(activity.timer);
      activity.onStop?.(`failed: ${err.message}`); // a lab run that sent some commands is still logged
    }
    toast(`Couldn't start: ${err.message}`, 'error');
    render();
    return false;
  }
  if (state.activity !== activity) return false;
  if (kind === 'drive') keepScreenOn(true);
  return true;
}

export async function stopActivity(reason = 'stopped') {
  const a = state.activity;
  if (!a) return;
  state.activity = null;
  clearTimeout(a.timer);
  if (awake) keepScreenOn(false);
  render();
  if (link.state === 'connected') {
    try {
      await board.run('stopscan', { timeout: 3000 });
    } catch {
      // The link dropped; the bridge stops the board when the phone disconnects.
    }
  }
  a.onStop?.(reason);
}

/* ---------- one-shot board queries ---------- */

let gpsBusy = false;

export async function pollGps() {
  if (gpsBusy || state.settingUp || state.activity || link.state !== 'connected') return;
  gpsBusy = true;
  try {
    const lines = [];
    // Give up if an activity started (don't type into it) or the link changed.
    const stale = () => state.activity || state.settingUp || link.state !== 'connected';
    for (const q of ['fix', 'sat', 'accuracy', 'lat', 'lon']) {
      if (stale()) return;
      lines.push(...(await board.run(`gps -g ${q}`, { timeout: 2000 })));
    }
    if (stale()) return;
    const g = P.parseGps(lines);
    // The module reports its last position even without a fix; only trust it with one.
    state.gps = { ...(g.fix ? g : { ...g, lat: null, lon: null }), at: Date.now() };
  } catch {
    // Link dropped mid-poll; the connection screen takes over.
  } finally {
    gpsBusy = false;
    render();
  }
}

export async function loadSettings() {
  const settings = P.parseSettings(await board.run('settings', { timeout: 5000 }));
  if (settings.length) state.settings = settings; // a slow, empty reply keeps what we had
  state.settingsRev++; // redraw the switches even if nothing changed
  render();
}

export async function setSetting(name, on) {
  if (state.activity) {
    state.settingsRev++; // flip the switch back: the board never took the change
    render();
    return toast('Stop the current activity first. Commands would mix with its output.', 'error');
  }
  try {
    await board.run(`settings -s ${name} ${on ? 'enable' : 'disable'}`, { timeout: 4000 });
    // Show the change now; the reload below corrects it if the board disagrees.
    state.settings = state.settings.map((s) => (s.name === name ? { ...s, value: on ? 'true' : 'false' } : s));
    await loadSettings();
  } catch (err) {
    state.settingsRev++;
    toast(err.message, 'error');
    render();
  }
}

let session = 0; // bumped per connection, so a setup from an older connection gives up

async function onConnected() {
  const mine = ++session;
  const current = () => mine === session && link.state === 'connected';
  // A failed command counts as no answer; only a changed connection stops setup.
  const ask = (cmd, opts) => board.run(cmd, opts).catch(() => []);
  state.settingUp = true; // the screens stay inert (no starts) until info and settings are read
  state.lostConnection = false;
  state.info = {};
  store.rememberDevice(link.deviceId, link.deviceName);
  toast(`Connected to ${link.deviceName || 'the bridge'}`, 'success');
  render();
  await ask('stopscan', { timeout: 2000 }); // in case a previous session left a scan running
  // The first commands go unanswered while the user confirms the PIN, so retry for a while.
  for (let i = 0; i < 5 && !state.info.Firmware && current(); i++) {
    if (i) await new Promise((r) => setTimeout(r, 3000));
    const lines = current() ? await ask('info') : [];
    if (current()) state.info = P.parseKeyValues(lines);
  }
  if (!current()) return;
  if (!state.info.Firmware) {
    toast('The board did not answer. Check it is seated on the Flipper’s GPIO header.', 'error');
  }
  try {
    await loadSettings();
  } catch {
    // Settings stay as they were; the More tab can still show the rest.
  }
  if (mine !== session) return; // a newer connection owns settingUp now
  state.settingUp = false;
  render();
  pollGps();
}

/* ---------- connecting ---------- */

let wasConnected = false;
let leaving = false; // the user disconnected: no auto-reconnect until they connect again
let manual = false; // the user is connecting; automatic retries stay out of the way
let retryTimer = null;

export function disconnect() {
  leaving = true;
  stopReconnecting();
  link.disconnect();
}

// Forgets the remembered bridge, so the app stops connecting to it on launch.
export async function forgetDevice() {
  leaving = true;
  stopReconnecting();
  store.forgetDevice();
  await link.forget();
  render();
}

let paused = false; // the user tapped Stop: no automatic tries until they connect again

export function stopReconnecting() {
  paused = true;
  clearTimeout(retryTimer);
  state.reconnecting = false;
  render();
}

// Keeps trying a remembered bridge while the app is open, backing off up to 15 s.
// In the app it never gives up: the Flipper may simply be out of range for now.
// A browser tries a few times only, since each try there is less certain.
function reconnectSoon(delay = 800, tries = 0) {
  clearTimeout(retryTimer);
  if (leaving || manual || paused || !link.canReconnect || link.state !== 'disconnected') return;
  if (!isNative && tries >= 5) { state.reconnecting = false; return render(); }
  state.reconnecting = true;
  render();
  retryTimer = setTimeout(async () => {
    if (leaving || manual || paused || link.state !== 'disconnected') return;
    if (document.visibilityState !== 'visible') { state.reconnecting = false; return render(); } // resumes on return
    // Stop, and say why, for anything a retry can't fix: the user has to act first.
    const giveUp = (why) => { state.needsTap = why; state.reconnecting = false; render(); };
    try {
      if (!(await link.isEnabled())) return giveUp('off');
      if (leaving || manual || paused) return;
      await link.connect({ pair: false });
      state.reconnecting = false;
      if (paused) { leaving = true; link.disconnect(); } // the user tapped Stop while it was connecting
    } catch (err) {
      if (manual || link.state !== 'disconnected') return; // the user took over; this try no longer counts
      if (err?.code === 'NOT_PAIRED') return giveUp('pair');
      if (/permission|denied|unauthori/i.test(err?.message ?? '')) return giveUp('permission');
      reconnectSoon(Math.min(Math.max(delay * 2, 800), 15000), tries + 1); // a first try at 0 still backs off
    }
  }, delay);
}

link.addEventListener('state', (e) => {
  if (e.detail === 'connected') {
    wasConnected = true;
    leaving = false;
    state.reconnecting = false;
    state.needsTap = '';
    clearTimeout(retryTimer);
    onConnected();
  } else if (e.detail === 'disconnected') {
    session++; // any setup still running belongs to the old connection
    state.settingUp = false;
    if (state.activity) {
      const a = state.activity;
      state.activity = null;
      clearTimeout(a.timer);
      if (awake) keepScreenOn(false);
      a.onStop?.(leaving ? 'disconnected' : 'connection lost');
    }
    // Only a drop the user didn't ask for, after a working connection, is "lost".
    if (wasConnected && !leaving) {
      state.lostConnection = true;
      reconnectSoon();
    }
    if (leaving) state.lostConnection = false;
    wasConnected = false;
  }
  render();
});

async function manually(fn) {
  clearTimeout(retryTimer);
  state.reconnecting = false;
  paused = false;
  manual = true;
  leaving = false;
  state.needsTap = '';
  state.connectingManually = true;
  render();
  try {
    await fn();
  } catch (err) {
    if (/cancel/i.test(err?.message ?? '')) return; // chooser closed (a missing service is NotFoundError too)
    toast(explainBleError(err), 'error');
  } finally {
    manual = false;
    state.connectingManually = false;
    render();
  }
}

// Browser: Chrome's chooser, or the device picked earlier in this page.
export const connect = ({ choose }) => manually(() => (choose || !link.canReconnect ? link.choose() : link.connect()));

// App: a device picked from our own list of nearby bridges.
export const connectTo = (id, name) => manually(async () => {
  if (!(await link.ensureEnabled())) throw new Error('Bluetooth is off.');
  if (link.state !== 'disconnected') {
    leaving = true; // switching devices is not a lost connection
    await link.disconnect();
    leaving = false;
  }
  link.use(id, name);
  await link.connect();
});

export const reconnectNow = () => manually(async () => {
  if (isNative && !(await link.ensureEnabled())) throw new Error('Bluetooth is off.');
  await link.connect();
});

export function explainBleError(err) {
  const msg = err?.message || '';
  if (err?.name === 'SecurityError') return 'Bluetooth is blocked here. Open the app over https or localhost.';
  if (/bluetooth is off|not enabled|disabled/i.test(msg)) return 'Turn on Bluetooth to connect.';
  if (/permission|denied|unauthori/i.test(msg)) return 'Allow "Nearby devices" for WiFried in Android settings, then try again.';
  if (/bond|pair|auth|encrypt/i.test(msg)) return 'Pairing did not finish. Check the PIN on the Flipper and try again.';
  if (err?.name === 'NetworkError' || /timeout|timed out|133|not found|unreachable/i.test(msg)) {
    return 'The Flipper did not answer. Is it close by, with WiFried Bridge open?';
  }
  return msg || 'Bluetooth error.';
}

/* ---------- lab: only networks the user marked as theirs ---------- */

// An SSID is read from scanned radio frames, so treat it as hostile: it ends up
// inside a board command wrapped in double quotes. Reject anything that could
// break out of that quoting or inject a second command: control characters and
// newlines, the double quote that ends our quoting, and the backslash (so no
// escape trickery reaches the board). Nearly all real names pass; the few that
// don't simply can't be used for the twin test.
function labSsid(ssid) {
  if (!ssid || /[\u0000-\u001f\u007f"\\]/.test(ssid)) return null;
  return ssid;
}

// Every lab command targets one network the user marked as theirs. All of these
// run only after consent and only on a BSSID in the lab list (checked here too,
// not just in the UI, since the stored list lives in editable localStorage).
export function labCommands(action, target, opts = {}) {
  if (!P.isMac(target.bssid)) throw new Error('Invalid BSSID.');
  const ch = Number(target.channel);
  if (!Number.isInteger(ch) || ch < 1 || ch > 177) throw new Error('Invalid channel.');
  if (!store.isLab(target.bssid)) throw new Error('Not in your lab list.');
  const BROADCAST = 'ff:ff:ff:ff:ff:ff';
  switch (action) {
    // Passive: listen for the PMKID some routers hand out (offline-crackable).
    case 'pmkid':
      return [`sniffpmkid -c ${ch}`];
    // Active: deauth on the channel to force a 4-way handshake, then capture it.
    case 'handshake':
      return [`sniffpmkid -c ${ch} -d`];
    // Manual deauth (source = the AP, dest = broadcast or one chosen device):
    // no scan/select needed. A unicast dest actually drops that device, where
    // broadcast is ignored by modern phones. Empty clientMac keeps broadcast.
    case 'deauth': {
      const client = (opts.clientMac || '').trim().toLowerCase();
      const err = P.deauthTargetError(client, target.bssid);
      if (err) throw new Error(err);
      const dst = client || BROADCAST;
      return [`channel -s ${ch}`, `attack -t deauth -s ${target.bssid} -d ${dst}`];
    }
    // Stand up a captive-portal rogue AP. A custom page needs an SD card.
    case 'evilportal':
      return [`channel -s ${ch}`, 'evilportal -c start'];
    // Broadcast one beacon named like this network, so a look-alike twin shows
    // up in the Wi-Fi list. clearlist first so only this one name is spammed.
    case 'eviltwin': {
      const ssid = labSsid(target.ssid);
      if (!ssid) throw new Error('This network has no usable name for the twin test.');
      return ['clearlist -s', `ssid -a -n "${ssid}"`, 'attack -t beacon -l'];
    }
    default:
      throw new Error('Unknown action.');
  }
}

// Broadcast tools: not aimed at one network — they transmit to every device in
// range, so they take no BSSID and aren't gated on the lab allowlist (consent is
// still required in the UI). Each stops on its own timer like the lab tests.
export function broadcastCommands(action) {
  switch (action) {
    // Flood the air with random made-up SSIDs (-r), so the Wi-Fi list fills up.
    case 'beaconflood':
      return ['attack -t beacon -r'];
    // Same beacon spam, but the names spell out the song — the harmless joke one.
    case 'rickroll':
      return ['attack -t rickroll'];
    // BLE pairing/notification popups on nearby phones (Apple/Android/Windows).
    case 'blespam':
      return ['blespam -t all'];
    default:
      throw new Error('Unknown broadcast tool.');
  }
}

/* ---------- start ---------- */

setInterval(() => {
  if (state.tab !== 'more') pollGps(); // not under More, where its replies would fill the console
}, 10000);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (awake) keepScreenOn(true);
  if (link.state === 'disconnected' && !leaving && !paused) {
    state.needsTap = ''; // Bluetooth may have been turned on meanwhile
    reconnectSoon(0); // back in the app: try right away
  }
});

// At launch, reconnect to the bridge used last time, without any taps.
const saved = store.device();
if (saved && supported) {
  link.restore(saved.id, saved.name).then((found) => {
    if (found) reconnectSoon(0);
    render();
  }).catch(() => {});
}
