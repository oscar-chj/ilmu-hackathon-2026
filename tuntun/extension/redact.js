// Redaction of personal data before any page text leaves the page (BRIEF.md hard rule).
// Classic script, not a module: the content script loads it from the manifest, modules load it with
// `import './redact.js'`, and tests import it in Node. It sets globalThis.TT_REDACT.
(() => {
  // What a removed value leaves behind: nothing. The field name stays in the text, so the model can say "your MyKad number".
  const MARK = '';
  // Phone numbers are not removed: official pages publish them. Only the digit-run rule can catch one, and PHONE_RUN skips it.
  // Order matters only for readability: spans are merged, so overlaps are fine.
  const PATTERNS = [
    /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, // email
    /(?<!\d)\d{6}[- ]?\d{2}[- ]?\d{4}(?!\d)/g, // MyKad 6-2-4, with or without dashes
    /\d{8,}/g, // any digit run of 8 or more (accounts, cards, tax numbers)
  ];
  // A run of digits that is a phone number: 0 or 60 then 9 digits (mobile, landline), or a 1-800 / 1-300 toll number.
  // Accepted gap: a bank account of 9 to 11 digits that starts with 0 or 60 is let through the same way.
  const PHONE_RUN = /^(?:60|0)[1-9]\d{7,9}$|^1[38]00\d{6}$/;

  // [start, end) spans of personal data in s, merged and sorted.
  function spans(s) {
    const found = [];
    for (const re of PATTERNS) {
      for (const m of s.matchAll(re)) {
        if (/^\d+$/.test(m[0]) && PHONE_RUN.test(m[0])) continue;
        found.push([m.index, m.index + m[0].length]);
      }
    }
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
