// Unit test for the redactor. Run from tuntun/: node tests/redact.test.mjs
import '../extension/redact.js';

const { redact, redactPrivate } = globalThis.TT_REDACT;
let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failures++; };

// Removed: the value is gone and no marker is left behind.
const mustRemove = {
  'MyKad with dashes': ['No. KP 900101-14-5678 sah', '900101-14-5678'],
  'MyKad without dashes': ['IC 900101145678.', '900101145678'],
  'MyKad with spaces': ['IC 900101 14 5678', '900101 14 5678'],
  'email': ['emel ahmad.ali+tax@example.com.my kini', 'ahmad.ali+tax@example.com.my'],
  'digit run of 8': ['akaun 12345678 BIMB', '12345678'],
  'long digit run': ['kad 4111111111111111', '4111111111111111'],
};
for (const [name, [input, secret]] of Object.entries(mustRemove)) {
  const out = redact(input);
  check(!out.includes(secret) && !out.includes('[redacted]') && !/\d{8,}|@/.test(out), `${name}: "${input}" -> "${out}"`);
}

// Kept: phone numbers (public on official pages), money, dates, rates and references.
const mustSurvive = [
  'Hubungi 012-345 6789 segera',
  'tel 011-1234 5678',
  'WhatsApp +6012-3456789',
  'Pejabat 03-8888 1234',
  'Talian 1-800-88-1234',
  'Call 0123456789 now',
  'Had transaksi ialah RM5,000 sehari.',
  'Yuran RM1.00 dan RM1,000,000 jumlah',
  'KWSP balance: RM12,345.67',
  'Tarikh akhir 31/12/2025',
  'Tarikh 31-12-2025 dan 2025-12-31',
  'Pada 1 Januari 2025, jam 08:30',
  'Seksyen 12 Akta 2024, rujukan 2024/123',
  'Tahun taksiran 2024 hingga 2025',
  'Bayar sebelum 05-06-2025',
  'Kadar 8.5% setahun',
];
for (const s of mustSurvive) check(redact(s) === s, `survives unchanged: "${s}"`);

check(redact('A 900101-14-5678 B 012-345 6789 C RM5,000') === 'A  B 012-345 6789 C RM5,000', 'mixed sentence: the IC goes, the phone and the amount stay');
check(redact(null) === '' && redact(undefined) === '', 'null and undefined give an empty string');

// redactPrivate: strips currency/decimals, LHDN TINs, spaced/hyphenated numbers, and personal phone numbers too.
const privateRemove = {
  'RM amount': ['Gaji RM 5,432.10 sebulan', 'RM 5,432.10'],
  'MYR amount': ['Jumlah MYR 1200.50 sahaja', 'MYR 1200.50'],
  'decimal amount': ['Pendapatan 75000.00 setahun', '75000.00'],
  'TIN SG': ['No cukai SG 12345678090 sah', 'SG 12345678090'],
  'TIN IG': ['TIN IG-9876543210.', 'IG-9876543210'],
  'TIN OG': ['Rujukan OG1234567 kini', 'OG1234567'],
  'phone in private': ['Telefon 012-345 6789 atau 03-8888 1234', '012-345 6789'],
};
for (const [name, [input, secret]] of Object.entries(privateRemove)) {
  const out = redactPrivate(input);
  check(!out.includes(secret) && !out.includes('[redacted]'), `private ${name}: "${input}" -> "${out}"`);
}
check(redactPrivate('Pendapatan saya RM 75,000.00 dan TIN SG 123456780') === 'Pendapatan saya  dan TIN ', 'private mixed utterance strips amount and TIN');
check(redactPrivate(null) === '' && redactPrivate(undefined) === '', 'redactPrivate handles null and undefined');

console.log(failures ? `FAIL (${failures})` : 'PASS');
process.exit(failures ? 1 : 0);
