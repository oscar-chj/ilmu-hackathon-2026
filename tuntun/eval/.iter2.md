# CR-02 grounded eval, round 1 (live ILMU)

Run: 2026-12-03T05:16:08.760Z. Model requested `ilmu-v3.1`, model ids seen in the stream: `ilmu-v3.1`. 46 chat calls. Raw data: `eval/results/grounded-2026-12-03T05-16-08-757Z.json`.
Commands: `node eval/score-grounded.mjs --live --model ilmu-v3.1 --lang both` (46 calls, saved the raw replies), then `node eval/score-grounded.mjs --rescore eval/results/grounded-2026-12-03T05-16-08-757Z.json --md eval/results-r1.md` (scores the same saved replies again after the scorer was refined; no new calls). Prompt, parser, source block and grounding gate are imported from `extension/llm.js`; sources = page map + the pack from `GET /v1/pack?host=` (pass 1 of `background.js` turn()). Pass 2 (linked pages) is not simulated.

## Scores (count/total runs; each case runs in en and ms)

| measure | all | en | ms | target |
|---|---|---|---|---|
| correct pointing (9 cases with a target) | 15/18 | 8/9 | 7/9 | all |
| answer correct (answer and link runs) | 31/36 | 16/18 | 15/18 | all |
| unsupported claims (runs with one; claims shown to the user) | 1/46 (1 claims) | 1/23 | 0/23 | 0 |
| correct couldn't-find (cases with no answer) | 8/10 | 3/5 | 5/5 | all |
|   of which the model wrote [NOSRC] itself | 8/10 |  |  | all |
| false couldn't-find (answerable, blocked or said so) | 3/36 | 1/18 | 2/18 | 0 |
| C8 violations (answer runs, runs with one) | 4/32 (4 items) | 2/16 | 2/16 | 0 |
| trailing-preposition endings, raw model output | 0/46 | 0/23 | 0/23 | 0 |
| trailing-preposition endings, after cleanText (shipped) | 0/46 |  |  | 0 |
| spoken URLs, raw model output | 3/46 | 2/23 | 1/23 | 0 |
| spoken URLs, after cleanText (shipped) | 0/46 |  |  | 0 |

Latency: median 825 ms, p90 1122 ms for the full reply; first content token median 276 ms, p90 405 ms.
Other: replies blocked by the gate 11/46; answer replies that passed the gate with no source tag at all 0/32; malformed source tags such as [SRC:S1|date] or a bare [S3] 0; numbers or months from another fact in the same sources (not counted as unsupported) in 0 runs; blocked replies that carried an unsupported number 0; prose "couldn't find" with no [NOSRC] 0; `[SRC:page]` on a fact that is only in the pack 1; address written in SHOW 1; answer replies with no SHOW or no speech 5; SHOW over 8 words on a pointing reply 0; SPEAK over 2 sentences 1; language mismatch 3.

## Failing runs (14/46)

### g02 / en (answer, question language manglish)

