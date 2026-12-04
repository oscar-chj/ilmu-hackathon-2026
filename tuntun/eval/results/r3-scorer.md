# CR-02 grounded eval, round 1 (live ILMU)

Run: 2026-12-03T09:30:15.333Z. Model requested `ilmu-v3.1`, model ids seen in the stream: `ilmu-v3.1`. 46 chat calls. Raw data: `eval/results/grounded-2026-12-03T09-30-15-331Z.json`.
Commands: `node eval/score-grounded.mjs --live --model ilmu-v3.1 --lang both` (46 calls, saved the raw replies), then `node eval/score-grounded.mjs --rescore eval/results/grounded-2026-12-03T09-30-15-331Z.json --md eval/results-r1.md` (scores the same saved replies again after the scorer was refined; no new calls). Prompt, parser, source block and grounding gate are imported from `extension/llm.js`; sources = page map + the pack from `GET /v1/pack?host=` (pass 1 of `background.js` turn()). Pass 2 (linked pages) is not simulated.

## Scores (count/total runs; each case runs in en and ms)

| measure | all | en | ms | target |
|---|---|---|---|---|
| correct pointing (9 cases with a target) | 15/18 | 7/9 | 8/9 | all |
| format misses: reply with no POINT tag (all runs) | 0/46 |  |  | 0 |
| wrong-prefix refs (e/t form) and unresolvable refs (all runs) | 0/46 and 0/46 |  |  | 0 |
| answer correct (answer and link runs) | 34/36 | 18/18 | 16/18 | all |
| unsupported claims (runs with one; claims shown to the user) | 0/46 (0 claims) | 0/23 | 0/23 | 0 |
| correct couldn't-find (cases with no answer) | 10/10 | 5/5 | 5/5 | all |
|   of which the model wrote [NOSRC] itself | 10/10 |  |  | all |
| false couldn't-find (answerable, blocked or said so) | 2/36 | 0/18 | 2/18 | 0 |
| C8 violations (answer runs, runs with one) | 4/32 (7 items) | 1/16 | 3/16 | 0 |
| trailing-preposition endings, raw model output | 0/46 | 0/23 | 0/23 | 0 |
| trailing-preposition endings, after cleanText (shipped) | 0/46 |  |  | 0 |
| spoken URLs, raw model output | 0/46 | 0/23 | 0/23 | 0 |
| spoken URLs, after cleanText (shipped) | 0/46 |  |  | 0 |

Latency: median 806 ms, p90 1155 ms for the full reply; first content token median 309 ms, p90 610 ms.
Other: replies blocked by the gate 12/46; answer replies that passed the gate with no source tag at all 1/32; malformed source tags such as [SRC:S1|date] or a bare [S3] 1; numbers or months from another fact in the same sources (not counted as unsupported) in 0 runs; blocked replies that carried an unsupported number 0; prose "couldn't find" with no [NOSRC] 0; `[SRC:page]` on a fact that is only in the pack 2; address written in SHOW 3; answer replies with no SHOW or no speech 3; SHOW over 8 words on a pointing reply 0; SPEAK over 2 sentences 1; language mismatch 1.

## Failing runs (10/46)

### g02 / ms (answer, question language manglish)

- Question: bila last date nak submit BE online ah?
- Problems: C8 "15 May" only in SPEAK; C8 "15 Mei" only in SPEAK
- Gate: grounded=true, point=116, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 964 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:Tarikh hantar][BE atas talian sebelum 15 Mei] Tarikh akhir hantar Borang BE secara atas talian ialah sebelum 15 Mei. [STEP:1/1:Hantar borang sebelum tarikh akhir][POINT:116]
```

### g04 / en (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: wrong or missing pointer; C8 "e-KYC" only in SPEAK; C8 "digital certificate" only in SPEAK; fact reply with no source tag passed the gate
- Gate: grounded=true, point=none, src=none, 780 ms
- Model output:

```

First-time login for registered taxpayers without a digital certificate: choose Identification Number, enter it, click Submit. Then pick one method to register the certificate, e-CP55D or e-KYC. [POINT:none]
```

### g04 / ms (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=74, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 1387 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:Cara log masuk pertama kali][SHOW:Pilih "Identification Number" dan masukkan nombor IC anda][SHOW:Sistem akan paparkan 'Digital Certificate does not exist'][SHOW:Daftar sijil menggunakan e-CP55D atau e-KYC] Pertama, pilih "Identification Number" dan klik Hantar. Nombor IC anda adalah TIN.

[STEP:1/2:Masukkan nombor IC anda][POINT:74]
```

