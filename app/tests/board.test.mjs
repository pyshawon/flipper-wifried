// Board protocol tests with a fake link that replays real Marauder output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../src/core/board.js';

class FakeLink extends EventTarget {
  sent = [];
  replies = {}; // command -> array of chunks to send back
  async write(text) {
    this.sent.push(text);
    const chunks = this.replies[text.trim()] ?? [];
    for (const c of chunks) queueMicrotask(() => this.push(c));
  }
  push(text) {
    this.dispatchEvent(new CustomEvent('data', { detail: text }));
  }
}

test('collects lines between the echo and the prompt', async () => {
  const link = new FakeLink();
  link.replies.info = ['#info\r\nFirmware: Marauder\r\n', 'Version: v1.18.0\r\n> '];
  const board = new Board(link);
  assert.deepEqual(await board.run('info'), ['Firmware: Marauder', 'Version: v1.18.0']);
});

test('ignores leftover output from before the command', async () => {
  const link = new FakeLink();
  link.replies['gps -g fix'] = ['old line\r\n#gps -g fix\r\nFix: No\r\n> '];
  const board = new Board(link);
  assert.deepEqual(await board.run('gps -g fix'), ['Fix: No']);
});

test('streaming command resolves at its prompt and keeps emitting lines', async () => {
  const link = new FakeLink();
  link.replies.scanall = [
    '#scanall\r\nScanning for APs and Stations. Stop with stopscan\r\n/ap_sta_1.pcap\r\n> -61 Ch: 2 ',
    'aa:bb:cc:00:11:22 ESSID: Home 11 14 \r\n',
  ];
  const board = new Board(link);
  const seen = [];
  board.addEventListener('line', (e) => seen.push(e.detail));
  const lines = await board.run('scanall');
  assert.deepEqual(lines, ['Scanning for APs and Stations. Stop with stopscan', '/ap_sta_1.pcap']);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(seen.includes('-61 Ch: 2 aa:bb:cc:00:11:22 ESSID: Home 11 14 '));
});

test('commands run one at a time', async () => {
  const link = new FakeLink();
  link.replies['gps -g sat'] = ['#gps -g sat\r\nSats: 5\r\n> '];
  link.replies['gps -g fix'] = ['#gps -g fix\r\nFix: Yes\r\n> '];
  const board = new Board(link);
  const [a, b] = await Promise.all([board.run('gps -g sat'), board.run('gps -g fix')]);
  assert.deepEqual(a, ['Sats: 5']);
  assert.deepEqual(b, ['Fix: Yes']);
});

test('times out with whatever arrived', async () => {
  const link = new FakeLink();
  link.replies.ls = ['#ls /\r\nSCRIPTS\t0\r\n'];
  const board = new Board(link);
  assert.deepEqual([...await board.run('ls', { timeout: 20 })], []);
  // The echo was "#ls /", not "#ls", so nothing counted; a later command still works.
  link.replies.info = ['#info\r\nVersion: v1\r\n> '];
  assert.deepEqual(await board.run('info'), ['Version: v1']);
});

test('a failed write rejects without blocking the queue', async () => {
  const link = new FakeLink();
  const board = new Board(link);
  link.write = async () => { throw new Error('Not connected.'); };
  await assert.rejects(board.run('info'), /Not connected/);
  link.write = FakeLink.prototype.write;
  link.replies.info = ['#info\r\nVersion: v1\r\n> '];
  assert.deepEqual(await board.run('info'), ['Version: v1']);
});

test('a dropped link ends the pending command', async () => {
  const link = new FakeLink();
  const board = new Board(link);
  const p = board.run('info', { timeout: 10000 });
  await new Promise((r) => setTimeout(r, 0));
  link.dispatchEvent(new CustomEvent('state', { detail: 'disconnected' }));
  assert.deepEqual([...await p], []);
});

test('a reply cut short by the timeout is marked timedOut', async () => {
  const link = new FakeLink();
  link.replies.scanall = ['#scanall\r\n']; // echo, then nothing: no prompt
  const board = new Board(link);
  const lines = await board.run('scanall', { timeout: 20 });
  assert.equal(lines.timedOut, true);
});

test('a silent start (echo then prompt) is not marked timedOut', async () => {
  const link = new FakeLink();
  link.replies.scanall = ['#scanall\r\n> '];
  const board = new Board(link);
  const lines = await board.run('scanall');
  assert.deepEqual(lines, []);
  assert.equal(lines.timedOut, undefined);
});

