// Makes the single-file build safe for text-based artifact publishing, which cuts the HTML at the
// first `<body>` / `</head>` it finds. Tag-like text inside inline JavaScript (e.g. an iframe
// srcdoc in the screenshot library) would be mistaken for document structure.
// Rewrites `<body`, `</head`, `<!DOCTYPE` ... to `\x3cbody` ... inside string and template
// literals, and throws if such text sits anywhere `\x3c` is not equivalent (regex, String.raw).
const TAGLIKE_SRC = '<(?=\\/?(?:body|head|html)\\b|!doctype)';
const REGEX_PRECEDERS = '(,=:[!&|?{};+-*%<>~^';
const REGEX_KEYWORDS = /(?:return|typeof|case|in|of|void|delete|throw|new)$/;

class Scanner {
  out = '';
  private i = 0;
  private lastSig = '';
  // One entry per open `${`: true = template interpolation, false = plain block.
  private readonly braces: boolean[] = [];

  private readonly js: string;

  constructor(js: string) {
    this.js = js;
  }

  run(): string {
    while (this.i < this.js.length) this.step();
    return this.out;
  }

  private fail(at: number, why: string): never {
    const near = this.js.slice(Math.max(0, at - 30), at + 30);
    throw new Error(
      `single-file build: tag-like text in inline JS (${why}) near "${near}". ` +
        'Artifact publishing splices on <body>/<head>; avoid it in regex literals and String.raw.',
    );
  }

  private emit(from: number, to: number, rewrite: boolean, why: string): void {
    const text = this.js.slice(from, to);
    if (rewrite) this.out += text.replace(new RegExp(TAGLIKE_SRC, 'gi'), '\\x3c');
    else {
      if (new RegExp(TAGLIKE_SRC, 'i').test(text)) this.fail(from, why);
      this.out += text;
    }
    this.i = to;
  }

  private step(): void {
    const c = this.js.charAt(this.i);
    const n = this.js[this.i + 1];
    if (c === '/' && n === '/') this.comment(this.js.indexOf('\n', this.i), 1);
    else if (c === '/' && n === '*') this.comment(this.js.indexOf('*/', this.i + 2), 2);
    else if (c === '"' || c === "'") this.string(c);
    else if (c === '`') this.template(this.i + 1, /String\.raw\s*$/.test(this.out));
    else if (c === '{' || c === '}') this.brace(c);
    else if (c === '/' && this.regexAllowed()) this.regex();
    else this.plain(c);
  }

  private plain(c: string): void {
    this.out += c;
    this.i++;
    if (!/\s/.test(c)) this.lastSig = c;
  }

  private comment(close: number, closeLen: number): void {
    // `//` runs to the newline (no terminator length); `/*` includes the closer.
    const end = close < 0 ? this.js.length : close + (closeLen === 2 ? 2 : 0);
    this.emit(this.i, end, false, 'comment');
  }

  private string(q: string): void {
    let j = this.i + 1;
    while (j < this.js.length && this.js[j] !== q) j += this.js[j] === '\\' ? 2 : 1;
    this.emit(this.i, j + 1, true, 'string');
    this.lastSig = q;
  }

  // Emit template text starting at `from` (just after a backtick or a closing `}`) up to the
  // closing backtick or the next `${`. The opening backtick/brace is output by the caller path.
  private template(from: number, raw: boolean): void {
    let j = from;
    let interp = false;
    while (j < this.js.length) {
      if (this.js[j] === '\\') j += 2;
      else if (this.js[j] === '`') break;
      else if (this.js[j] === '$' && this.js[j + 1] === '{') {
        interp = true;
        break;
      } else j++;
    }
    const end = Math.min(j + (interp ? 2 : 1), this.js.length);
    this.emit(this.i, end, !raw, 'String.raw template');
    if (interp) this.braces.push(true);
    else this.lastSig = '`';
  }

  private brace(c: string): void {
    if (c === '{') {
      this.braces.push(false);
      this.plain(c);
    } else if (this.braces.pop() === true) this.template(this.i, false);
    else this.plain(c);
  }

  private regexAllowed(): boolean {
    return (
      this.lastSig === '' ||
      REGEX_PRECEDERS.includes(this.lastSig) ||
      REGEX_KEYWORDS.test(this.out.slice(-8))
    );
  }

  private regex(): void {
    let j = this.i + 1;
    let inClass = false;
    while (j < this.js.length && (this.js[j] !== '/' || inClass)) {
      if (this.js[j] === '\\') j++;
      else if (this.js[j] === '[') inClass = true;
      else if (this.js[j] === ']') inClass = false;
      j++;
    }
    this.emit(this.i, j + 1, false, 'regex literal');
    this.lastSig = ')';
  }
}

export function escapeTagLikeInScript(js: string): string {
  return new Scanner(js).run();
}

// Applies escapeTagLikeInScript to every inline <script> body in a built index.html.
export function escapeTagLikeInHtml(html: string): string {
  return html.replace(
    /(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi,
    (_m, open: string, body: string, close: string) => open + escapeTagLikeInScript(body) + close,
  );
}
