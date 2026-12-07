// Answer test (C8 SHOW/SPEAK on the page, L1 latency log), mock ILMU. Run from tuntun/: node tests/answer.test.mjs
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, command, askTyped, overlay, waitOverlay, hit, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));

const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir, {
  extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const local = (k) => sw.evaluate((x) => chrome.storage.local.get(x), k);
const latLog = () => sw.evaluate(async () => (await chrome.storage.session.get('latencyLog')).latencyLog || []);
const consoleLines = [];
sw.on('console', (m) => { if (m.text().startsWith('[tuntun-latency]')) consoleLines.push(m.text()); });

try {
  await prepare(sw);
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  await portal.goto(origin + '/index.html');
  await portal.bringToFront();
  const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);
  const map = await until(() => sw.evaluate((t) => self.tt.getMap(t), tabId));
  const efiling = map.text.split('\n').find((l) => / link "Perkhidmatan e-Filing"/.test(l))?.split(' ')[0];
  check(!!efiling, `page map has the e-Filing link (${efiling})`);

  let n = 0;
  // Ask (typed, or spoken with Space held), then wait until the answer is on screen: bubble and, for a reply that points, the ring.
  async function ask(reply, { question, transcript, pointed = true } = {}) {
    n++;
    await setLocal({ provider: 'mock', voice: '' /* the TTS voice id; must not switch the voice setting off */, mockIndex: 0, mockChatLog: [], mockScript: [reply] });
    if (transcript) {
      await setLocal({ mockTranscript: transcript });
      await command(sw, origin);
      await portal.locator('.bar .wave').waitFor();
      await portal.keyboard.down('Space'); await sleep(1200); await portal.keyboard.up('Space');
    } else await askTyped(portal, sw, origin, question || `question number ${n} zxq`);
    await until(async () => (await local('mockIndex')).mockIndex >= 1);
    return waitOverlay(portal, (o) => (/\[VIEW:card\]/.test(reply) ? !!o.card : o.bubble?.kind === 'text' && o.bubble.text) && (!pointed || o.ring), 10000);
  }
  // Sources the model may cite (C6): the card names a source only if the worker gave it to the model, and shows OUR date for it.
  await setLocal({ mockPack: { tasks: [], entries: [{ id: 'imi', task: 't', url: 'https://www.imi.gov.my/passport', fetchedAt: '2025-11-20', title: 'Passport', lang: 'ms', facts: [{ id: 'f1', kind: 'doc', text: 'Bring the MyKad and the old passport.' }] }] } });
  const ttsCount = async () => ((await local('mockTtsLog')).mockTtsLog || []).length;

  // ---- C8: voice on, captions off: the bubble shows SHOW; the voice says SPEAK ----
  const SPEAK1 = 'This box is for the monthly income.';
  let o = await ask(`[SHOW:Fill this in.] ${SPEAK1} [POINT:${efiling}]`);
  check(o?.bubble?.text === 'Click this' && o.bubble.small === '', `voice on, captions off: an element pointer's bubble is its label (D7): ("${o?.bubble?.text}")`);
  check(o?.marks?.corners === 4 && !o.card, 'the four corner marks are drawn and a single SHOW makes no card');
  check(!hit(o.bubble, o.marks), 'the bubble does not cover the marks');
  await until(async () => (await ttsCount()) >= 1);
  const spoken = (await local('mockTtsLog')).mockTtsLog.at(-1);
  check(spoken === SPEAK1, `the voice (TTS) got SPEAK, not SHOW ("${spoken}")`);

  // ---- captions on: the bubble shows SPEAK, live, even with voice on ----
  await setLocal({ captionsOn: true });
  o = await waitOverlay(portal, (x) => x.bubble?.text === 'Click this');
  check(!!o, 'captions on: an element pointer keeps its label, and no SPEAK text replaces it (D7)');
  await setLocal({ captionsOn: false });
  o = await waitOverlay(portal, (x) => x.bubble?.text === 'Click this');
  check(!!o, 'captions off again: the label stays (D7)');

  // ---- audio failed: SPEAK plus a note ----
  await sw.evaluate((t) => chrome.tabs.sendMessage(t, { type: 'tt:audio-failed' }, { frameId: 0 }), tabId);
  o = await waitOverlay(portal, (x) => x.bubble?.text === 'Click this');
  check(o?.bubble?.text === 'Click this' && /Voice unavailable/.test(o.bubble.small), `audio failed: the label shows, with "${o?.bubble?.small}"`);

  // ---- voice off: SPEAK, and nothing is sent to TTS ----
  await setLocal({ voiceOn: false, captionsOn: true }); // voice-off reply text shows only when the Captions setting is on
  const before = await ttsCount();
  const SPEAK2 = 'Press this link to begin.';
  o = await ask(`[SHOW:Start here.] ${SPEAK2} [POINT:${efiling}]`);
  check(o?.bubble?.text === 'Click this' && o.bubble.small === '', `voice off, captions on: the element label shows (D7) ("${o?.bubble?.text}")`);
  await sleep(800);
  check((await ttsCount()) === before, 'voice off: no text-to-speech request');
  let row = await until(async () => { const r = (await latLog()).at(-1); return r?.ms.ring != null ? r : null; });
  check(row?.noAudio === true && row.ms.audioPlaying == null && row.ms.ring != null, `voice off: latency row has noAudio and a ring time (${JSON.stringify(row?.ms)})`);
  await setLocal({ voiceOn: true, captionsOn: false });
  // ---- card: several SHOW tags + a source ----
  o = await ask(`[VIEW:card][SHOW:What to bring][SHOW:Your MyKad][SHOW:Your old passport][SRC:https://www.imi.gov.my/passport|2025-11-20] You need two documents, and I put them on screen. [POINT:${efiling}]`);
  check(o?.card?.title === 'What to bring' && o.card.items.join('|') === 'Your MyKad|Your old passport', `card shows the title as its big fact and one line per document (${JSON.stringify(o?.card?.items)})`);
  check(o.card.src === 'Source: Passport · 20 Nov 2025' && o.card.href === 'https://www.imi.gov.my/passport' && o.card.goLabel === 'Open the official page', `card names its source and date in a quiet line, and offers the official page as a button (${o.card.src}; ${o.card.goLabel})`);
  const dateWrap = await portal.evaluate(() => { const d = document.getElementById('__tt_overlay').shadowRoot.querySelector('.card .source .nowrap'); return d && { text: d.textContent, ws: getComputedStyle(d).whiteSpace }; });
  check(dateWrap?.text === '20 Nov 2025' && dateWrap.ws === 'nowrap', `the date in the source line cannot wrap (${JSON.stringify(dateWrap)})`);
  check(o.bubble?.text === 'Click this' && o.card.title === 'What to bring', 'an element pointer with [VIEW:card]: the card holds the documents, and the label bubble shows beside the marks (D7)');
  check(!hit(o.card, o.marks) && (!o.bubble || !hit(o.card, o.bubble)), 'the card covers neither the marks nor the bubble');
  check(o.fonts.every((f) => f >= 16), `all overlay text is 16 px or more (${[...new Set(o.fonts)]})`);

  await setLocal({ lang: 'ms' });
  o = await ask(`[SRC:https://www.imi.gov.my/passport|2025-10-05][VIEW:card][SHOW:Bawa bersama][SHOW:MyKad anda] Anda perlukan MyKad. [POINT:${efiling}]`);
  check(o?.card?.src === 'Sumber: Passport · 20 Nov 2025' && o.card.closeLabel === 'Tutup' && o.card.shrinkLabel === 'Kecilkan' && o.card.goLabel === 'Buka laman rasmi', `Malay mode: source line, button and icon labels in Malay, and the date is the source's own, not the model's 5 Okt (${o?.card?.src})`);
  await setLocal({ lang: 'en' });

  o = await ask(`[VIEW:card][SHOW:Limit][SHOW:RM5,000 a day][SHOW:Per day][SRC:page] It is on this page. [POINT:${efiling}]`);
  check(/^Source: This page · \d{1,2} \w{3} \d{4}$/.test(o?.card?.src) && o.card.href === '', `a page source reads "This page" with today's date and no official-page button (${o?.card?.src})`);
  o = await ask(`[SRC:https://evil.example.com/x|2025-01-01][SHOW:Where to ask][SHOW:The agency desk][SHOW:Ask there] Ask there. [POINT:${efiling}]`);
  check(o?.card?.title !== 'Where to ask' && !/evil/.test(o?.card?.href || '') && /^I couldn't find that on the official pages\./.test(o?.bubble?.text), `a source the worker never gave the model is not shown: Tuntun says it couldn't find it (${o?.bubble?.text}); the kept card is still the earlier one (${o?.card?.title})`);
  o = await ask(`[VIEW:card][SHOW:Where to ask][SHOW:The agency desk][SHOW:Ask there][SRC:page] Ask there. [POINT:${efiling}]`);
  check(o?.card?.title === 'Where to ask', 'a new card replaces the kept one');
  await portal.locator('.card .ghost[aria-label="Close"]').click();
  check((await overlay(portal)).card === null, 'the close button hides the card');
  o = await ask(`[VIEW:card][SHOW:What to bring][SHOW:Your MyKad][SHOW:Your old passport][SRC:page] Bring it. [POINT:${efiling}]`);
  await portal.keyboard.press('Escape');
  await sleep(300);
  o = await overlay(portal);
  check(o.card?.title === 'What to bring' && !o.marks && !o.bubble, 'Escape ends the marks and the bubble, and leaves the checklist (the user keeps it while working)');
  await portal.locator('.card .ghost[aria-label="Close"]').click();

  // ---- multi-step card (S13) and a long list (S12) ----
  o = await ask(`[VIEW:card][SHOW:Your steps][SHOW:Open e-Filing][SHOW:Pick Form BE][SHOW:Fill in income][SRC:page] Here they are. [POINT:${efiling}] [STEP:2/3:Pick Form BE]`);
  check(o?.card?.step === 'Step 2 of 3' && o.card.eyebrow.startsWith('Steps') && o.card.items.join('|') === 'Open e-Filing|Pick Form BE|Fill in income' && o.card.done.join() === 'true,false,false', `a multi-step card names the step and ticks the done ones (${o?.card?.step}; ${JSON.stringify(o?.card?.items)}; ${o?.card?.done})`);
  const many = Array.from({ length: 8 }, (_, i) => `[SHOW:Item ${i + 1}]`).join('');
  o = await ask(`[VIEW:card][SHOW:Papers]${many}[SRC:page] Eight things. [POINT:${efiling}]`);
  check(o?.card?.items.length === 6, `a card shows at most 6 items first (${o?.card?.items.length})`);
  await portal.locator('.card .more').click();
  check((await overlay(portal)).card.items.length === 8, '"Show all 8" shows the rest');

  // ---- no pointer: words alone, card still shown ----
  o = await ask('[VIEW:card][SHOW:Steps][SHOW:Open the menu][SHOW:Pick a form][SRC:page] Here are the steps.', { pointed: false });
  check(!o?.marks && o?.card?.items.length === 2 && !o.bubble, `a card reply with no pointer shows the card, no marks and no bubble (${JSON.stringify({ marks: !!o?.marks, items: o?.card?.items.length, bubble: o?.bubble ?? null })})`);

  // ---- L1: latency log of full turns (typed, then spoken) ----
  const QTEXT = 'latency question zxq-' + Date.now();
  const SP3 = 'Press the e-Filing link first.';
  consoleLines.length = 0;
  await ask(`[SHOW:This one.] ${SP3} [POINT:${efiling}]`, { question: QTEXT });
  row = await until(async () => { const r = (await latLog()).at(-1); return r?.ms.audioPlaying != null && r.ms.ring != null ? r : null; }, 8000);
  const stages = ['release', 'reply', 'ttsRequest', 'audioPlaying', 'ring'];
  check(!!row && stages.every((s) => typeof row.ms[s] === 'number'), `typed turn: every stage is logged (${JSON.stringify(row?.ms)})`);
  check(row && row.ms.release === 0 && row.ms.reply <= row.ms.ttsRequest && row.ms.ttsRequest <= row.ms.audioPlaying && row.ms.audioPlaying <= row.ms.ring, 'stages come in order: reply, TTS request, audio playing, then the ring (the buddy lands after the voice starts)');
  check(row?.kind === 'typed' && /^[0-9a-f]{8}$/.test(row.turnId), `the row has a turnId and kind (${row?.kind} ${row?.turnId})`);
  await until(() => consoleLines.length >= 1, 3000);
  check(consoleLines.some((l) => l.includes(row.turnId)), `the service worker prints one [tuntun-latency] line per turn (${consoleLines.length})`);

  await ask(`[SHOW:This one.] ${SP3} [POINT:${efiling}]`, { transcript: 'spoken question zxq-voice' });
  const vrow = await until(async () => { const r = (await latLog()).at(-1); return r?.kind === 'voice' && r.ms.audioPlaying != null && r.ms.ring != null ? r : null; }, 8000);
  check(!!vrow && ['release', 'transcript', 'reply', 'ttsRequest', 'audioPlaying', 'ring'].every((s) => typeof vrow.ms[s] === 'number') && vrow.ms.transcript <= vrow.ms.reply, `spoken turn: transcript is logged before the reply (${JSON.stringify(vrow?.ms)})`);

  const all = JSON.stringify(await latLog()) + consoleLines.join('\n');
  check(!all.includes('zxq') && !all.includes(SP3) && !all.includes('This one'), 'the latency log and its console lines hold no question, transcript or reply text');
  const log = await latLog();
  check(log.length <= 50 && new Set(log.map((r) => r.turnId)).size === log.length, `the log keeps at most 50 turns with unique ids (${log.length})`);
  info(`last rows: ${JSON.stringify(log.slice(-2).map((r) => r.ms))}`);
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();
