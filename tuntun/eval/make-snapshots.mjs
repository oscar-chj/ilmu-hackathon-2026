// Makes the eval/pages/*.html snapshots from the fetched pages in eval/knowledge/raw/: removes script, iframe and noscript so the page is static.
// Run from tuntun/ after node eval/knowledge/fetch.mjs. Then node eval/build-maps.mjs builds the page maps.
// Map ids are plain numbers in one id space (iter2): elements 1..N, then text lines N+1... eval/renumber-map.mjs converts a map saved in the old e<N>/t<N> form without changing its content.
import fs from 'node:fs';
const m = { 'hasil-lapor': 'lhdn-income-declaration', 'imi-myonline': 'imi-myonline-pasport', 'jpn-lost': 'jpn-lost-mykad' };
for (const [src, dst] of Object.entries(m)) {
  let h = fs.readFileSync(`eval/knowledge/raw/${src}.html`, 'utf8');
  h = h.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<iframe[\s\S]*?<\/iframe>/gi, '').replace(/<noscript[\s\S]*?<\/noscript>/gi, '');
  fs.writeFileSync(`eval/pages/${dst}.html`, h);
  console.log(dst, h.length);
}