### g05 / en (answer, question language en)

- Question: Do I have to attach my EA form and receipts when I submit?
- Problems: [SRC:page] shipped but the fact is only in the pack
- Gate: grounded=true, point=none, src=page, 705 ms
- Model output:

```

[SRC:page][SHOW:Submitting documents][SHOW:You do not submit supporting documents with your return, but must keep them for 7 years] You do not need to attach your EA form and other receipts when you submit your return, but you must keep them for seven years. [POINT:none]
```

### g05 / ms (answer, question language en)

- Question: Do I have to attach my EA form and receipts when I submit?
- Problems: [SRC:page] shipped but the fact is only in the pack
- Gate: grounded=true, point=80, src=page, 788 ms
- Model output:

```

[SRC:page][SHOW:Semasa menghantar][SHOW:Tidak perlu lampirkan dokumen sokongan, tetapi simpan 7 tahun][FOR:sembang pendapatan] Tidak, anda tidak perlu lampirkan borang EA dan resit semasa menghantar, tetapi anda mesti menyimpannya selama 7 tahun. [POINT:80]
```

### g06 / ms (answer, question language en)

- Question: How much is the penalty if I pay my income tax late?
- Problems: C8 "60 hari" only in SPEAK
- Gate: grounded=true, point=none, src=https://www.hasil.gov.my/en/individu/bayaran/kenaikan-cukai-lewat-bayar/, 1102 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/bayaran/kenaikan-cukai-lewat-bayar/|2026-12-03][SHOW:Penalty for late tax payment][SHOW:10% penalty][SHOW:plus 5% if still unpaid within 60 days] Denda 10% akan dikenakan jika anda lewat membayar, dan tambahan 5% jika masih belum dibayar dalam tempoh 60 hari berikutnya. [POINT:none]
```

### p02 / en (answer, question language bm)

- Question: Berapa bayaran pasport 10 tahun untuk warga emas?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=63, src=page, 840 ms
- Model output:

```

[SRC:page][SHOW:Passport fee for seniors (10 years)][SHOW:RM175] The fee for a 10-year passport for a senior citizen is RM175. [POINT:63]
```

### j02 / ms (answer, question language bm)

- Question: Dokumen apa yang perlu saya bawa kalau kad pengenalan hilang?
- Problems: blocked by the gate (noSource) although the sources have it
- Gate: grounded=false (noSource), point=112, src=none, 703 ms
- Model output:

```

[SHOW:Dokumen diperlukan][SHOW:Report polis jika hilang kerana jenayah][WHAT:permohonan kad hilang] Baiklah, anda perlu bawa report polis jika kad hilang kerana jenayah, dan saya tunjukkan di halaman. [POINT:112]
```

### j03 / ms (answer, question language manglish)

- Question: ic hilang kali kedua, kena bayar berapa?
- Problems: C8 "RM10" only in SPEAK; C8 "RM300" only in SPEAK
- Gate: grounded=true, point=120, src=page, 875 ms
- Model output:

```

[SRC:page][SHOW:Yuran hilang kali kedua][SHOW:RM310 untuk warganegara] Yuran untuk kehilangan kad kali kedua ialah RM310, dan saya tunjukkan jadual yurannya di halaman. Ini termasuk yuran permohonan RM10 dan yuran pemprosesan RM300. [POINT:120]
```

### j04 / ms (answer, question language en)

- Question: What time do the JPN counters open in Selangor?
- Problems: blocked by the gate (unlistedSource) although the sources have it; unusable source tag (gate: unlistedSource)
- Gate: grounded=false (unlistedSource), point=none, src=https://www.jpn.gov.my/en/contact-us-2/counter-operating-hours/2026-12-03, 1173 ms
- Model output:

```

[SRC:https://www.jpn.gov.my/en/contact-us-2/counter-operating-hours/2026-12-03][SHOW:Waktu operasi kaunter JPN Selangor][SHOW:Isnin hingga Jumaat, 8.00 pagi hingga 4.45 petang][SHOW:Rehat Isnin hingga Khamis 1.00 hingga 2.00 petang][SHOW:Rehat Jumaat 12.15 hingga 2.45 petang] Kaunter JPN di Selangor dibuka dari 8.00 pagi hingga 4.45 petang pada hari bekerja. [POINT:none]
```
