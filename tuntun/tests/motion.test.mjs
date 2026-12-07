// Timing and motion test (C2 voice leads, S08 flight, S09 corner marks, S10 fading), mock ILMU. Run from tuntun/: node tests/motion.test.mjs
// A recorder in the page samples the buddy, the thinking pill, the bubble and the marks on every animation frame, so the checks use what the
// user would see. Times come from the service worker's latency log (same clock). Takes about a minute: the marks stay 20 s.
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, askTyped, overlay, waitOverlay, tip, hit, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));

const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const latLog = () => sw.evaluate(async () => (await chrome.storage.session.get('latencyLog')).latencyLog || []);
let prevTurnId = null;
const lastRow = (ok) => until(async () => { const r = (await latLog()).at(-1); return r && r.turnId !== prevTurnId && ok(r) ? r : null; }, 30000);

// One sample per animation frame: when, whether the buddy is in the air and where its tip is, the pill, the bubble's opacity, display and text,
// and whether the corner marks show.
const startTrack = (page) => page.evaluate(() => {
  cancelAnimationFrame(window.__trkRaf);
  const sr = document.getElementById('__tt_overlay').shadowRoot;
  const buddy = sr.querySelector('.buddy'), bub = sr.querySelector('.bubble'), marks = sr.querySelector('.marks'), pill = sr.querySelector('.pill');
  window.__trk = [];
  const f = () => {
    const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(buddy.style.transform), cs = getComputedStyle(bub);
    window.__trk.push({ t: Date.now(), air: !buddy.hidden, x: m ? +m[1] + 13 : null, y: m ? +m[2] + 1 : null, pill: !pill.hidden, bo: +cs.opacity, bshow: !bub.hidden, bt: bub.textContent, marks: !marks.hidden && getComputedStyle(marks).opacity > 0.5 });
    window.__trkRaf = requestAnimationFrame(f);
  };
  f();
});
const samples = (page) => page.evaluate(() => window.__trk);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

