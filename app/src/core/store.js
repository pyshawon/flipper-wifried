// Things that survive a reload, kept in this browser only (localStorage).
// Nothing here is ever sent anywhere.

const KEY = 'wifried.v1';
const MAX_LOG = 200;

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      lab: data.lab && typeof data.lab === 'object' ? data.lab : {},
      log: Array.isArray(data.log) ? data.log.slice(-MAX_LOG) : [],
      consentAt: typeof data.consentAt === 'number' ? data.consentAt : 0,
      device: data.device && typeof data.device.id === 'string' ? data.device : null,
    };
  } catch {
    return { lab: {}, log: [], consentAt: 0, device: null };
  }
}

const saved = load();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage full or blocked (private mode): keep working in memory.
  }
}

export const store = {
  // "My lab": networks the user said they own or may test. Keyed by BSSID.
  labNetworks() {
    return Object.values(saved.lab);
  },
  isLab(bssid) {
    return Object.hasOwn(saved.lab, bssid);
  },
  addLab({ bssid, ssid, channel }) {
    saved.lab[bssid] = { bssid, ssid, channel, addedAt: Date.now() };
    persist();
  },
  // The scan's channel can be a channel or two off (see LabCard), so the user can correct it.
  setLabChannel(bssid, channel) {
    if (!Object.hasOwn(saved.lab, bssid) || !Number.isInteger(channel) || channel < 1 || channel > 177) return;
    saved.lab[bssid].channel = channel;
    persist();
  },
  removeLab(bssid) {
    delete saved.lab[bssid];
    persist();
  },

  consented() {
    return saved.consentAt > 0;
  },
  giveConsent() {
    saved.consentAt = Date.now();
    persist();
  },

  // The bridge last connected to, so the app can reconnect on its own at launch.
  device() {
    return saved.device;
  },
  rememberDevice(id, name) {
    saved.device = { id, name: name || '' };
    persist();
  },
  forgetDevice() {
    saved.device = null;
    persist();
  },

  runLog() {
    return saved.log;
  },
  logRun(entry) {
    saved.log.push({ at: Date.now(), ...entry });
    if (saved.log.length > MAX_LOG) saved.log.splice(0, saved.log.length - MAX_LOG);
    persist();
  },
  clearLog() {
    saved.log = [];
    persist();
  },
};
