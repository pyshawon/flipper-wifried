import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airspaceReport } from '../src/core/report.js';

// Minimal network builder; only the fields the report reads matter here.
let seq = 0;
const net = (over = {}) => ({
  bssid: over.bssid ?? `aa:bb:cc:00:00:${(seq++).toString(16).padStart(2, '0')}`,
  ssid: 'Net', rssi: -50, channel: 6, band: '2.4 GHz', secured: true, seen: Date.now(), history: [],
  ...over,
});

test('empty airspace is a clean A with no findings', () => {
  const r = airspaceReport([]);
  assert.equal(r.total, 0);
  assert.equal(r.score, 100);
  assert.equal(r.grade, 'A');
  assert.deepEqual(r.findings, []);
});

test('all secured, uncrowded: full marks', () => {
  const r = airspaceReport([net({ ssid: 'A', channel: 1 }), net({ ssid: 'B', channel: 6 }), net({ ssid: 'C', channel: 11 })]);
  assert.equal(r.open, 0);
  assert.equal(r.secured, 3);
  assert.equal(r.score, 100);
  assert.equal(r.findings.length, 0);
});

test('open networks are counted and flagged as a risk', () => {
  const r = airspaceReport([net({ secured: false, channel: 1 }), net({ secured: true, channel: 6 })]);
  assert.equal(r.open, 1);
  const risk = r.findings.find((f) => f.level === 'risk');
  assert.ok(risk, 'expected a risk finding for open networks');
  assert.ok(r.score < 100);
});

test('a repeated SSID on different BSSIDs is a warning', () => {
  const r = airspaceReport([
    net({ ssid: 'Twin', bssid: 'aa:aa:aa:aa:aa:01', channel: 1 }),
    net({ ssid: 'Twin', bssid: 'aa:aa:aa:aa:aa:02', channel: 6 }),
  ]);
  assert.equal(r.duplicates.length, 1);
  assert.equal(r.duplicates[0].ssid, 'Twin');
  assert.equal(r.duplicates[0].count, 2);
  assert.ok(r.findings.some((f) => f.level === 'warn' && f.title.includes('Twin')));
});

test('the same SSID on 2.4 and 5 GHz (one dual-band router) is not flagged', () => {
  const r = airspaceReport([
    net({ ssid: 'Home', bssid: 'aa:aa:aa:aa:aa:20', channel: 6 }),
    net({ ssid: 'Home', bssid: 'aa:aa:aa:aa:aa:21', channel: 36 }),
  ]);
  assert.equal(r.duplicates.length, 0);
  assert.ok(!r.findings.some((f) => f.title.includes('Home')));
});

test('same SSID on the same BSSID is not a duplicate', () => {
  const b = 'aa:aa:aa:aa:aa:09';
  const r = airspaceReport([net({ ssid: 'Solo', bssid: b }), net({ ssid: 'Solo', bssid: b })]);
  assert.equal(r.duplicates.length, 0);
});

test('a crowded 2.4 GHz channel is flagged', () => {
  const nets = Array.from({ length: 4 }, () => net({ channel: 6 }));
  const r = airspaceReport(nets);
  assert.equal(r.busyChannel, 6);
  assert.equal(r.busyCount, 4);
  assert.ok(r.findings.some((f) => f.title.includes('crowded')));
  assert.ok(r.score < 100);
});

test('hidden networks produce an info finding and are counted', () => {
  const r = airspaceReport([net({ ssid: '', channel: 1 }), net({ ssid: 'Named', channel: 6 })]);
  assert.equal(r.hidden, 1);
  assert.ok(r.findings.some((f) => f.level === 'info' && f.title.includes('hidden')));
});

test('band split counts 2.4 vs 5 GHz by channel number', () => {
  const r = airspaceReport([net({ channel: 6 }), net({ channel: 36 }), net({ channel: 149 })]);
  assert.equal(r.on24, 1);
  assert.equal(r.on5, 2);
});

test('score stays within 0..100 even for an all-open crowded airspace', () => {
  const nets = Array.from({ length: 8 }, () => net({ secured: false, channel: 6 }));
  const r = airspaceReport(nets);
  assert.ok(r.score >= 0 && r.score <= 100);
  assert.equal(r.grade, 'F');
});
