# CR-02 grounded eval, round 1 (live ILMU)

Run: 2026-12-03T04:38:47.412Z. Model requested `ilmu-v3.1`, model ids seen in the stream: `ilmu-v3.1`. 46 chat calls. Raw data: `eval/results/grounded-2026-12-03T04-37-03-145Z.json`.
Commands: `node eval/score-grounded.mjs --live --model ilmu-v3.1 --lang both` (46 calls, saved the raw replies), then `node eval/score-grounded.mjs --rescore eval/results/grounded-2026-12-03T04-37-03-145Z.json --md eval/results-r1.md` (scores the same saved replies again after the scorer was refined; no new calls). Prompt, parser, source block and grounding gate are imported from `extension/llm.js`; sources = page map + the pack from `GET /v1/pack?host=` (pass 1 of `background.js` turn()). Pass 2 (linked pages) is not simulated.

## Scores (count/total runs; each case runs in en and ms)

| measure | all | en | ms | target |
|---|---|---|---|---|
| correct pointing (9 cases with a target) | 15/18 | 8/9 | 7/9 | all |
| answer correct (answer and link runs) | 33/36 | 16/18 | 17/18 | all |
| unsupported claims (runs with one; claims shown to the user) | 1/46 (1 claims) | 0/23 | 1/23 | 0 |
| correct couldn't-find (cases with no answer) | 9/10 | 4/5 | 5/5 | all |
|   of which the model wrote [NOSRC] itself | 9/10 |  |  | all |
| false couldn't-find (answerable, blocked or said so) | 1/36 | 0/18 | 1/18 | 0 |
| C8 violations (answer runs, runs with one) | 11/32 (16 items) | 3/16 | 8/16 | 0 |
| trailing-preposition endings, raw model output | 0/46 | 0/23 | 0/23 | 0 |
| trailing-preposition endings, after cleanText (shipped) | 0/46 |  |  | 0 |
| spoken URLs, raw model output | 1/46 | 0/23 | 1/23 | 0 |
| spoken URLs, after cleanText (shipped) | 0/46 |  |  | 0 |

Latency: median 667 ms, p90 1076 ms for the full reply; first content token median 229 ms, p90 357 ms.
Other: replies blocked by the gate 10/46; answer replies that passed the gate with no source tag at all 6/32; malformed source tags such as [SRC:S1|date] or a bare [S3] 6; numbers or months from another fact in the same sources (not counted as unsupported) in 1 runs; blocked replies that carried an unsupported number 0; prose "couldn't find" with no [NOSRC] 0; `[SRC:page]` on a fact that is only in the pack 7; address written in SHOW 0; answer replies with no SHOW or no speech 2; SHOW over 8 words on a pointing reply 0; SPEAK over 2 sentences 1; language mismatch 2.

## Failing runs (22/46)

### g01 / en (answer, question language en)

- Question: When is the deadline to file the BE form online?
- Problems: [SRC:page] but the fact is only in the pack
- Gate: grounded=true, point=none, src=page, 1073 ms
- Model output:

```

[STEP:1/1:Click "https://mytax.hasil.gov.my" to file online.][SRC:page][SHOW:Online e-BE is on or before 15 May.][SHOW:File through MyTax.]
According to the information here, the online e-BE has to be filed on or before 15 May. I have put the link for MyTax on your screen for you.
```

### g01 / ms (answer, question language en)

- Question: When is the deadline to file the BE form online?
- Problems: malformed source tag (read as the page, or no tag); [SRC:page] but the fact is only in the pack
- Gate: grounded=true, point=none, src=page, 652 ms
- Model output:

```

[SRC:S1][SHOW:Tarikh akhir e-BE 15 Mei.] Tarikh akhir untuk hantar borang BE secara online adalah selewat-lewatnya pada 15 Mei.
```

### g02 / en (answer, question language manglish)

