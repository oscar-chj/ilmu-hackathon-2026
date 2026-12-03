import fs from 'node:fs';
const [name, startRe, endRe, max] = process.argv.slice(2);
const t = fs.readFileSync(`raw/${name}.txt`, 'utf8').split('\n');
let s = 0; if (startRe) { for (let i = 0; i < t.length; i++) if (new RegExp(startRe).test(t[i])) s = i; }
let e = t.length; for (let i = s + 1; i < t.length; i++) if (new RegExp(endRe || 'Inland Revenue Board of Malaysia \\(IRBM\\)').test(t[i])) { e = i; break; }
console.log(t.slice(s, e).join('\n').slice(0, +max || 6000));
