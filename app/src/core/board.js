// Talks to Marauder over a byte link: turns output into lines and runs
// one command at a time, collecting its reply up to the next "> " prompt.

const PROMPT = '> ';
const MAX_LINE = 2048; // sniffbt prints without newlines; don't let the buffer grow forever

export class Board extends EventTarget {
  #link;
  #buf = '';
  #queue = Promise.resolve();
  #pending = null; // { echo, lines, seenEcho, resolve, timer }

  constructor(link) {
    super();
    this.#link = link;
    link.addEventListener('data', (e) => this.#feed(e.detail));
    link.addEventListener('state', () => {
      this.#buf = '';
      this.#finish(); // a dropped link ends whatever was waiting
    });
  }

  // Sends a command and resolves with the lines it printed before the prompt.
  // Streaming commands (scanall, wardrive, sniff*) return right after starting;
  // their output keeps arriving as 'line'/'raw' events until `stopscan`.
  run(cmd, { timeout = 4000 } = {}) {
    const job = this.#queue.then(() => new Promise((resolve, reject) => {
      const pending = {
        echo: `#${cmd}`, lines: [], seenEcho: false, resolve,
        timer: setTimeout(() => this.#finish(true), timeout),
      };
      this.#pending = pending;
      this.#link.write(`${cmd}\n`).catch((err) => {
        // Only clean up our own command: a later one may be pending by now.
        if (this.#pending === pending) {
          clearTimeout(pending.timer);
          this.#pending = null;
        }
        reject(err);
      });
    }));
    this.#queue = job.catch(() => {});
    return job;
  }

  #feed(text) {
    this.dispatchEvent(new CustomEvent('raw', { detail: text }));
    this.#buf += text;
    let nl;
    while ((nl = this.#buf.indexOf('\n')) >= 0) {
      this.#line(this.#buf.slice(0, nl));
      this.#buf = this.#buf.slice(nl + 1);
    }
    // A bare prompt with no newline after it: the last command finished.
    if (this.#buf === PROMPT || this.#buf.endsWith(`\n${PROMPT}`)) {
      this.#buf = '';
      this.#prompt();
    } else if (this.#buf.startsWith(PROMPT) && this.#buf.length > PROMPT.length) {
      // Prompt printed, then streaming output continued on the same line.
      this.#buf = this.#buf.slice(PROMPT.length);
      this.#prompt();
    } else if (this.#buf.length > MAX_LINE) {
      this.#line(this.#buf);
      this.#buf = '';
    }
  }

  #line(raw) {
    let line = raw.replace(/\r$/, '');
    while (line.startsWith(PROMPT)) {
      line = line.slice(PROMPT.length);
      this.#prompt();
    }
    const p = this.#pending;
    if (p && !p.seenEcho) {
      if (line.endsWith(p.echo)) p.seenEcho = true; // everything before the echo is old output
    } else if (p) {
      p.lines.push(line);
    }
    this.dispatchEvent(new CustomEvent('line', { detail: line }));
  }

  #prompt() {
    if (this.#pending?.seenEcho) this.#finish();
  }

  // `timedOut` marks a reply cut short by the timeout, so callers can tell
  // "no answer yet" from "answered without the expected text".
  #finish(timedOut = false) {
    const p = this.#pending;
    if (!p) return;
    clearTimeout(p.timer);
    this.#pending = null;
    if (timedOut) p.lines.timedOut = true;
    p.resolve(p.lines);
  }
}