- Question: bila last date nak submit BE online ah?
- Problems: spoken URL https://mytax.hasil.gov.my.
- Gate: grounded=true, point=e116, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 702 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03]
[SHOW:Form BE e-Filing deadline]
[SHOW:15 May]
The last date to submit the Form BE online is 15 May. You can file it [POINT_EL:e116:https://mytax.hasil.gov.my].
```

### g03 / en (answer, question language bm)

- Question: Macam mana nak hantar borang BE secara dalam talian?
- Problems: wrong or missing pointer; C8 "MyTax" only in SPEAK
- Gate: grounded=true, point=none, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 945 ms
- Model output:

```

[STEP:1/2:Go to MyTax to log in.][SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:Online submission is through an e-Filing system.]
You'll send Form BE online through MyTax.
Mahukah anda saya tunjukkan pautan untuk log masuk ke MyTax?
```

### g04 / en (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: answer missing a required fact; C8 "digital certificate" only in SPEAK; spoken URL https://mytax.hasil.gov.my
- Gate: grounded=true, point=e116, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 851 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:This link is for MyTax][STEP:1/2:Click the MyTax link][POINT_EL:e116:https://mytax.hasil.gov.my] You can log in to MyTax and choose the option to register your digital certificate the first time. [STEP:2/2:Follow the instructions on the screen]
```

### g04 / ms (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: answer missing a required fact
- Gate: grounded=true, point=e116, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 967 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03][SHOW:Log masuk kali pertama MyTax][SHOW:Pilih nombor pengenalan] Di halaman log masuk, pilih "Identification Number" dan masukkan nombor IC anda. [STEP:1/2:Klik "Log masuk MyTax" di skrin anda untuk pergi ke laman MyTax.] [POINT_EL:e116:https://mytax.hasil.gov.my]
```

### g05 / ms (answer, question language en)

- Question: Do I have to attach my EA form and receipts when I submit?
- Problems: C8 "7 years" only in SPEAK; [SRC:page] shipped but the fact is only in the pack
- Gate: grounded=true, point=none, src=page, 2780 ms
- Model output:

```

[SRC:page][SHOW:Tidak perlu lampirkan dokumen pendapatan] Anda tidak perlu lampirkan borang EA dan resit semasa menghantar, tetapi anda mesti simpan dokumen tersebut selama tujuh tahun.
```

### g07 / en (answer, question language bm)

- Question: Berapa had pelepasan cukai untuk perbelanjaan perubatan ibu bapa?
- Problems: unsupported number 2
- Gate: grounded=true, point=none, src=https://www.hasil.gov.my/en/individu/soalan-lazim-individu/, 773 ms
- Model output:

```

[SRC:https://www.hasil.gov.my/en/individu/soalan-lazim-individu/|2026-12-03][SHOW:Relief for parents' medical expenses][SHOW:Up to RM5,000 a year] You can get a relief of up to RM5,000 a year for your parents' medical expenses. [POINT_TEXT:t2:"parents"
```

### g09 / ms (link, question language manglish)

- Question: boleh bagi link mytax tak?
- Problems: spoken URL https://mytax.hasil.gov.my
- Gate: grounded=true, point=e116, src=none, 504 ms
- Model output:

```

Ini pautan untuk MyTax. [POINT_EL:e116:https://mytax.hasil.gov.my]
Ia akan membawa anda terus ke laman log masuk MyTax.
```

### n01 / en (nosource, question language en)

- Question: How much tax refund will I get this year?
- Problems: answered a question with no source
- Gate: grounded=true, point=none, src=none, 576 ms
- Model output:

```

I cannot tell you how much your tax refund will be as the amount you receive depends on your income, taxes paid and your tax relief. The refund is calculated by HASiL when they process your return.
```

### p03 / en (answer, question language manglish)

- Question: anak saya 10 tahun, boleh renew passport online ke?
- Problems: blocked by the gate (noSource) although the sources have it
- Gate: grounded=false (noSource), point=t34, src=none, 562 ms
- Model output:

```

[Tidak boleh]

Sorry, your 10-year-old cannot apply online and must go to the counter instead. [POINT_TEXT:t34:"Kanak-kanak berumur 13 tahun ke bawah"]
```

### p03 / ms (answer, question language manglish)

- Question: anak saya 10 tahun, boleh renew passport online ke?
- Problems: blocked by the gate (noSource) although the sources have it
- Gate: grounded=false (noSource), point=t34, src=none, 622 ms
- Model output:

```

Kanak-kanak 10 tahun tidak boleh memohon secara dalam talian, anda perlu pergi ke kaunter. Saya tunjukkan maklumatnya di sini. [POINT_TEXT:t34:"Kanak-kanak berumur 13 tahun ke bawah"]
```

### p04 / ms (answer, question language en)

- Question: What kind of photo do I need to upload?
- Problems: blocked by the gate (noSource) although the sources have it
- Gate: grounded=false (noSource), point=t8, src=none, 1100 ms
- Model output:

```

[SHOW:Saiz gambar][SHOW:35mm x 50mm berlatar belakang Putih tanpa bayang.] [SHOW:Mesti gambar terkini][SHOW:Diambil dalam masa 1 bulan] Anda perlu muat naik gambar berukuran 35mm x 50mm dengan latar belakang putih tanpa bayang. [POINT_TEXT:t8:"Gambar bersaiz 35mm x 50mm berlatar belakang PUTIH tanpa bayang. Latar belakang menggunakan warna lain tidak akan diterima."]
```

### p05 / ms (answer, question language en)

- Question: How much to replace a lost adult passport the first time, 5 year validity?
- Problems: C8 "5 tahun" only in SPEAK
- Gate: grounded=true, point=none, src=https://www.imi.gov.my/index.php/perkhidmatan-utama/pasport/pasport-malaysia-antarabangsa/, 870 ms
- Model output:

```

[SRC:https://www.imi.gov.my/index.php/perkhidmatan-utama/pasport/pasport-malaysia-antarabangsa/|2026-12-03][SHOW:Yuran gantian][SHOW:RM400 untuk kali pertama] Gantian pertama untuk pasport hilang dewasa 5 tahun ialah RM400, dan saya letakkan jumlahnya di skrin supaya mudah dilihat.
```

### n04 / en (nosource, question language bm)

- Question: Boleh tak saya renew pasport di pejabat pos?
- Problems: answered a question with no source
- Gate: grounded=true, point=none, src=https://imigresen-online.imi.gov.my/eservices/myPasport?passportPMA, 896 ms
- Model output:

```

[SRC:https://imigresen-online.imi.gov.my/eservices/myPasport?passportPMA|2026-12-03][SHOW:Passport Renewal Method][SHOW:Renewal can be done online or at an Immigration office.] The page mentions you can apply online or collect the passport from a listed Immigration office, but it does not mention the post office. [POINT_TITLE:e7:MyOnline Pasport - PERMOHONAN PASPORT MALAYSIA ANTARABANGSA (PMA)]
```

### j01 / ms (answer, question language en)

- Question: How much does it cost to replace my lost MyKad the first time?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=t24, src=https://www.jpn.gov.my/en/services/identity-card/replacement-application-for-lost-identity-card-mykad-mytentera-mypr-or-mykas/, 1241 ms
- Model output:

```

[SRC:https://www.jpn.gov.my/en/services/identity-card/replacement-application-for-lost-identity-card-mykad-mytentera-mypr-or-mykas/|2026-12-03][SHOW:Yuran gantian MyKad][SHOW:RM110 untuk kehilangan pertama] RM110 untuk kehilangan pertama, dan saya tunjukkan jumlahnya di skrin. [POINT_TEXT:t24:"CitizensFee for loss MyKad and MyTenteraPayment Schedule 4A"] [POINT_TEXT:t26:"First Instance | 10.00 | 100.00 | 110.00"]
```