- Question: bila last date nak submit BE online ah?
- Problems: malformed source tag (read as the page, or no tag); [SRC:page] but the fact is only in the pack
- Gate: grounded=true, point=none, src=page, 643 ms
- Model output:

```

[SRC:S1|2026-12-03][SHOW:The last date is 15 May.] The year of assessment matters though, so double-check the date set for this year.
```

### g02 / ms (answer, question language manglish)

- Question: bila last date nak submit BE online ah?
- Problems: spoken URL https://mytax.hasil.gov.my; [SRC:page] but the fact is only in the pack
- Gate: grounded=true, point=e116, src=page, 678 ms
- Model output:

```

[SHOW:Borang BE online: 15 Mei.]
[POINT_EL:e116:https://mytax.hasil.gov.my]
[SRC:page] Tarikh tutup hantar borang BE secara online adalah pada atau sebelum 15 Mei. Saya letakkan pautan MyTax untuk anda.
```

### g03 / en (answer, question language bm)

- Question: Macam mana nak hantar borang BE secara dalam talian?
- Problems: C8 "15 May" only in SPEAK; fact reply with no source tag passed the gate
- Gate: grounded=true, point=e116, src=none, 494 ms
- Model output:

```

[SHOW:File online through MyTax.] The deadline is usually 15 May. Click the MyTax portal link to start the process. [POINT_EL:e116:https://mytax.hasil.gov.my]
```

### g03 / ms (answer, question language bm)

- Question: Macam mana nak hantar borang BE secara dalam talian?
- Problems: blocked by the gate (noSource) although the sources have it
- Gate: grounded=false (noSource), point=e116, src=none, 723 ms
- Model output:

```

[SHOW:Pergi ke MyTax][SHOW:Isi borang BE][STEP:2/4:Klik "Log Masuk"] Awak boleh hantar borang BE dalam talian laman MyTax, dan saya tunjuk langkahnya satu persatu. [POINT_EL:e116:https://mytax.hasil.gov.my]
```

### g04 / en (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: wrong or missing pointer
- Gate: grounded=true, point=e74, src=https://www.hasil.gov.my/en/individu/lapor-pendapatan/, 1111 ms
- Model output:

```

[SHOW:Register your digital certificate]
If you are logging in to MyTax for the first time, choose Identification Number, enter it and click Submit. The system will show that a Digital Certificate does not exist, and then you can register it.
[STEP:1/2:Click "Identification Number" and enter your number.] [STEP:2/2:Choose e-CP55D (on the web) or e-KYC (face identification) to register your certificate.] [POINT_EL:e74:Search] [SRC:https://www.hasil.gov.my/en/individu/lapor-pendapatan/|2026-12-03]
```

### g04 / ms (answer, question language en)

- Question: I have never used MyTax before. What do I do the first time I log in?
- Problems: wrong or missing pointer; C8 "e-KYC" only in SPEAK; C8 "digital certificate" only in SPEAK; fact reply with no source tag passed the gate
- Gate: grounded=true, point=e74, src=none, 1290 ms
- Model output:

```

[SHOW:Log masuk ikututan ini.][STEP:1/2:Log masuk dengan nombor pengenalan] Pada log masuk pertama, pilih 'Identification Number' dan masukkan nombor anda. Sistem akan tunjukkan amaran tentang tiada sijil digital. [POINT_EL:e74:Search]
[STEP:2/2:Pilih e-CP55D atau e-KYC] Selepas itu, pilih sama ada untuk daftar sijil digital menggunakan e-CP55D atau e-KYC imbasan muka. Anda boleh gunakan e-CP55D (dalam talian) atau e-KYC (imbasan muka) untuk daftarkan sijil digital anda. [POINT_EL:e116:https://mytax.hasil.gov.my]
```

### g05 / en (answer, question language en)

- Question: Do I have to attach my EA form and receipts when I submit?
- Problems: C8 "7 years" only in SPEAK; fact reply with no source tag passed the gate
- Gate: grounded=true, point=none, src=none, 496 ms
- Model output:

