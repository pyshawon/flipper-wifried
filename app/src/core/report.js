// A plain-language read of the Wi-Fi airspace around you, built only from what a
// scan reliably gives us: SSID, BSSID, channel, band, signal, and whether a
// network is open. Pure function, no DOM — see tests/report.test.mjs.
//
// The score is a heuristic, not a measurement: it rewards a clean, mostly-secured
// airspace and marks the things worth a second look. It is deliberately simple so
// the findings, not the number, do the teaching.

// 2.4 GHz channels that don't overlap. Everything else steps on a neighbour.
const CLEAR_24 = [1, 6, 11];

export function airspaceReport(nets) {
  const total = nets.length;
  const open = nets.filter((n) => !n.secured).length;
  const hidden = nets.filter((n) => !n.ssid).length;
  const on24 = nets.filter((n) => n.channel <= 14).length;
  const on5 = total - on24;

  // Networks per 2.4 GHz channel, to spot crowding (the busiest channel wins).
  const per24 = new Map();
  for (const n of nets) if (n.channel <= 14) per24.set(n.channel, (per24.get(n.channel) ?? 0) + 1);
  let busyChannel = 0;
  let busyCount = 0;
  for (const [ch, count] of per24) if (count > busyCount) { busyCount = count; busyChannel = ch; }

  // Same name on two or more different radios within one band. A normal dual-band
  // router broadcasts the same SSID on 2.4 and 5 GHz with two BSSIDs, so grouping
  // by band avoids flagging every ordinary router; what's left (two APs on the
  // same band with one name) is a mesh, an extender, or a look-alike twin.
  const byNameBand = new Map(); // ssid -> (band -> set of bssids)
  for (const n of nets) {
    if (!n.ssid) continue;
    const band = n.channel <= 14 ? '2.4' : '5';
    let bands = byNameBand.get(n.ssid);
    if (!bands) byNameBand.set(n.ssid, (bands = new Map()));
    let set = bands.get(band);
    if (!set) bands.set(band, (set = new Set()));
    set.add(n.bssid);
  }
  const duplicates = [];
  for (const [ssid, bands] of byNameBand) {
    let count = 0;
    for (const set of bands.values()) count = Math.max(count, set.size);
    if (count >= 2) duplicates.push({ ssid, count });
  }

  const findings = [];
  const add = (level, title, detail) => findings.push({ level, title, detail });

  if (open > 0) {
    add('risk', `${open} open network${open === 1 ? '' : 's'} nearby`,
      'Anyone can join these, and traffic on them is often unencrypted. Avoid them for anything private, or use a VPN.');
  }
  for (const d of duplicates) {
    add('warn', `"${d.ssid}" is on ${d.count} access points`,
      'Usually a mesh or range extender. If you only expect one, treat the extra as a possible look-alike (evil twin) and check before joining.');
  }
  if (busyCount >= 4) {
    add('warn', `Channel ${busyChannel} is crowded (${busyCount} networks)`,
      `On 2.4 GHz, stick to channel 1, 6, or 11 to avoid overlap. ${CLEAR_24.includes(busyChannel) ? 'This is a clear channel, but it is busy.' : 'This channel also overlaps its neighbours.'}`);
  }
  if (hidden > 0) {
    add('info', `${hidden} hidden network${hidden === 1 ? '' : 's'}`,
      'Hidden names are not a real security measure; scanners still see the network and its devices leak the name.');
  }

  // Score: start clean, lose points for the share of open networks and for
  // heavy 2.4 GHz crowding. Bounded to 0..100 so the grade stays meaningful.
  let score = 100;
  if (total > 0) score -= Math.round((open / total) * 55);
  if (busyCount >= 6) score -= 15;
  else if (busyCount >= 4) score -= 7;
  score = Math.max(0, Math.min(100, score));
  const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F';

  return { total, open, secured: total - open, hidden, on24, on5, busyChannel, busyCount, duplicates, score, grade, findings };
}
