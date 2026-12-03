// Fetches public official pages (no login) with node:https. Global fetch() has a 10 s connect timeout,
// and hasil.gov.my / imi.gov.my take about 20 s to answer, so fetch() fails there (UND_ERR_CONNECT_TIMEOUT).
// Usage: node fetch.mjs <outName> <url>   -> raw/<outName>.html + raw/<outName>.txt, prints status + size
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export function get(u, hops = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(u, { headers: { 'user-agent': UA, accept: 'text/html,*/*', 'accept-language': 'en' }, timeout: 60000, family: 4 }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && hops > 0) {
        r.resume(); return resolve(get(new URL(r.headers.location, u).href, hops - 1));
      }
      const chunks = [];
      r.on('data', (d) => chunks.push(d));
      r.on('end', () => {
        let buf = Buffer.concat(chunks); const enc = r.headers['content-encoding'];
        if (enc === 'gzip') buf = zlib.gunzipSync(buf); else if (enc === 'br') buf = zlib.brotliDecompressSync(buf); else if (enc === 'deflate') buf = zlib.inflateSync(buf);
        resolve({ status: r.statusCode, url: u, html: buf.toString('utf8') });
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout 60s')));
    req.on('error', reject);
  });
}

export function toText(html) {
  return html.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6]|ul|ol|table|section)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"').replace(/&ndash;/g, '-')
    .replace(/[ \t\r]+/g, ' ').replace(/\n\s*/g, '\n').trim();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, url] = process.argv.slice(2);
  try {
    const r = await get(url);
    fs.mkdirSync(path.join(dir, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'raw', `${name}.html`), r.html);
    fs.writeFileSync(path.join(dir, 'raw', `${name}.txt`), toText(r.html));
    console.log(name, r.status, r.url, r.html.length, 'bytes', (r.html.match(/<title[^>]*>([^<]*)/i) || [])[1]?.trim());
  } catch (e) { console.log(name, 'FAIL', url, e.code || e.message); }
}

