// Run with: npm test (from app/)
// Samples are real Marauder v1.18 output with names and MACs replaced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseScanLine, parseApList, parseWardriveLine, parseGps, parseKeyValues,
  parseBtStream, parseLs, parseSettings, signalLevel, isMac, deauthTargetError,
} from '../src/core/parsers.js';

test('scanall line with a name', () => {
  assert.deepEqual(parseScanLine('-61 Ch: 2 AA:BB:CC:00:11:22 ESSID: Home Lab 11 14 '), {
    bssid: 'aa:bb:cc:00:11:22', ssid: 'Home Lab', rssi: -61, channel: 2,
    band: '2.4 GHz', secured: true,
  });
});

test('scanall hidden network prints its BSSID as the name', () => {
  const n = parseScanLine('-72 Ch: 36 aa:bb:cc:00:11:23 ESSID:  aa:bb:cc:00:11:23 01 0C ');
  assert.equal(n.ssid, '');
  assert.equal(n.band, '5 GHz');
  assert.equal(n.secured, false);
});

test('scanall ignores other lines', () => {
  assert.equal(parseScanLine('Scanning for APs and Stations. Stop with stopscan'), null);
  assert.equal(parseScanLine('/ap_sta_1.pcap'), null);
});

test('list -a', () => {
  const lines = ['#list -a', '[0][CH:3] Cafe Guest -59', '[1][CH:2] aa:bb:cc:00:11:22 -70', '0 selected'];
  assert.deepEqual(parseApList(lines), [
    { index: 0, channel: 3, name: 'Cafe Guest', rssi: -59 },
    { index: 1, channel: 2, name: 'aa:bb:cc:00:11:22', rssi: -70 },
  ]);
});

test('wardrive Wi-Fi row', () => {
  const r = parseWardriveLine('0 | aa:bb:cc:00:11:22,Home,[WPA2_PSK],2026-12-08 17:11:10,153,-47,23.7409058,90.3734436,-51.80,15.25,WIFI');
  assert.equal(r.mac, 'aa:bb:cc:00:11:22');
  assert.equal(r.ssid, 'Home');
  assert.equal(r.auth, 'WPA2_PSK');
  assert.equal(r.channel, 153);
  assert.equal(r.rssi, -47);
  assert.equal(r.lat, 23.7409058);
  assert.equal(r.type, 'WIFI');
});

test('wardrive SSID containing commas', () => {
  const r = parseWardriveLine('7 | aa:bb:cc:00:11:22,a,b,,c,[WPA2_PSK],2026-12-08 17:11:10,6,-60,1,2,3,4,WIFI');
  assert.equal(r.ssid, 'a,b,,c');
  assert.equal(r.channel, 6);
});

test('wardrive BLE row has no index prefix', () => {
  const r = parseWardriveLine('aa:bb:cc:00:11:22,,[BLE],2026-12-08 17:11:10,0,-37,23.74,90.37,-51.80,15.25,BLE');
  assert.equal(r.type, 'BLE');
  assert.equal(r.ssid, '');
});

test('wardrive rejects junk', () => {
  assert.equal(parseWardriveLine('StartingWardrive. Stop with stopscan'), null);
  assert.equal(parseWardriveLine('/wardrive_0.log'), null);
});

test('gpsdata block', () => {
  const g = parseGps(['==== GPS Data ====', '  Fix: Yes', '      Text: 02 ANTSTATUS=OPEN', ' Sats: 5',
    '  Acc: 15.25', '  Lat: 23.7408657', '  Lon: 90.3733826', '  Alt: -51.80', '  D/T: 2026-12-08 17:11:01']);
  assert.deepEqual(g, { fix: true, sats: 5, lat: 23.7408657, lon: 90.3733826, alt: -51.8, accuracy: 15.25 });
});

test('gps -g single answers', () => {
  const g = parseGps(['Fix: No', 'Sats: 0', 'Accuracy: 15.50']);
  assert.equal(g.fix, false);
  assert.equal(g.sats, 0);
  assert.equal(g.accuracy, 15.5);
  assert.equal(g.lat, null);
});

test('info key values', () => {
  const kv = parseKeyValues(['Firmware: Marauder', 'Version: v1.18.0', 'SD Card Size: 15200MB']);
  assert.equal(kv.Version, 'v1.18.0');
  assert.equal(kv['SD Card Size'], '15200MB');
});

test('sniffbt stream without newlines, split across chunks', () => {
  let r = parseBtStream('> -37 Device: aa:bb:cc:00:11:22-49 Device: HOCO  ANC-9');
  assert.deepEqual(r.devices, [
    { rssi: -37, name: 'aa:bb:cc:00:11:22' },
  ]);
  // "HOCO  ANC" becomes complete once the next device's marker arrives.
  r = parseBtStream(r.rest + '2 Device: Band 6');
  assert.deepEqual(r.devices, [{ rssi: -49, name: 'HOCO  ANC' }]);
  assert.equal(r.rest, '-92 Device: Band 6');
  r = parseBtStream('-49 Device: HOCO  ANC-92 Device: Band 6-5C8-96 Device: x');
  assert.deepEqual(r.devices, [
    { rssi: -49, name: 'HOCO  ANC' },
    { rssi: -92, name: 'Band 6-5C8' },
  ]);
});

test('ls', () => {
  assert.deepEqual(parseLs(['#ls /', 'SCRIPTS\t0', 'wardrive_0.log\t2138']), [
    { name: 'SCRIPTS', size: 0 }, { name: 'wardrive_0.log', size: 2138 },
  ]);
});

test('settings', () => {
  const s = parseSettings(['Settings', '----', 'Name: ChanHop', 'Type: bool', 'Value: true', '',
    'Name: WardriveSplitKB', 'Type: uint32', 'Value: 1024']);
  assert.deepEqual(s, [
    { name: 'ChanHop', type: 'bool', value: 'true' },
    { name: 'WardriveSplitKB', type: 'uint32', value: '1024' },
  ]);
});

test('signal level is clamped', () => {
  assert.equal(signalLevel(-200), 0);
  assert.equal(signalLevel(-20), 1);
  assert.equal(signalLevel(-65), 0.5);
  assert.equal(signalLevel(NaN), 0);
});

test('isMac', () => {
  assert.ok(isMac('aa:bb:cc:00:11:22'));
  assert.ok(!isMac('Home'));
});


test('deauthTargetError accepts a client, rejects junk/AP/broadcast/empty-addr', () => {
  const ap = '02:00:00:aa:bb:01'
  assert.equal(deauthTargetError('', ap), null)                       // blank = broadcast, ok
  assert.equal(deauthTargetError('  ', ap), null)                     // whitespace = blank
  assert.equal(deauthTargetError('86:12:34:56:78:9a', ap), null)      // a randomized-style phone MAC
  assert.equal(deauthTargetError('02:11:22:33:44:55', ap), null)      // locally-administered unicast ok
  assert.match(deauthTargetError('nope', ap), /MAC address/)          // not a MAC
  assert.match(deauthTargetError('12:34:56', ap), /MAC address/)      // partial
  assert.match(deauthTargetError(ap.toUpperCase(), ap), /router itself/) // the AP (case-insensitive)
  assert.match(deauthTargetError('ff:ff:ff:ff:ff:ff', ap), /broadcast or group/) // broadcast
  assert.match(deauthTargetError('01:00:5e:00:00:01', ap), /broadcast or group/) // multicast (odd first octet)
  assert.match(deauthTargetError('00:00:00:00:00:00', ap), /empty address/)      // null address
})
