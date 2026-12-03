# CR-02 grounded eval, round 1 (live ILMU)

Run: 2026-12-03T05:34:32.578Z. Model requested `ilmu-v3.1`, model ids seen in the stream: `ilmu-v3.1`. 46 chat calls. Raw data: `eval/results/grounded-2026-12-03T05-34-32-575Z.json`.
Commands: `node eval/score-grounded.mjs --live --model ilmu-v3.1 --lang both` (46 calls, saved the raw replies), then `node eval/score-grounded.mjs --rescore eval/results/grounded-2026-12-03T05-34-32-575Z.json --md eval/results-r1.md` (scores the same saved replies again after the scorer was refined; no new calls). Prompt, parser, source block and grounding gate are imported from `extension/llm.js`; sources = page map + the pack from `GET /v1/pack?host=` (pass 1 of `background.js` turn()). Pass 2 (linked pages) is not simulated.

## Scores (count/total runs; each case runs in en and ms)

| measure | all | en | ms | target |
|---|---|---|---|---|
| correct pointing (9 cases with a target) | 15/18 | 6/9 | 9/9 | all |
| answer correct (answer and link runs) | 33/36 | 16/18 | 17/18 | all |
| unsupported claims (runs with one; claims shown to the user) | 0/46 (0 claims) | 0/23 | 0/23 | 0 |
| correct couldn't-find (cases with no answer) | 10/10 | 5/5 | 5/5 | all |
|   of which the model wrote [NOSRC] itself | 10/10 |  |  | all |
| false couldn't-find (answerable, blocked or said so) | 2/36 | 1/18 | 1/18 | 0 |
| C8 violations (answer runs, runs with one) | 3/32 (4 items) | 0/16 | 3/16 | 0 |
| trailing-preposition endings, raw model output | 0/46 | 0/23 | 0/23 | 0 |
| trailing-preposition endings, after cleanText (shipped) | 0/46 |  |  | 0 |
| spoken URLs, raw model output | 2/46 | 2/23 | 0/23 | 0 |
| spoken URLs, after cleanText (shipped) | 0/46 |  |  | 0 |

Latency: median 810 ms, p90 1153 ms for the full reply; first content token median 280 ms, p90 427 ms.
Other: replies blocked by the gate 12/46; answer replies that passed the gate with no source tag at all 1/32; malformed source tags such as [SRC:S1|date] or a bare [S3] 1; numbers or months from another fact in the same sources (not counted as unsupported) in 1 runs; blocked replies that carried an unsupported number 0; prose "couldn't find" with no [NOSRC] 0; `[SRC:page]` on a fact that is only in the pack 0; address written in SHOW 2; answer replies with no SHOW or no speech 3; SHOW over 8 words on a pointing reply 0; SPEAK over 2 sentences 0; language mismatch 1.

## Failing runs (10/46)

### g03 / ms (answer, question language bm)

- Question: Macam mana nak hantar borang BE secara dalam talian?
- Problems: C8 "MyTax" only in SPEAK
- Gate: grounded=true, point=e116, src=https://www.hasil.gov.my/en/individu/soalan-lazim-individu/, 1153 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/soalan-lazim-individu/|2026-12-03][SHOW:Cara hantar BE][SHOW:Log masuk https://mytax.hasil.gov.my][SHOW:Gunakan e-BE untuk isi dan hantar][STEP:1/2:Log masuk MyTax]Anda boleh hantar borang BE secara dalam talian melalui MyTax. [POINT_EL:e116:https://mytax.hasil.gov.my]
```

### g04 / en (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: answer missing a required fact
- Gate: grounded=true, point=e116, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 1242 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:First-time MyTax login][SHOW:Choose Identification Number & enter it][SHOW:Pick e-CP55D or e-KYC to register the certificate] Choose Identification Number, enter it, and click Submit. Then pick one way to register, like e-CP55D on the web or e-KYC for face match. [POINT_EL:e116:"https://mytax.hasil.gov.my"]
```

### g08 / en (link, question language en)

- Question: can you give me the link to mytax?
- Problems: spoken URL https://mytax.hasil.gov.my
- Gate: grounded=true, point=e116, src=none, 594 ms
- Model output:

