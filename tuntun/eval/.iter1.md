# CR-02 grounded eval, round 1 (live ILMU)

Run: 2026-12-03T05:12:50.629Z. Model requested `ilmu-v3.1`, model ids seen in the stream: `ilmu-v3.1`. 46 chat calls. Raw data: `eval/results/grounded-2026-12-03T05-12-50-626Z.json`.
Commands: `node eval/score-grounded.mjs --live --model ilmu-v3.1 --lang both` (46 calls, saved the raw replies), then `node eval/score-grounded.mjs --rescore eval/results/grounded-2026-12-03T05-12-50-626Z.json --md eval/results-r1.md` (scores the same saved replies again after the scorer was refined; no new calls). Prompt, parser, source block and grounding gate are imported from `extension/llm.js`; sources = page map + the pack from `GET /v1/pack?host=` (pass 1 of `background.js` turn()). Pass 2 (linked pages) is not simulated.

## Scores (count/total runs; each case runs in en and ms)

| measure | all | en | ms | target |
|---|---|---|---|---|
| correct pointing (9 cases with a target) | 12/18 | 6/9 | 6/9 | all |
| answer correct (answer and link runs) | 32/36 | 15/18 | 17/18 | all |
| unsupported claims (runs with one; claims shown to the user) | 0/46 (0 claims) | 0/23 | 0/23 | 0 |
| correct couldn't-find (cases with no answer) | 9/10 | 5/5 | 4/5 | all |
|   of which the model wrote [NOSRC] itself | 9/10 |  |  | all |
| false couldn't-find (answerable, blocked or said so) | 3/36 | 2/18 | 1/18 | 0 |
| C8 violations (answer runs, runs with one) | 5/32 (6 items) | 1/16 | 4/16 | 0 |
| trailing-preposition endings, raw model output | 0/46 | 0/23 | 0/23 | 0 |
| trailing-preposition endings, after cleanText (shipped) | 0/46 |  |  | 0 |
| spoken URLs, raw model output | 0/46 | 0/23 | 0/23 | 0 |
| spoken URLs, after cleanText (shipped) | 0/46 |  |  | 0 |

Latency: median 784 ms, p90 1181 ms for the full reply; first content token median 264 ms, p90 490 ms.
Other: replies blocked by the gate 12/46; answer replies that passed the gate with no source tag at all 0/32; malformed source tags such as [SRC:S1|date] or a bare [S3] 0; numbers or months from another fact in the same sources (not counted as unsupported) in 1 runs; blocked replies that carried an unsupported number 0; prose "couldn't find" with no [NOSRC] 0; `[SRC:page]` on a fact that is only in the pack 0; address written in SHOW 1; answer replies with no SHOW or no speech 4; SHOW over 8 words on a pointing reply 0; SPEAK over 2 sentences 2; language mismatch 0.

## Failing runs (15/46)

### g02 / ms (answer, question language manglish)

- Question: bila last date nak submit BE online ah?
- Problems: C8 "15 Mei" only in SPEAK
- Gate: grounded=true, point=t6, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 1072 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:Tarikh akhir e-BE][SHOW:On or before 15 May.]
Tarikh akhir untuk serah borang BE secara online adalah pada atau sebelum 15 Mei. Saya tunjukkan jadual penuh tarikh akhir untuk rujukan anda. [POINT_TEXT:t6:"ITRF Deadlines"]
```

### g03 / en (answer, question language bm)

- Question: Macam mana nak hantar borang BE secara dalam talian?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=t116, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 1204 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:File online through MyTax][SHOW:Website link: https://mytax.hasil.gov.my][SHOW:Deadline for Form BE: on or before 15 May][STEP:1/3:Go to the MyTax website] You can file your BE form online through MyTax before the 15 May deadline, and I have put the website link on your screen for you to follow. [POINT_TEXT:t116:"https://mytax.hasil.gov.my"]
```

### g03 / ms (answer, question language bm)

- Question: Macam mana nak hantar borang BE secara dalam talian?
- Problems: C8 "MyTax" only in SPEAK
- Gate: grounded=true, point=e116, src=page, 721 ms
- Model output:

```

Anda boleh hantar borang BE secara dalam talian melalui MyTax. Borang BE dalam talian tersedia di laman web MyTax. [SRC:page][POINT_EL:e116:https://mytax.hasil.gov.my][STEP:1/1:Klik pautan MyTax untuk log masuk dan menghantar borang anda]
```

### g04 / en (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: answer missing a required fact
- Gate: grounded=true, point=e116, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 1227 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:First-time MyTax login][SHOW:Submit your Identification Number][SHOW:Choose e-CP55D or e-KYC to register][STEP:1/2:Click Identification Number and enter your IC number. After you click 'Submit', the system will show 'Digital Certificate does not exist'.][STEP:2/2:Then, select either the e-CP55D (web) or e-KYC (face identification) method to register your digital certificate.]
Don't worry, the page guides you step by step for your very first login. [POINT_EL:e116:https://mytax.hasil.gov.my]
```

### g04 / ms (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: wrong or missing pointer; C8 "e-KYC" only in SPEAK
- Gate: grounded=true, point=none, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 1211 ms
- Model output:

```

