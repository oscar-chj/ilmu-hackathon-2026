// Redaction of personal data before any page text leaves the page (BRIEF.md hard rule).
// Classic script, not a module: the content script loads it from the manifest, modules load it with
// `import './redact.js'`, and tests import it in Node. It sets globalThis.TT_REDACT.
(() => {
  const MARK = '[redacted]';
  // Order matters only for readability: spans are merged, so overlaps are fine.
  const PATTERNS = [
    /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, // email
    /(?<!\d)\d{6}[- ]?\d{2}[- ]?\d{4}(?!\d)/g, // MyKad 6-2-4, with or without dashes
    /(?<![\w+])(?:\+?60[- ]?|0)1\d[- ]?\d{3,4}[- ]?\d{4}(?!\d)/g, // mobile: 012-345 6789, +6012-3456789
    /(?<![\w+])(?:\+?60[- ]?|0)[3-9][- ]?\d{3,4}[- ]?\d{4}(?!\d)/g, // landline: 03-8888 1234
    /(?<![\w+])1[- ]?[38]00[- ]?\d{2}[- ]?\d{4}(?!\d)/g, // toll free: 1-800-88-1234
    /\d{8,}/g, // any digit run of 8 or more (accounts, cards, tax numbers)
  ];

  // [start, end) spans of personal data in s, merged and sorted.
  function spans(s) {
    const found = [];
    for (const re of PATTERNS) for (const m of s.matchAll(re)) found.push([m.index, m.index + m[0].length]);
    found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [];
    for (const f of found) {
      const last = out[out.length - 1];
      if (last && f[0] <= last[1]) last[1] = Math.max(last[1], f[1]);
      else out.push([...f]);
    }
    return out;
  }

  function redact(s) {
    s = String(s ?? '');
    let out = '', at = 0;
    for (const [a, b] of spans(s)) { out += s.slice(at, a) + MARK; at = b; }
    return out + s.slice(at);
  }

  globalThis.TT_REDACT = { redact, spans, MARK };
})();
