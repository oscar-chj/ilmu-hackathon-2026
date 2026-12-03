// Renumber an old-format page map (e<N> elements, t<N> text lines) into the one-id-space format content.js now writes:
// elements keep N, text line tK becomes (element count + K). Everything else on each line is untouched.
import fs from 'node:fs';
const [,, inFile, outFile] = process.argv;
const lines = fs.readFileSync(inFile, 'utf8').split('\n');
const n = lines.filter((l) => /^e\d+ /.test(l)).length;
const out = lines.map((l) => l.replace(/^e(\d+) /, '$1 ').replace(/^t(\d+) /, (m, k) => `${n + +k} `));
fs.writeFileSync(outFile, out.join('\n'));
console.log(inFile, 'elements', n, 'lines', lines.length);