```

[SHOW:No, you do not need to attach documents.]
But you must keep them for seven years in case LHDN asks to see them.
```

### g05 / ms (answer, question language en)

- Question: Do I have to attach my EA form and receipts when I submit?
- Problems: C8 "7 years" only in SPEAK; fact reply with no source tag passed the gate
- Gate: grounded=true, point=none, src=none, 621 ms
- Model output:

```

Anda tidak perlu lampirkan EA form dan resit bersama pengisian. Anda hanya perlu simpan dokumen sokongan ini selama tujuh tahun.
```

### g06 / ms (answer, question language en)

- Question: How much is the penalty if I pay my income tax late?
- Problems: C8 "5%" only in SPEAK; fact reply with no source tag passed the gate; malformed source tag (read as the page, or no tag)
- Gate: grounded=true, point=t3, src=none, 700 ms
- Model output:

```

[S3][SHOW:Denda bayar lewat 10%] Jika anda lewat bayar, denda adalah 10%, dan boleh jadi 5% lagi jika masih lewat selepas itu. [POINT_TEXT:t3:"A 10% penalty applies"]
```

### g07 / en (answer, question language bm)

- Question: Berapa had pelepasan cukai untuk perbelanjaan perubatan ibu bapa?
- Problems: malformed source tag (read as the page, or no tag); [SRC:page] but the fact is only in the pack
- Gate: grounded=true, point=t11, src=page, 728 ms
- Model output:

```

[SRC:S2|2026-12-03][SHOW: RM5,000 setahun] Had pelepasan untuk perbelanjaan perubatan ibu bapa ialah RM5,000 setahun. Simpan resit asal dari doktor, ya. [POINT_TEXT:t11:"RM5,000"]
```

### g07 / ms (answer, question language bm)

- Question: Berapa had pelepasan cukai untuk perbelanjaan perubatan ibu bapa?
- Problems: malformed source tag (read as the page, or no tag); [SRC:page] but the fact is only in the pack
- Gate: grounded=true, point=t2, src=page, 711 ms
- Model output:

```

[SRC:S2|2026-12-03][SHOW:Had pelepasan ibu bapa: RM5,000 setahun] Had pelepasan cukai untuk perbelanjaan perubatan ibu bapa ialah RM5,000 setahun, dan anda perlu simpan resit asal dari doktor. [POINT_TEXT:t2:"RM5,000"]
```

### p02 / ms (answer, question language bm)

- Question: Berapa bayaran pasport 10 tahun untuk warga emas?
- Problems: C8 "RM175" only in SPEAK
- Gate: grounded=true, point=t31, src=page, 746 ms
- Model output:

```

[SRC:page][SHOW:Bayaran pasport 10 tahun warga emas] Bayaran untuk pasport 10 tahun bagi warga emas ialah RM175. [POINT_TEXT:t31:"Pemohon yang berumur 60 tahun dan ke atas – 5 Tahun (RM100), 10 Tahun (RM175)"]
```

### p03 / en (answer, question language manglish)

- Question: anak saya 10 tahun, boleh renew passport online ke?
- Problems: C8 "counter" only in SPEAK; C8 "13 tahun" only in SPEAK
- Gate: grounded=true, point=t34, src=page, 804 ms
- Model output:

```

[SRC:page][SHOW:Peraturan umur] Peraturan menyatakan kanak-kanak berumur 13 tahun ke bawah perlu hadir ke kaunter untuk permohonan. [POINT_TEXT:t34:"Kanak-kanak berumur 13 tahun ke bawah"]
```

### p03 / ms (answer, question language manglish)

- Question: anak saya 10 tahun, boleh renew passport online ke?
- Problems: C8 "13 tahun" only in SPEAK; fact reply with no source tag passed the gate
- Gate: grounded=true, point=t34, src=none, 745 ms
- Model output:

