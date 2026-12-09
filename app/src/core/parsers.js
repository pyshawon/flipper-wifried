// Parsers for Marauder (v1.18) text output. Pure functions: no DOM, no BLE.
// Every format here was captured from a real board; see tests/parsers.test.mjs.

const MAC = '[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}';

// `scanall` live line:  -61 Ch: 2 aa:bb:cc:dd:ee:ff ESSID: Home 11 14
// Hidden networks print their BSSID in place of the name.
const SCANALL_RE = new RegExp(
  `^(-?\\d+)\\s+Ch:\\s*(\\d+)\\s+(${MAC})\\s+ESSID:\\s?(.*?)\\s+([0-9A-Fa-f]{2})\\s+([0-9A-Fa-f]{2})\\s*$`,
);

export function parseScanLine(line) {
  const m = SCANALL_RE.exec(line);
  if (!m) return null;
  const bssid = m[3].toLowerCase();
  const name = m[4].trim();
  const channel = Number(m[2]);
  // First capability byte, bit 4 = "privacy": the network needs a password.
  const capLow = parseInt(m[5], 16);
  return {
    bssid,
    ssid: name.toLowerCase() === bssid ? '' : name,
    rssi: Number(m[1]),
    channel,
    band: channel > 14 ? '5 GHz' : '2.4 GHz',
    secured: (capLow & 0x10) !== 0,
  };
}

// `list -a` line:  [3][CH:2] TP-Link_6868 -81
const LIST_RE = /^\[(\d+)\]\[CH:(\d+)\]\s(.*)\s(-?\d+)$/;

export function parseApList(lines) {
  const out = [];
  for (const line of lines) {
    const m = LIST_RE.exec(line);
    if (m) out.push({ index: Number(m[1]), channel: Number(m[2]), name: m[3], rssi: Number(m[4]) });
  }
  return out;
}

// Wardrive line, WiGLE-like CSV. Wi-Fi rows start with "N | ", BLE rows don't:
//   0 | aa:bb:..,Home,[WPA2_PSK],2026-12-08 17:11:10,153,-47,23.74,90.37,-51.80,15.25,WIFI
// The SSID may itself contain commas, so the fixed fields are read from the end.
const WARDRIVE_TAIL = 9; // auth, time, channel, rssi, lat, lon, alt, accuracy, type

export function parseWardriveLine(line) {
  const body = line.replace(/^\d+\s\|\s/, '');
  const parts = body.split(',');
  if (parts.length < 1 + WARDRIVE_TAIL) return null;
  const tail = parts.slice(-WARDRIVE_TAIL);
  const [auth, time, channel, rssi, lat, lon, alt, accuracy, type] = tail;
  if (type !== 'WIFI' && type !== 'BLE') return null;
  const num = (s) => (s === '' ? NaN : Number(s));
  const row = {
    mac: parts[0].toLowerCase(),
    ssid: parts.slice(1, parts.length - WARDRIVE_TAIL).join(','),
    auth: auth.replace(/^\[|\]$/g, ''),
    time,
    channel: num(channel),
    rssi: num(rssi),
    lat: num(lat),
    lon: num(lon),
    alt: num(alt),
    accuracy: num(accuracy),
    type,
  };
  return Number.isFinite(row.rssi) ? row : null;
}

// "Key: value" lines, used by `info`, `gps -g …` and the `gpsdata` block.
export function parseKeyValues(lines) {
  const out = {};
  for (const line of lines) {
    const m = /^\s*([A-Za-z/ ]+?):\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1].trim()] = m[2];
  }
  return out;
}

export function parseGps(lines) {
  const kv = parseKeyValues(lines);
  const num = (k) => (kv[k] === undefined || kv[k] === '' ? null : Number(kv[k]));
  return {
    fix: kv.Fix === undefined ? null : kv.Fix === 'Yes',
    sats: num('Sats'),
    lat: num('Lat'),
    lon: num('Lon'),
    alt: num('Alt'),
    accuracy: num('Accuracy') ?? num('Acc'),
  };
}

// `sniffbt` output has no line breaks:  -37 Device: aa:..-49 Device: HOCO  ANC-92 Device: ...
// Returns complete devices and the unfinished remainder to prepend to the next chunk.
const BT_SPLIT = /(?=-\d{1,3} Device: )/;

export function parseBtStream(buffer) {
  const pieces = buffer.split(BT_SPLIT);
  const rest = pieces.pop() ?? '';
  const devices = [];
  for (const piece of pieces) {
    const m = /^(-\d{1,3}) Device: (.*)$/s.exec(piece);
    if (!m) continue;
    const name = m[2].replace(/[\r\n>]+/g, ' ').trim();
    if (name) devices.push({ rssi: Number(m[1]), name });
  }
  return { devices, rest };
}

// `ls <dir>` lines:  wardrive_0.log<TAB>2138   (size 0 = folder)
export function parseLs(lines) {
  const out = [];
  for (const line of lines) {
    const m = /^(.+)\t(\d+)$/.exec(line);
    if (m) out.push({ name: m[1], size: Number(m[2]) });
  }
  return out;
}

// `settings` blocks of Name / Type / Value lines.
export function parseSettings(lines) {
  const out = [];
  let cur = null;
  for (const line of lines) {
    const m = /^(Name|Type|Value):\s?(.*)$/.exec(line.trim());
    if (!m) continue;
    if (m[1] === 'Name') {
      cur = { name: m[2], type: '', value: '' };
      out.push(cur);
    } else if (cur) {
      cur[m[1].toLowerCase()] = m[2];
    }
  }
  return out;
}

// 0 (weak) .. 1 (strong) for the heat scale. -95 dBm is the floor, -35 the ceiling.
export function signalLevel(rssi) {
  if (!Number.isFinite(rssi)) return 0;
  return Math.min(1, Math.max(0, (rssi + 95) / 60));
}

export function isMac(text) {
  return new RegExp(`^${MAC}$`).test(text);
}

// Validate an optional targeted-deauth destination, shared by the lab command
// builder and the UI so they can't drift. Returns an error string to show, or
// null when the value is fine. Empty is fine and means broadcast.
export function deauthTargetError(clientMac, bssid) {
  const client = (clientMac || '').trim().toLowerCase();
  if (!client) return null; // broadcast: the old default
  if (!isMac(client)) return 'Target device must be a MAC address like 12:34:56:78:9a:bc.';
  if (client === (bssid || '').trim().toLowerCase()) return 'Target device must be a client, not the router itself.';
  if ((parseInt(client.slice(0, 2), 16) & 1) === 1) return 'That looks like a broadcast or group address, not one device.';
  if (/^(?:00:){5}00$/.test(client)) return 'That is the empty address, not a real device.';
  return null;
}