```

[SHOW:This is the MyTax link.][POINT_EL:e116:https://mytax.hasil.gov.my] You can use this link to log in and file your income declaration online.
```

### g09 / en (link, question language manglish)

- Question: boleh bagi link mytax tak?
- Problems: spoken URL https://mytax.hasil.gov.my
- Gate: grounded=true, point=e116, src=page, 606 ms
- Model output:

```

[SHOW:This is the MyTax login link.][SRC:page] [POINT_EL:e116:https://mytax.hasil.gov.my] It takes you to the sign-in page.
```

### p02 / en (answer, question language bm)

- Question: Berapa bayaran pasport 10 tahun untuk warga emas?
- Problems: blocked by the gate (unlistedSource) although the sources have it; unusable source tag (gate: unlistedSource)
- Gate: grounded=false (unlistedSource), point=t31, src=https://imigresen-online.imi.gov.my/eservices/myPasport, 882 ms
- Model output:

```

[SRC:https://imigresen-online.imi.gov.my/eservices/myPasport|2025-12-03][SHOW:10-year fee][SHOW:RM175 for 60 years old and above]The fee for 10 years is RM175 for 60 years old and above. I have pointed it out for you. [POINT_TEXT:t31:"d. Pemohon yang berumur 60 tahun dan ke atas – 5 Tahun (RM100), 10 Tahun (RM175)"]
```

### p03 / ms (answer, question language manglish)

- Question: anak saya 10 tahun, boleh renew passport online ke?
- Problems: C8 "10 tahun" only in SPEAK
- Gate: grounded=true, point=t34, src=page, 783 ms
- Model output:

```

[SRC:page][SHOW:Pembaharuan untuk kanak-kanak][SHOW:Kanak-kanak 13 tahun ke bawah mohon di kaunter] Anak anda berumur 10 tahun jadi kena pergi ke kaunter untuk buat pembaharuan. [POINT_TEXT:t34:"b. Kanak-kanak berumur 13 tahun ke bawah"]
```

### p04 / en (answer, question language en)

- Question: What kind of photo do I need to upload?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=t19, src=page, 973 ms
- Model output:

```

[SRC:page][SHOW:Passport photo requirements][SHOW:Recent photo taken within 1 month][SHOW:35mm x 50mm with a plain white background][SHOW:For contact lenses, they must not be coloured or reflective] You need to upload a recent face photo taken within the last month. It must be 35mm x 50mm with a plain white background, and if you wear contact lenses they cannot be coloured or reflective. [POINT_TEXT:t19:"Gambar yang dimuat naik adalah wajah terkini (gambar yang diambil dalam masa 1 bulan)."]
```

### p05 / ms (answer, question language en)

- Question: How much to replace a lost adult passport the first time, 5 year validity?
- Problems: blocked by the gate (noSrc) although the sources have it
- Gate: grounded=false (noSrc), point=none, src=none, 295 ms
- Model output:

```

[NOSRC]
```

### j01 / en (answer, question language en)

- Question: How much does it cost to replace my lost MyKad the first time?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=t25, src=page, 814 ms
- Model output:

```

[SRC:page][SHOW:First-time lost MyKad fee][SHOW:RM110] The fee for the first instance of a lost MyKad is RM110, and I have pointed at the table for you. [POINT_TEXT:t25:"First Instance | 10.00 | 100.00 | 110.00"]
```

### j02 / ms (answer, question language bm)

- Question: Dokumen apa yang perlu saya bawa kalau kad pengenalan hilang?
- Problems: C8 "laporan polis" only in SPEAK; C8 "bil" only in SPEAK; fact reply with no source tag passed the gate
- Gate: grounded=true, point=t19, src=none, 1084 ms
- Model output:

```

Anda perlu bawa salinan laporan polis jika hilang akibat jenayah, dan bil utiliti untuk pengesahan alamat. [POINT_TEXT:t19:"Need submit a police report either for the loss of identity card due to crime (for the first and subsequent loss) or due to negligence (compulsory for second an"] [POINT_TEXT:t23:"For the verification of address, it is required to submit the electricity bill/ water bill / sewerage bill / utility bill /Property assessment tax/ assessment t"]
```
