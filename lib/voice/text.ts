/** Make text speakable: drop markdown, demo tags, URLs and emoji clutter. */
export function speakable(t: string) {
  return t
    .replace(/\(Demo data\)/gi, "")
    .replace(/https?:\/\/\S+/g, "link")
    .replace(/[*_`#>|~]+/g, "")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Incremental sentence chunker for streaming TTS. The first sentence is
 * released immediately (low latency); later text is grouped into ~160+ char
 * chunks so a reply costs only a few TTS requests.
 */
export class SentenceChunker {
  private buf = "";
  private first = true;
  constructor(private emit: (chunk: string) => void, private minLen = 160) {}

  push(delta: string) {
    this.buf += delta;
    for (;;) {
      const re = /[.!?।]+["')\]]?(\s+|$)|\n+/g;
      let cut = -1;
      let m: RegExpExecArray | null;
      while ((m = re.exec(this.buf))) {
        if (m.index + m[0].length >= this.buf.length && !/\s$/.test(m[0])) break; // boundary not confirmed yet
        const end = m.index + m[0].length;
        if (this.first || end >= this.minLen) {
          cut = end;
          break;
        }
      }
      if (cut < 0) return;
      this.out(this.buf.slice(0, cut));
      this.buf = this.buf.slice(cut);
      this.first = false;
    }
  }

  flush() {
    this.out(this.buf);
    this.buf = "";
    this.first = true;
  }

  private out(s: string) {
    const t = speakable(s);
    if (t.length > 1) this.emit(t);
  }
}