try {
  await prepare(sw);
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  await portal.goto(origin + '/index.html');
  await portal.bringToFront();
  const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);
  const efiling = (await until(() => sw.evaluate((t) => self.tt.getMap(t), tabId))).text.split('\n').find((l) => / link "Perkhidmatan e-Filing"/.test(l)).split(' ')[0];
  const ask = async (text, { tag = 'Here it is.' } = {}) => {
    prevTurnId = (await latLog()).at(-1)?.turnId ?? null;
    await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:${tag}] This is the e-Filing link. [POINT:${efiling}]`] });
    await askTyped(portal, sw, origin, text);
  };

  // ---- S01: at rest only the dock is on the page ----
  await sleep(600);
  let o = await overlay(portal);
  check(o.visible.join() === 'dockzone', `S01: at rest the dock is the only thing on the page (${o.visible})`);
  check(near(o.dock.w, 28, 1) && near(o.dock.h, 64, 1) && near(o.dock.l, 0, 1) && near((o.dock.t + o.dock.b) / 2, 360, 2), `S01: the dock is 28x64 at rest, on the left edge, at mid-height (${Math.round(o.dock.w)}x${Math.round(o.dock.h)} at ${Math.round(o.dock.l)},${Math.round(o.dock.t)})`);
  check(!o.buddy.on && !o.marks && !o.bubble, 'S01: no buddy, marks, bar, pill or bubble at rest');

  // ---- S02: hover shows Speak and Type after 120 ms, and keeps them 400 ms after the pointer leaves ----
  await portal.mouse.move(20, 360);
  await sleep(50);
  check(!(await overlay(portal)).dock.open, 'S02: the circles are not out yet 50 ms after the pointer arrives (120 ms delay)');
  await sleep(300);
  o = await overlay(portal);
  check(o.dock.open && o.dock.opts.map((x) => x.text).join() === 'Speak,Type' && o.dock.opts.every((x) => x.w > 80 && x.h >= 44), `S02: after 120 ms Speak and Type are out, with visible labels (${o.dock.opts.map((x) => x.text)})`);
  check(near(o.dock.w, 40, 1), `S01: the dock widens to 40 px on hover (${Math.round(o.dock.w)})`);
  check(o.dock.opts[0].t < o.dock.t + o.dock.h / 2 && o.dock.opts[1].t > o.dock.t + o.dock.h / 2 - 20, 'S02: Speak sits above the dock\'s centre line, Type below it');
  await portal.mouse.move(700, 300);
  await sleep(200);
  check((await overlay(portal)).dock.open, 'S02: they stay out 200 ms after the pointer leaves');
  await sleep(500);
  check(!(await overlay(portal)).dock.open, 'S02: and are gone 700 ms after it left');

  // ---- C2: voice leads; the buddy flies out of the pill when the audio starts playing ----
  await setLocal({ mockTtsDelayMs: 800 });
  await startTrack(portal);
  await ask('where is e-filing');
  let row = await lastRow((r) => r.ms.ring != null && r.ms.audioPlaying != null);
  const at = (stage) => row.t0 + row.ms[stage];
  await until(async () => (await samples(portal)).some((s) => s.marks), 3000); // the frame that shows the marks may still be on its way
  await sleep(150);
  const s1 = await samples(portal);
  check(row.ms.audioPlaying - row.ms.reply >= 750, `the mock TTS held the audio back (reply at ${row.ms.reply} ms, playing at ${row.ms.audioPlaying} ms)`);
  const early = s1.find((s) => s.t < at('audioPlaying') - 40 && (s.marks || s.air || /Click this/.test(s.bt)));
  check(!early, `before the audio plays: no marks, no buddy in the air, no answer text (${early ? JSON.stringify(early) : ''})`);
  check(s1.some((s) => s.pill && s.t < at('audioPlaying') - 40), 'before the audio plays the thinking pill is up');
  const flying = s1.filter((s) => s.air);
  const lag = flying.length ? flying[0].t - at('audioPlaying') : null;
  check(lag != null && lag >= -40 && lag <= 50, `S08: the flight starts within 50 ms of the audio 'playing' event (${lag} ms)`);
  const landMs = row.ms.ring - row.ms.audioPlaying;
  check(landMs >= 560 && landMs <= 680, `S09: the marks appear 600 ms (+-80) after the audio starts (${landMs} ms)`);
  check(flying.length >= 20, `S08: the flight is drawn over many frames (${flying.length})`);
  info(`flight: from (${flying[0]?.x.toFixed(0)}, ${flying[0]?.y.toFixed(0)}) to (${flying.at(-1)?.x.toFixed(0)}, ${flying.at(-1)?.y.toFixed(0)})`);
  check(flying[0] && flying[0].y < 120 && flying[0].x > 400 && flying[0].x < 900, 'S08: the buddy starts at the thinking pill (top centre)');
  const lastAir = s1.filter((s) => s.air).at(-1), firstMarks = s1.find((s) => s.marks);
  check(!s1.some((s) => s.air && s.t > firstMarks.t + 40), 'S09: the arrow is gone once the marks show (it exists only in flight)');
  check(s1.filter((s) => s.t > at('audioPlaying') - 40 && s.pill).every((s) => s.t < at('audioPlaying') + 250), 'the pill leaves with the buddy (within 250 ms)');
  o = await overlay(portal);
  check(!o.buddy.on && o.marks.corners === 4, `S09: four corner marks and no arrow at the target (${o.marks?.corners} corners)`);
  const arms = await portal.evaluate(() => [...document.getElementById('__tt_overlay').shadowRoot.querySelectorAll('.corner')].map((c) => parseFloat(c.style.width) * 16 / 20));
  check(arms.length === 4 && arms.every((a) => a >= 11.9 && a <= 16.1), `M3: every corner mark has an arm of 12-16 px, even on a short link (${arms.map((a) => a.toFixed(1))})`);
  const link = await portal.evaluate(() => { const r = document.getElementById('efiling').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  await sleep(350); // the marks close in for 250 ms
  o = await overlay(portal);
  check(near(o.marks.l, link.l - 6, 2) && near(o.marks.t, link.t - 6, 2) && near(o.marks.r, link.r + 6, 2) && near(o.marks.b, link.b + 6, 2), `S09: the marks sit 6 px outside the target (${Math.round(o.marks.l - link.l)}, ${Math.round(o.marks.t - link.t)})`);
  check(o.bubble && o.bubble.text === 'Click this' && o.bubble.opacity === 1, 'S09: the label bubble is fully visible once the buddy has landed (D7: an element pointer shows its label)');
  const shown = s1.find((s) => /Click this/.test(s.bt)), marksOn = s1.find((s) => s.marks);
  check(shown && marksOn && Math.abs(shown.t - marksOn.t) <= 60, `S09: the bubble appears on landing, with the marks (${shown && marksOn ? shown.t - marksOn.t : '?'} ms apart)`);
  // The target is in the top bar: the bubble must not cover the marks, the next menu links, or any other control.
  const nav = await portal.evaluate(() => [...document.querySelectorAll('nav a')].map((a) => { const r = a.getBoundingClientRect(); return { text: a.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
  const hidden = nav.filter((a) => hit(o.bubble, a)).map((a) => a.text);
  check(hidden.length === 0 && !hit(o.bubble, { l: o.marks.l - 8, t: o.marks.t - 8, r: o.marks.r + 8, b: o.marks.b + 8 }), `S09: the bubble covers no menu link and stays 8 px off the marks (covers: ${hidden.join(', ') || 'none'}; side ${o.bubble.side})`);
  const b0 = o.bubble.l;
  await sleep(1200);
  o = await overlay(portal);
  check(o.bubble && o.bubble.l === b0, 'the bubble does not move while the speech plays');

  // ---- S10: the bubble fades 4 s after the speech ends; the marks stay 20 s; then only the dock is left ----
  await until(async () => { const r = (await latLog()).at(-1); return r?.ms.audioEnded != null ? r : null; }, 8000);
  row = (await latLog()).at(-1);
  // The fade runs 4 s from the end of the speech, or from the moment the bubble shows if the speech ended during the flight.
  const endedAt = Math.max(at('audioEnded'), s1.find((s) => s.bshow)?.t ?? 0);
  const gone = await until(async () => ((await samples(portal)).find((s) => s.t > endedAt && (!s.bshow || s.bo <= 0.02)) ?? null), 12000);
  const fadeMs = gone ? gone.t - endedAt : null;
  check(fadeMs != null && fadeMs >= 3950 && fadeMs <= 4600, `S10: the bubble is gone 4.0-4.5 s after the speech ends (${fadeMs} ms)`);
  const startFade = (await samples(portal)).find((s) => s.t > endedAt + 3000 && s.bshow && s.bo < 0.98);
  check(startFade && startFade.t - endedAt >= 3900 && startFade.t - endedAt <= 4250, `S10: the fade starts 4 s after the speech ends (${startFade ? startFade.t - endedAt : '?'} ms)`);
  check(gone?.marks === true, 'S10: the marks are still there when the bubble has gone');
  const marksGone = await until(async () => ((await samples(portal)).find((s) => s.t > at('ring') + 1000 && !s.marks) ?? null), 25000);
  const marksMs = marksGone ? marksGone.t - at('ring') : null;
  check(marksMs != null && marksMs >= 19950 && marksMs <= 20700, `S10: the marks go 20 s after they appeared (${marksMs} ms)`);
  o = await overlay(portal);
  check(o.visible.join() === 'dockzone', `S10: back to rest, only the dock is left (${o.visible})`);

  // ---- C2: audio late: the flight starts at 1.2 s anyway ----
  await setLocal({ mockTtsDelayMs: 3000 });
  await startTrack(portal);
  await ask('where is e-filing, slowly');
  row = await lastRow((r) => r.ms.ring != null && r.ms.audioPlaying != null);
  const replyAt = row.t0 + row.ms.reply;
  await until(async () => (await samples(portal)).some((s) => s.marks), 3000);
  await sleep(150);
  const s2 = await samples(portal);
  const air2 = s2.find((s) => s.air), marks2 = s2.find((s) => s.marks), text2 = s2.find((s) => /Click this/.test(s.bt));
  check(air2 && air2.t - replyAt >= 1100 && air2.t - replyAt <= 1350, `audio 3 s late: the buddy takes off 1.2 s after the reply (${air2 ? air2.t - replyAt : '?'} ms)`);
  check(marks2 && marks2.t - replyAt >= 1700 && marks2.t - replyAt <= 1950, `audio 3 s late: the marks are there 1.8 s (+-100 ms) after the reply (${marks2 ? marks2.t - replyAt : '?'} ms)`);
  check(text2 && marks2 && Math.abs(text2.t - marks2.t) <= 100, `audio 3 s late: the bubble shows with the marks (${text2 && marks2 ? text2.t - marks2.t : '?'} ms apart)`);
  check(row.ms.audioPlaying - row.ms.reply >= 2900, `the audio really was late (${row.ms.audioPlaying - row.ms.reply} ms after the reply)`);
  const airCount = s2.filter((s) => s.air).length;
  const secondFlight = marks2 && s2.some((s) => s.air && s.t > marks2.t + 40);
  check(airCount >= 20 && !secondFlight, `audio 3 s late: one flight, no second flight when the audio does start (${airCount} frames)`);
  await sleep(Math.max(0, replyAt + 6000 - Date.now()));
  o = await overlay(portal);
  check(o.bubble?.text === 'Click this' && o.bubble.opacity > 0.9, 'a late start of the audio cancels the early fade: the bubble is still up at 6 s');
  await portal.keyboard.press('Escape');
  await sleep(300);
  check((await overlay(portal)).visible.join() === 'dockzone', 'Esc ends the bubble and the marks: only the dock is left');
  await setLocal({ mockTtsDelayMs: 0 });

  // ---- voice off: no audio to wait for: the flight starts at once; the bubble fades 4 s after it is shown ----
  await setLocal({ voiceOn: false, captionsOn: true }); // voice-off reply text shows only when the Captions setting is on
  await startTrack(portal);
  await ask('where is e-filing, silently');
  await waitOverlay(portal, (x) => x.marks);
  const s3 = await until(async () => { const s = await samples(portal); const t0 = s.find((y) => /Click this/.test(y.bt))?.t; return t0 && s.some((x) => x.t > t0 + 1000 && (!x.bshow || x.bo <= 0.02)) ? s : null; }, 9000);
  const t0v = s3?.find((x) => /Click this/.test(x.bt))?.t;
  const t1v = s3?.find((x) => x.t > (t0v ?? Infinity) + 1000 && (!x.bshow || x.bo <= 0.02))?.t;
  check(t0v && t1v && t1v - t0v >= 3950 && t1v - t0v <= 4700, `voice off: the bubble fades 4 s after the text was shown (${t1v && t0v ? t1v - t0v : '?'} ms)`);
  const air3 = s3?.find((x) => x.air), marks3 = s3?.find((x) => x.marks);
  check(air3 && marks3 && marks3.t - air3.t >= 540 && marks3.t - air3.t <= 700, `voice off: the flight takes 600 ms (${air3 && marks3 ? marks3.t - air3.t : '?'} ms)`);
  await setLocal({ voiceOn: true, captionsOn: false });
  await portal.keyboard.press('Escape');

  // ---- S03 (typing): the dock stays; the marks stay; clicking or focusing the target ends the marks ----
  await sw.evaluate(() => self.tt.reset()); // no guide session: a new page must not start an automatic turn
  await portal.goto(origin + '/borang.html');
  await portal.bringToFront();
  const tab2 = await tabIdOf();
  const pend = (await until(() => sw.evaluate((t) => self.tt.getMap(t), tab2))).text.split('\n').find((l) => / textbox "Pendapatan Bercukai \(RM\)"/.test(l)).split(' ')[0];
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:Fill this.] The income box. [POINT:${pend}]`] });
  await askTyped(portal, sw, origin, 'income?');
  o = await waitOverlay(portal, (x) => x.marks && x.bubble?.text === 'Type here');
  await sleep(350);
  o = await overlay(portal);
  const fieldBox = await portal.evaluate(() => { const r = document.getElementById('pendapatan').getBoundingClientRect(), l = document.createRange(); l.selectNodeContents(document.querySelector('label[for=pendapatan]')); const lr = l.getBoundingClientRect(); return { l: Math.min(r.left, lr.left), t: Math.min(r.top, lr.top), r: Math.max(r.right, lr.right), b: Math.max(r.bottom, lr.bottom) }; });
  check(near(o.marks.l, fieldBox.l - 6, 3) && near(o.marks.t, fieldBox.t - 6, 3) && near(o.marks.r, fieldBox.r + 6, 3) && near(o.marks.b, fieldBox.b + 6, 3), `S09: on a field the marks take in its label's text and the box (marks right ${Math.round(o.marks.r)}, field right ${Math.round(fieldBox.r)})`);
  // m4: the bubble must not cover any form control or label near the target.
  const controls = await portal.evaluate(() => [...document.querySelectorAll('input,select,textarea,button,label,a[href]')].filter((e) => e.id !== 'pendapatan' && !e.matches('label[for=pendapatan]')).map((e) => { const r = e.getBoundingClientRect(); return { what: e.tagName + (e.id ? '#' + e.id : ''), l: r.left, t: r.top, r: r.right, b: r.bottom }; }).filter((r) => r.r > r.l));
  const covered = controls.filter((c) => hit(o.bubble, c)).map((c) => c.what);
  check(covered.length === 0, `m4: the bubble covers no form control, label or link of the page (${covered.join(', ') || 'none'}; side ${o.bubble.side})`);
  await portal.focus('#ic');
  await portal.keyboard.type('1');
  await sleep(300);
  o = await overlay(portal);
  check(o.visible.includes('dockzone') && o.dock.shown && !!o.marks, 'typing in a page field: the dock and the marks stay (the dock sits in the margin)');
  await portal.focus('#pendapatan');
  check(!!(await until(async () => !(await overlay(portal)).marks, 1500)), 'focusing the target ends the marks');
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:Fill this.] The income box. [POINT:${pend}]`] });
  await askTyped(portal, sw, origin, 'income again?');
  await waitOverlay(portal, (x) => x.marks);
  await portal.click('#pendapatan');
  check(!!(await until(async () => !(await overlay(portal)).marks, 1500)), 'clicking the target ends the marks');
  await portal.keyboard.press('Escape');

  // ---- S26: reduced motion ----
  await portal.emulateMedia({ reducedMotion: 'reduce' });
  await sw.evaluate(() => self.tt.reset());
  await portal.goto(origin + '/index.html');
  await portal.bringToFront();
  const tab3 = await tabIdOf();
  const ef2 = (await until(() => sw.evaluate((t) => self.tt.getMap(t), tab3))).text.split('\n').find((l) => / link "Perkhidmatan e-Filing"/.test(l)).split(' ')[0];
  await sleep(300);
  await startTrack(portal);
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:Here it is.] This is the link. [POINT:${ef2}]`] });
  await askTyped(portal, sw, origin, 'reduced motion please');
  await waitOverlay(portal, (x) => x.marks && x.bubble?.text === 'Click this');
  const s4 = await samples(portal);
  check(!s4.some((s) => s.air), 'S26: the buddy never flies: the marks fade in at the target');
  const longest = await portal.evaluate(() => {
    const sr = document.getElementById('__tt_overlay').shadowRoot, ms = (v) => Math.max(...String(v).split(',').map((x) => (x.includes('ms') ? parseFloat(x) : parseFloat(x) * 1000) || 0));
    return Math.max(0, ...[...sr.querySelectorAll('*')].flatMap((e) => { const c = getComputedStyle(e); return [ms(c.transitionDuration), ms(c.animationDuration) * (c.animationName === 'none' ? 0 : 1)]; }));
  });
  check(longest <= 150, `S26: no CSS transition or animation longer than 150 ms (longest ${longest} ms)`);
  await portal.emulateMedia({ reducedMotion: 'no-preference' });
  await portal.keyboard.press('Escape');

  // ---- A13: no glow, gradient or filter anywhere in the overlay. Every shadow is neutral ink (rgba(20,20,19,a), a <= 0.12) with a y-offset;
  // blur <= 12 px, and <= 24 px on the card only (--tt-shadow-card). The card is checked like everything else, with its own limit. ----
  const looks = await portal.evaluate(() => {
    const sr = document.getElementById('__tt_overlay').shadowRoot, bad = [];
    for (const e of sr.querySelectorAll('*')) {
      const c = getComputedStyle(e), limit = e.matches('.card') ? 24 : 12;
      if (c.boxShadow !== 'none') {
        for (const part of c.boxShadow.split(/,(?![^(]*\))/)) {
          const m = part.trim().match(/^rgba?\(([^)]*)\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/);
          const [r, g, b, a = 1] = m ? m[1].split(',').map(Number) : [];
          if (!m || r !== 20 || g !== 20 || b !== 19 || a > 0.12 || +m[3] <= 0 || +m[4] > limit) bad.push(`${e.className || e.tagName}: ${part.trim()} (blur limit ${limit})`);
        }
      }
      if ((c.filter !== 'none' && c.filter) || /gradient/.test(c.backgroundImage)) bad.push(`${e.className || e.tagName}: ${c.filter} ${c.backgroundImage}`);
    }
    return bad;
  });
  check(looks.length === 0, `A13: every shadow is ink at alpha 0.12 or less with a y-offset, blur 12 px (24 px on the card), and no filter or gradient (${looks.slice(0, 2).join(' | ')})`);

  // ---- "Side button" off: no dock at rest, but an ask still shows its marks and bubble ----
  await setLocal({ buddyOn: false });
  await sw.evaluate(() => self.tt.reset());
  await portal.goto(origin + '/index.html');
  await portal.bringToFront();
  await sleep(700);
  const idle = await overlay(portal);
  check(idle.visible.length === 0 && !idle.dock.shown, `side button off: nothing at all at rest (${idle.visible})`);
  const tab4 = await tabIdOf();
  const ef3 = (await until(() => sw.evaluate((t) => self.tt.getMap(t), tab4))).text.split('\n').find((l) => / link "Perkhidmatan e-Filing"/.test(l)).split(' ')[0];
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:Here it is.] This is the link. [POINT:${ef3}]`] });
  await setLocal({ mockIndex: 0 });
  await sw.evaluate(async ([t]) => self.tt.turn({ question: 'side button off ask', tabId: t }), [tab4]);
  o = await waitOverlay(portal, (x) => x.marks && x.bubble?.text === 'Click this');
  check(!!o, 'side button off: an ask (Alt+T) still shows the marks and the bubble');
  await setLocal({ buddyOn: true });

  // ---- the overlay exists only on supported hosts ----
  const other = await context.newPage();
  await other.goto(`http://localhost:${new URL(origin).port}/index.html`);
  await sleep(800);
  check((await other.evaluate(() => document.getElementById('__tt_overlay'))) === null, 'no dock and nothing else on a host that is not *.gov.my (localhost fixture)');
  async function tabIdOf() { return sw.evaluate(async (o2) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o2) && !t.url.includes('localhost'))?.id, origin); }
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();
