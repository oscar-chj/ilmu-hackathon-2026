// Timing and motion test (C2 voice leads, C4 buddy motion), mock ILMU. Run from tuntun/: node tests/motion.test.mjs
// A recorder in the page samples the buddy, the bubble and the ring on every animation frame, so the checks use what the user
// would see. Times come from the service worker's latency log (same clock). Takes about a minute: the ring stays 20 s.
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
const local = (k) => sw.evaluate((x) => chrome.storage.local.get(x), k);
const latLog = () => sw.evaluate(async () => (await chrome.storage.session.get('latencyLog')).latencyLog || []);
const lastRow = (ok) => until(async () => { const r = (await latLog()).at(-1); return r && ok(r) ? r : null; }, 30000);

// One sample per animation frame: when, where the buddy's tip is, the bubble's opacity, display and text, and whether the ring shows.
const startTrack = (page) => page.evaluate(() => {
  const sr = document.getElementById('__tt_overlay').shadowRoot;
  const buddy = sr.querySelector('.buddy'), bub = sr.querySelector('.bubble'), ring = sr.querySelector('.ring');
  window.__trk = [];
  const f = () => {
    const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(buddy.style.transform), cs = getComputedStyle(bub);
    window.__trk.push({ t: Date.now(), x: m ? +m[1] + 13 : null, y: m ? +m[2] + 1 : null, bo: +cs.opacity, bshow: cs.display !== 'none', bt: bub.textContent, ring: !ring.hidden && getComputedStyle(ring).display !== 'none', bu: +getComputedStyle(buddy).opacity });
    requestAnimationFrame(f);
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
    await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:${tag}] This is the e-Filing link. [POINT:${efiling}]`] });
    await askTyped(portal, sw, origin, text);
  };

  // ---- S01: first appearance, S02: spring follow ----
  await sleep(600);
  let o = await overlay(portal);
  let p = tip(o);
  check(o.buddy.on && near(p.x, 1280 - 110, 1.5) && near(p.y, 720 - 130, 1.5), `S01: with no pointer movement the buddy rests at the bottom-right, (vw-110, vh-130) (${p.x}, ${p.y})`);
  check(o.fab.shown && near(o.fab.r, 1280 - 24, 1) && near(o.fab.b, 720 - 24, 1) && near(o.fab.w, 56, 1), `S16: the floating button is 56 px, 24 px from the corner (${Math.round(o.fab.w)} px, right ${Math.round(1280 - o.fab.r)}, bottom ${Math.round(720 - o.fab.b)})`);
  await startTrack(portal);
  await portal.mouse.move(400, 300);
  await sleep(900);
  p = tip(await overlay(portal));
  const trk = await samples(portal);
  check(near(p.x, 422, 1) && near(p.y, 322, 1), `S02: the buddy settles at the pointer + (22, 22) (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
  check(trk.every((s) => s.x >= 421.4 && s.y >= 321.4), `S02: the spring does not overshoot (min x ${Math.min(...trk.map((s) => s.x)).toFixed(1)}, min y ${Math.min(...trk.map((s) => s.y)).toFixed(1)})`);
  const rot = await portal.evaluate(() => { const m = new DOMMatrix(getComputedStyle(document.getElementById('__tt_overlay').shadowRoot.querySelector('.buddy')).transform); return Math.atan2(m.b, m.a) * 180 / Math.PI; });
  check(near(rot, -30, 2), `S02: at rest the buddy's computed rotation is -30 deg, tip up-left (${rot.toFixed(1)} deg)`);
  const mid = trk.filter((s) => s.x > 430);
  check(mid.length >= 6, `S02: it glides rather than jumps (${mid.length} frames on the way)`);

  // ---- C2: voice leads, the buddy flies when the audio starts playing ----
  await setLocal({ mockTtsDelayMs: 800 });
  await startTrack(portal);
  await ask('where is e-filing');
  let row = await lastRow((r) => r.ms.ring != null && r.ms.audioPlaying != null);
  const at = (stage) => row.t0 + row.ms[stage];
  const s1 = await samples(portal);
  const moved = s1.find((s) => s.t >= at('audioPlaying') - 40 && Math.hypot(s.x - 422, s.y - 322) > 1); // smoothstep starts slowly: 1 px is the first visible movement
  const flightLag = moved ? moved.t - at('audioPlaying') : null;
  check(row.ms.audioPlaying - row.ms.reply >= 750, `the mock TTS held the audio back (reply at ${row.ms.reply} ms, playing at ${row.ms.audioPlaying} ms)`);
  const early = s1.find((s) => s.t < at('audioPlaying') - 40 && (s.ring || /Here it is/.test(s.bt) || Math.hypot(s.x - 422, s.y - 322) > 3));
  check(!early, `before the audio plays: no ring, no answer text, and the buddy has not left the pointer (${early ? JSON.stringify(early) : ''})`);
  const shownAt = s1.find((s) => /Here it is/.test(s.bt));
  const goLag = shownAt ? shownAt.t - at('audioPlaying') : null;
  check(goLag != null && goLag >= -40 && goLag <= 50, `the page starts the answer (flight and text) within 50 ms of the audio 'playing' event (${goLag} ms)`);
  check(flightLag != null && flightLag >= -40 && flightLag <= 90, `the buddy has visibly moved 1 px within 90 ms of it (smoothstep starts slowly) (${flightLag} ms)`);
  check(shownAt && moved && shownAt.t <= moved.t + 20 && moved.t - shownAt.t <= 120, `the answer text appears as the flight starts, a frame or two before the first visible movement (${shownAt && moved ? moved.t - shownAt.t : '?'} ms)`);
  const landMs = row.ms.ring - row.ms.audioPlaying;
  check(landMs >= 560 && landMs <= 680, `the ring appears 600 ms (+-80) after the audio starts (${landMs} ms)`);
  const arc = s1.filter((s) => s.t >= at('audioPlaying') && s.t <= at('ring')).map((s) => s.y);
  info(`flight: ${arc.length} frames, y from ${Math.max(...arc).toFixed(0)} to ${Math.min(...arc).toFixed(0)}`);
  check(arc.length >= 20, `the flight is drawn over many frames (${arc.length})`);
  o = await overlay(portal);
  p = tip(o);
  check(o.ring && near(p.x, o.ring.r + 6, 3) && near(p.y, o.ring.b + 6, 3), `S09: the buddy rests 6 px outside the ring's bottom-right corner (tip ${p.x.toFixed(1)}, ${p.y.toFixed(1)}; corner ${o.ring.r.toFixed(1)}, ${o.ring.b.toFixed(1)})`);
  check(o.bubble && o.bubble.text === 'Here it is.' && o.bubble.opacity === 1, 'S09: the bubble stays still and fully visible once the buddy has landed');
  // The target is in the top bar: the bubble goes below it, so it hides neither the ring nor the next menu links (S09).
  const nav = await portal.evaluate(() => [...document.querySelectorAll('nav a')].map((a) => { const r = a.getBoundingClientRect(); return { text: a.textContent, l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
  const hidden = nav.filter((a) => hit(o.bubble, a)).map((a) => a.text);
  check(hidden.length === 0 && o.bubble.t > o.ring.b, `S09: the bubble sits below the top bar and covers no menu link (covers: ${hidden.join(', ') || 'none'}; bubble top ${Math.round(o.bubble.t)}, ring bottom ${Math.round(o.ring.b)})`);
  const b0 = o.bubble.l;
  await sleep(1500);
  o = await overlay(portal);
  check(o.bubble && o.bubble.l === b0, 'the bubble does not move while the speech plays');

  // ---- S10: the bubble fades 4 s after the speech ends; the ring stays 20 s ----
  await until(async () => { const r = (await latLog()).at(-1); return r?.ms.audioEnded != null ? r : null; }, 8000);
  row = (await latLog()).at(-1);
  const endedAt = at('audioEnded');
  const gone = await until(async () => ((await samples(portal)).find((s) => s.t > endedAt && (!s.bshow || s.bo <= 0.02)) ?? null), 12000);
  const fadeMs = gone ? gone.t - endedAt : null;
  check(fadeMs != null && fadeMs >= 3950 && fadeMs <= 4600, `S10: the bubble is gone 4.0-4.5 s after the speech ends (${fadeMs} ms)`);
  const startFade = (await samples(portal)).find((s) => s.t > endedAt && s.bshow && s.bo < 0.98);
  check(startFade && startFade.t - endedAt >= 3900 && startFade.t - endedAt <= 4250, `S10: the fade starts 4 s after the speech ends (${startFade ? startFade.t - endedAt : '?'} ms)`);
  check(gone?.ring === true, 'S10: the ring is still there when the bubble has gone');
  const ringGone = await until(async () => ((await samples(portal)).find((s) => s.t > at('ring') + 1000 && !s.ring) ?? null), 25000);
  const ringMs = ringGone ? ringGone.t - at('ring') : null;
  check(ringMs != null && ringMs >= 19950 && ringMs <= 20700, `S10: the ring goes 20 s after it appeared (${ringMs} ms)`);
  const buddyAfter = tip(await overlay(portal));
  check(near(buddyAfter.x, p.x, 3) && near(buddyAfter.y, p.y, 3), 'the buddy waits at the target until the pointer moves');

  // ---- C4: the buddy returns when the pointer moves more than 48 px ----
  await setLocal({ mockTtsDelayMs: 0 });
  await ask('where is e-filing again');
  await waitOverlay(portal, (x) => x.ring && x.bubble?.text === 'Here it is.');
  const landed = tip(await overlay(portal));
  await portal.mouse.move(420, 320, { steps: 3 }); // 28 px
  await sleep(500);
  const still = tip(await overlay(portal));
  check(near(still.x, landed.x, 2) && near(still.y, landed.y, 2), `a small pointer move (under 48 px) does not call the buddy back (landed ${landed.x.toFixed(1)}, ${landed.y.toFixed(1)}; after ${still.x.toFixed(1)}, ${still.y.toFixed(1)})`);
  await portal.mouse.move(520, 380, { steps: 4 });
  await sleep(1000);
  const back = tip(await overlay(portal));
  check(near(back.x, 542, 1.5) && near(back.y, 402, 1.5), `a pointer move over 48 px sends the buddy back to the pointer (${back.x.toFixed(1)}, ${back.y.toFixed(1)})`);
  await portal.keyboard.press('Escape');

  // ---- C2: audio late: the answer shows at 1.2 s anyway ----
  await setLocal({ mockTtsDelayMs: 3000 });
  await startTrack(portal);
  await ask('where is e-filing, slowly');
  row = await lastRow((r) => r.ms.ring != null && r.ms.audioPlaying != null);
  const replyAt = row.t0 + row.ms.reply;
  const s2 = await samples(portal);
  const textAt = s2.find((s) => /Here it is/.test(s.bt));
  const ringAt = s2.find((s) => s.ring);
  check(textAt && textAt.t - replyAt >= 1100 && textAt.t - replyAt <= 1400, `audio 3 s late: the text shows 1.2 s after the reply (${textAt ? textAt.t - replyAt : '?'} ms)`);
  check(ringAt && ringAt.t - replyAt >= 1100 && ringAt.t - replyAt <= 1300, `audio 3 s late: the ring is there 1.2 s (+-100 ms) after the reply, not after the landing (${ringAt ? ringAt.t - replyAt : '?'} ms)`);
  const rest = s2.at(-1);
  const landedAt = s2.find((s) => s.t > replyAt && Math.hypot(s.x - rest.x, s.y - rest.y) < 1.5 && s.t - replyAt > 1000);
  check(landedAt && landedAt.t - replyAt >= 1700 && landedAt.t - replyAt <= 1900, `audio 3 s late: the buddy is at the target 1.8 s (+-100 ms) after the reply (${landedAt ? landedAt.t - replyAt : '?'} ms)`);
  check(textAt && ringAt && Math.abs(textAt.t - ringAt.t) <= 100, `audio 3 s late: text and ring show together (${textAt && ringAt ? ringAt.t - textAt.t : '?'} ms apart)`);
  check(row.ms.audioPlaying - row.ms.reply >= 2900, `the audio really was late (${row.ms.audioPlaying - row.ms.reply} ms after the reply)`);
  await sleep(Math.max(0, replyAt + 6000 - Date.now()));
  o = await overlay(portal);
  check(o.bubble?.text === 'Here it is.' && o.bubble.opacity > 0.9, 'a late start of the audio cancels the early fade: the bubble is still up at 6 s');
  await portal.keyboard.press('Escape');
  await setLocal({ mockTtsDelayMs: 0 });

  // ---- voice off: the bubble fades 4 s after the text is shown ----
  await setLocal({ voiceOn: false });
  await startTrack(portal);
  await ask('where is e-filing, silently');
  await waitOverlay(portal, (x) => x.ring);
  const s3 = await until(async () => { const s = await samples(portal); return s.some((x) => /This is the e-Filing link/.test(x.bt)) && s.some((x) => x.t > s.find((y) => /This is the e-Filing link/.test(y.bt)).t + 1000 && (!x.bshow || x.bo <= 0.02)) ? s : null; }, 9000);
  const t0v = s3?.find((x) => /This is the e-Filing link/.test(x.bt))?.t;
  const t1v = s3?.find((x) => x.t > (t0v ?? Infinity) + 1000 && (!x.bshow || x.bo <= 0.02))?.t;
  check(t0v && t1v && t1v - t0v >= 3950 && t1v - t0v <= 4700, `voice off: the bubble fades 4 s after the text was shown (${t1v && t0v ? t1v - t0v : '?'} ms)`);
  await setLocal({ voiceOn: true });
  await portal.keyboard.press('Escape');

  // ---- S03: typing in a field, click and focus on the target ----
  await sw.evaluate(() => self.tt.reset()); // no guide session: a new page must not start an automatic turn
  await portal.goto(origin + '/borang.html');
  await portal.bringToFront();
  const tab2 = await tabIdOf();
  const pend = (await until(() => sw.evaluate((t) => self.tt.getMap(t), tab2))).text.split('\n').find((l) => / textbox "Pendapatan Bercukai \(RM\)"/.test(l)).split(' ')[0];
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:Fill this.] The income box. [POINT:${pend}]`] });
  await askTyped(portal, sw, origin, 'income?');
  o = await waitOverlay(portal, (x) => x.ring && x.bubble?.text === 'Fill this.');
  await portal.focus('#ic');
  await startTrack(portal);
  await portal.evaluate(() => addEventListener('keydown', () => { window.__kd ??= Date.now(); }, true));
  await portal.keyboard.type('1');
  const t0 = await portal.evaluate(() => window.__kd);
  const dim = await until(async () => { const x = await overlay(portal); return x.buddy.opacity <= 0.02 ? x : null; }, 600);
  const gone0 = (await samples(portal)).find((x) => x.t >= t0 && x.bu <= 0.02);
  const fadeIn = gone0 ? gone0.t - t0 : null; // from the key press to the first frame with the buddy invisible
  info(`typing: ${JSON.stringify(dim && { b: dim.buddy.opacity, fab: dim.fab.opacity, bub: dim.bubble, ring: !!dim.ring })}`);
  check(dim && fadeIn != null && fadeIn <= 200 && dim.fab.opacity <= 0.02 && dim.bubble.opacity <= 0.02 && !!dim.ring, `S03: typing in a field fades the buddy, bubble and button out within 200 ms and keeps the ring (${fadeIn} ms)`);
  const back2 = await until(async () => { const x = await overlay(portal); return x.buddy.opacity >= 0.98 ? x : null; }, 4000);
  const lastKey = await portal.evaluate(() => window.__kd);
  const backMs = back2 ? Date.now() - lastKey : null;
  check(backMs != null && backMs >= 1500 && backMs <= 2300, `S03: they return 1.5 s after the last key (${backMs} ms)`);
  await portal.focus('#pendapatan');
  check(!!(await until(async () => !(await overlay(portal)).ring, 1500)), 'focusing the target ends the ring');
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:Fill this.] The income box. [POINT:${pend}]`] });
  await askTyped(portal, sw, origin, 'income again?');
  await waitOverlay(portal, (x) => x.ring);
  await portal.click('#pendapatan');
  check(!!(await until(async () => !(await overlay(portal)).ring, 1500)), 'clicking the target ends the ring');

  // ---- S26: reduced motion ----
  await portal.emulateMedia({ reducedMotion: 'reduce' });
  await sw.evaluate(() => self.tt.reset());
  await portal.goto(origin + '/index.html');
  await portal.bringToFront();
  const tab3 = await tabIdOf();
  const ef2 = (await until(() => sw.evaluate((t) => self.tt.getMap(t), tab3))).text.split('\n').find((l) => / link "Perkhidmatan e-Filing"/.test(l)).split(' ')[0];
  await portal.mouse.move(300, 250);
  await sleep(300);
  await startTrack(portal);
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:Here it is.] This is the link. [POINT:${ef2}]`] });
  await askTyped(portal, sw, origin, 'reduced motion please');
  await waitOverlay(portal, (x) => x.ring && x.bubble?.text === 'Here it is.');
  const s4 = await samples(portal);
  const spots = new Set(s4.filter((s) => s.x != null).map((s) => `${Math.round(s.x)},${Math.round(s.y)}`));
  check(spots.size <= 3, `S26: the buddy's path has no intermediate positions (${spots.size} distinct: ${[...spots].join(' | ')})`);
  const longest = await portal.evaluate(() => {
    const sr = document.getElementById('__tt_overlay').shadowRoot, ms = (v) => Math.max(...String(v).split(',').map((x) => (x.includes('ms') ? parseFloat(x) : parseFloat(x) * 1000) || 0));
    return Math.max(0, ...[...sr.querySelectorAll('*')].flatMap((e) => { const c = getComputedStyle(e); return [ms(c.transitionDuration), ms(c.animationDuration) * (c.animationName === 'none' ? 0 : 1)]; }));
  });
  check(longest <= 150, `S26: no CSS transition or animation longer than 150 ms (longest ${longest} ms)`);
  await portal.emulateMedia({ reducedMotion: 'no-preference' });
  await portal.keyboard.press('Escape');

  // ---- buddy toggle off: no idle buddy, but it comes for an ask and leaves ----
  await setLocal({ buddyOn: false });
  await sw.evaluate(() => self.tt.reset());
  await portal.goto(origin + '/index.html');
  await portal.bringToFront();
  await sleep(700);
  const idle = await overlay(portal);
  check(idle.buddy.opacity < 0.02, `buddy off: no idle buddy on a fresh page (${JSON.stringify(idle.buddy)})`);
  const tab4 = await tabIdOf();
  const ef3 = (await until(() => sw.evaluate((t) => self.tt.getMap(t), tab4))).text.split('\n').find((l) => / link "Perkhidmatan e-Filing"/.test(l)).split(' ')[0];
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[SHOW:Here it is.] This is the link. [POINT:${ef3}]`] });
  await askTyped(portal, sw, origin, 'buddy off ask');
  o = await waitOverlay(portal, (x) => x.ring && x.bubble?.text === 'Here it is.');
  check(o.buddy.opacity > 0.9, 'buddy off: the buddy still appears for an ask');
  const left = await until(async () => ((await overlay(portal)).buddy.opacity < 0.02 ? true : null), 9000);
  check(!!left, 'buddy off: it leaves when the bubble has faded');
  await setLocal({ buddyOn: true });

  // ---- the overlay exists only on supported hosts ----
  const other = await context.newPage();
  await other.goto(`http://localhost:${new URL(origin).port}/index.html`);
  await sleep(800);
  check((await other.evaluate(() => document.getElementById('__tt_overlay'))) === null, 'no buddy and no button on a host that is not *.gov.my (localhost fixture)');
  async function tabIdOf() { return sw.evaluate(async (o2) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o2) && !t.url.includes('localhost'))?.id, origin); }
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();