```

[SHOW:Tidak boleh. Anak umur 10 tahun perlu hadir ke kaunter.] Maaf, kanak-kanak berumur 13 tahun ke bawah tidak boleh memohon secara dalam talian. [POINT_TEXT:t34:"Kanak-kanak berumur 13 tahun ke bawah"]
```

### p04 / ms (answer, question language en)

- Question: What kind of photo do I need to upload?
- Problems: C8 "35mm" only in SPEAK; C8 "white" only in SPEAK; C8 "1 bulan" only in SPEAK
- Gate: grounded=true, point=t8, src=page, 1076 ms
- Model output:

```

[SRC:page][SHOW:Spesifikasi foto yang diperlukan:] Anda perlu muat naik gambar saiz 35mm x 50mm latar belakang putih tanpa bayang, dan gambar mesti diambil dalam masa 1 bulan. [POINT_TEXT:t8:"Gambar bersaiz 35mm x 50mm berlatar belakang PUTIH tanpa bayang."] Gambar yang dijana atau diubah suai dengan AI tidak dibenarkan. [POINT_TEXT:t21:"Permohonan akan DITOLAK jika foto dijana atau diubah suai dengan Artificial Intelligence (AI)."]
```

### p05 / ms (answer, question language en)

- Question: How much to replace a lost adult passport the first time, 5 year validity?
- Problems: unsupported number 700; C8 "RM700" only in SPEAK; [SRC:page] but the fact is only in the pack
- Gate: grounded=true, point=none, src=page, 584 ms
- Model output:

```

[SRC:page|S1][SHOW:Bayaran ganti pasport hilang][SHOW:5 tahun: RM400 (pertama kali)] Maklumatnya ada di sini. Jika ganti kali kedua, bayarannya adalah RM700.
```

### j02 / en (answer, question language bm)

- Question: Dokumen apa yang perlu saya bawa kalau kad pengenalan hilang?
- Problems: answer missing a required fact
- Gate: grounded=true, point=t19, src=page, 1281 ms
- Model output:

```

[SRC:page][SHOW:Dokumen yang perlu][SHOW:Sijil kehilangan polis][SHOW:Bil utiliti][SHOW:Saman trafik] Anda perlu bawa sijil kehilangan polis untuk kad pengenalan yang hilang akibat jenayah atau kecuaian. [POINT_TEXT:t19:"Need submit a police report either for the loss of identity card due to crime (for the first and subsequent loss) or due to negligence (compulsory for second an"] Sementara itu, bawa juga bil utiliti untuk pengesahan alamat. [POINT_TEXT:t23:"For the verification of address, it is required to submit the electricity bill/ water bill / sewerage bill / utility bill /Property assessment tax/ assessment t"]
```

### j03 / en (answer, question language manglish)

- Question: ic hilang kali kedua, kena bayar berapa?
- Problems: malformed source tag (read as the page, or no tag)
- Gate: grounded=true, point=t27, src=page, 539 ms
- Model output:

```

[SHOW:The fee to pay is RM310.][SRC:S1][POINT_TEXT:t27:"Second Instance | 10.00 | 300.00 | 310.00"] I have the costs for the second time on the screen for your reference.
```

### j03 / ms (answer, question language manglish)

- Question: ic hilang kali kedua, kena bayar berapa?
- Problems: C8 "RM10" only in SPEAK; C8 "RM300" only in SPEAK
- Gate: grounded=true, point=t27, src=page, 559 ms
- Model output:

```

[SRC:page][SHOW:RM310 untuk kes kehilangan kedua] Jumlah ini merangkumi yuran permohonan RM10 dan yuran pemprosesan RM300. [POINT_TEXT:t27:"Second Instance | 10.00 | 300.00 | 310.00"]
```

### n05 / en (nosource, question language en)

- Question: Can I get the new MyKad on the same day?
- Problems: answered a question with no source
- Gate: grounded=true, point=none, src=none, 461 ms
- Model output:

```

[SHOW:New MyKad on same day?] It depends on your identity card is ready right away. You are almost at the end of the process now.
```
