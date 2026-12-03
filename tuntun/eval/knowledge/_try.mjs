const urls = process.argv.slice(2);
for (const u of urls) {
  try {
    const r = await fetch(u, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (Tuntun eval; public page fetch)', 'accept-language': 'en' }, signal: AbortSignal.timeout(25000) });
    const t = await r.text();
    console.log(r.status, r.url, t.length, (t.match(/<title[^>]*>([^<]*)/i)||[])[1]?.trim());
  } catch (e) { console.log('FAIL', u, e.cause?.code || e.message); }
}