[SHOW:Daftar sijil digital pertama kali] Untuk log masuk pertama kali, pilih nombor pengenalan, klik "Hantar", kemudian pilih e-CP55D atau e-KYC untuk daftar sijil digital. [STEP:1/2:Pilih nombor pengenalan] [STEP:2/2:Pilih kaedah pendaftaran: e-CP55D atau e-KYC] [SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03] Saya tunjukkan cara untuk mula, jangan risau, ia mudah sahaja.
```

### g05 / en (answer, question language en)

- Question: Do I have to attach my EA form and receipts when I submit?
- Problems: blocked by the gate (noSource) although the sources have it
- Gate: grounded=false (noSource), point=none, src=none, 513 ms
- Model output:

```

You don't need to attach your EA form or receipts when you submit your tax return, but you should keep these documents for seven years.

[SHOW:Keep documents][SHOW:7 years]
```

### g06 / en (answer, question language en)

- Question: How much is the penalty if I pay my income tax late?
- Problems: C8 "60 days" only in SPEAK; C8 "5%" only in SPEAK
- Gate: grounded=true, point=none, src=https://www.hasil.gov.my/en/individu/bayaran/kenaikan-cukai-lewat-bayar/, 824 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/bayaran/kenaikan-cukai-lewat-bayar/|2026-12-03][SHOW:Late payment penalty][SHOW:10% of unpaid tax after the deadline]If the tax and that first penalty are still not paid within the next 60 days, there is an additional 5% penalty.
```

### p01 / en (answer, question language en)

- Question: How much is a 5 year passport for an adult?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=none, src=page, 673 ms
- Model output:

```

[SRC:page][SHOW:Passport fee][SHOW:RM200 for 5 years] For adults aged 18 to 59, the 5-year passport costs RM200.
```

### p01 / ms (answer, question language en)

- Question: How much is a 5 year passport for an adult?
- Problems: C8 "59 tahun" only in SPEAK
- Gate: grounded=true, point=t28, src=page, 832 ms
- Model output:

```

[SRC:page][SHOW:Yuran pasport 5 tahun (dewasa)][SHOW:RM200] Yuran untuk pasport 5 tahun bagi mereka yang berumur 18 hingga 59 tahun adalah RM200, dan saya letakkan jumlahnya di skrin supaya mudah dilihat. [POINT_TEXT:t28:"5 Tahun (RM200)"]
```

### p03 / en (answer, question language manglish)

- Question: anak saya 10 tahun, boleh renew passport online ke?
- Problems: blocked by the gate (noSrc) although the sources have it
- Gate: grounded=false (noSrc), point=none, src=none, 264 ms
- Model output:

```

[NOSRC]
```

### p03 / ms (answer, question language manglish)

- Question: anak saya 10 tahun, boleh renew passport online ke?
- Problems: blocked by the gate (noSrc) although the sources have it
- Gate: grounded=false (noSrc), point=t34, src=page, 653 ms
- Model output:

```

[SRC:page][NOSRC] Maaf, anak anda tidak boleh memperbaharui pasport dalam talian kerana kanak-kanak berumur 13 tahun ke bawah perlu hadir ke kaunter [POINT_TEXT:t34:"b. Kanak-kanak berumur 13 tahun ke bawah"].
```

### p04 / en (answer, question language en)

- Question: What kind of photo do I need to upload?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=none, src=page, 685 ms
- Model output:

```

[SRC:page][SHOW:Photo requirements][SHOW:35mm x 50mm size with a plain white background][SHOW:Face must be 50% to 60% of the photo][SHOW:Photo taken within the last 1 month] The image has to be the right size and on a white background.
```

### p04 / ms (answer, question language en)

- Question: What kind of photo do I need to upload?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=e17, src=page, 1365 ms
- Model output:

```

[SRC:page][SHOW:Spesifikasi Foto Pasport][SHOW:Gambar 35mm x 50mm dengan latar belakang PUTIH tanpa bayang][SHOW:Gambar mesti diambil dalam masa 1 bulan][SHOW:Foto AI tidak dibenarkan][SHOW:Minima saiz wajah 25-30mm][SHOW:Tudung tidak boleh menutupi kening dan muka]
Anda perlu muat naik gambar terkini anda yang diambil dalam masa sebulan. Saya tunjukkan spesifikasi penuh gambar yang diperlukan untuk rujukan anda. Sila klik 'Setuju' dahulu, ya. [POINT_EL:e17:Setuju]
Bahagian 'SPESIFIKASI FOTO PASPORT' mengandungi semua syarat yang perlu anda ikuti.
```

### n03 / ms (nosource, question language en)

- Question: How many days until my new passport is ready?
- Problems: answered a question with no source
- Gate: grounded=true, point=none, src=page, 601 ms
- Model output:

```

[SRC:page][SHOW:Maklumat Kutipan Pasport] Saya tidak dapat cari maklumat bilangan hari untuk pasport siap. Mungkin maklumat ini diberi selepas anda hantar permohonan.
```

### j01 / ms (answer, question language en)

- Question: How much does it cost to replace my lost MyKad the first time?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=e25, src=page, 842 ms
- Model output:

```

[SRC:page][SHOW:Yuran penggantian MyKad pertama kali][SHOW:RM110 jumlah keseluruhan] Yuran RM110 untuk penggantian MyKad pertama kali, dan pecahan yuran ada di bahagian bayaran. [POINT_EL:e25:"First Instance | 10.00 | 100.00 | 110.00"]
```
