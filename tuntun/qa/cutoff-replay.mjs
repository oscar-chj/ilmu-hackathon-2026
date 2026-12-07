// Phase 1 real-conditions replay (docs/fix-plan-cut-off.md, Phase 1, Done means 2).
// Headed Playwright Chromium with the unpacked extension, the deployed proxy (the extension default), the access code from video/.env
// (read here and never printed), and the live LHDN page. Captures only the browser window to qa/cutoff-replay.mp4 with ffmpeg gdigrab.
// Steps: (a) ask by typing, press Esc while it speaks; (b) ask again, click the pointed MyTax link while it speaks; (c) reload MyTax.
// Times come from the worker's [tt-cancel] lines (keyAt, stoppedAt). Nothing personal is typed: only the question.
// Run from tuntun/: node qa/cutoff-replay.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFile, spawn } from 'node:child_process';
import { launchWithExtension } from '../tests/_harness/launch.mjs';
import { askTyped, overlay, until, sleep } from '../tests/_harness/onpage.mjs';

const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const outFile = fileURLToPath(new URL('./cutoff-replay.mp4', import.meta.url));
const envFile = fileURLToPath(new URL('../../video/.env', import.meta.url));
const FFMPEG = 'C:\\Users\\haojc\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe';
const LHDN = 'https://www.hasil.gov.my/en/individu/lapor-pendapatan/';
const Q = 'Where do I submit my income tax form online?';

// One value from video/.env. The value goes to the caller only; it is never printed or logged.
function envValue(name) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (m && m[1] === name) return m[2].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

const log = (...a) => console.log(...a);
// What the page shows and what the worker has recorded, for diagnosis (texts only; no IC, no typed value).
const snapshot = async (page, label) => {
  const o = await overlay(page).catch(() => null);
  const g = await sessionGuide();
  const lat = await sw.evaluate(async () => (await chrome.storage.session.get('latencyLog')).latencyLog?.slice(-1)[0] ?? null);
  log(`[${label}] bubble: ${o?.bubble ? `${o.bubble.kind} "${String(o.bubble.text || o.bubble.all || '').slice(0, 80)}"` : 'none'}; turns ${g?.turns?.length ?? 0}; flow step ${g?.step ? `${g.step.n}/${g.step.total}` : 'none'}; last latency ${lat ? JSON.stringify(lat.ms) : 'none'}`);
};
const windowTitleLike = (part) => new Promise((ok) => {
  const safe = part.replace(/['"`*?[\]]/g, '');
  if (safe.length < 4) return ok('');
  execFile('powershell.exe', ['-NoProfile', '-Command', `Get-Process -Name chrome -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like '*${safe}*' } | Select-Object -ExpandProperty MainWindowTitle | Select-Object -First 1`], (e, out) => ok((out || '').trim()));
});

if (!envValue('ILMU_API_KEY')) { log('STOP: video/.env has no ILMU_API_KEY. Nothing was run.'); process.exit(2); }
const accessCode = envValue('TUNTUN_ACCESS_CODE');
if (!accessCode) { log('STOP: video/.env has no TUNTUN_ACCESS_CODE. Nothing was run.'); process.exit(2); }

const { context, sw, extensionId } = await launchWithExtension(extDir, { headless: false });
const consoleLines = [];
context.on('console', (m) => { if (m.text().startsWith('[tt-cancel]')) consoleLines.push(m.text()); });
const sessionGuide = () => sw.evaluate(async () => (await chrome.storage.session.get('guide')).guide || null);
// Speaking = the newest turn has started its audio and has not ended it (the same stages the worker logs; the stream path plays through Web Audio).
const speaking = () => sw.evaluate(async () => {
  const row = ((await chrome.storage.session.get('latencyLog')).latencyLog || []).at(-1);
  return !!row && row.ms.audioPlaying != null && row.ms.audioEnded == null;
});
const entryFor = (reason, after) => sw.evaluate(([r, a]) => self.tt.cancelLog.filter((c) => c.reason === r && (a == null || c.keyAt >= a)).at(-1) || null, [reason, after]);
const waitStopped = (reason, after) => until(async () => { const e = await entryFor(reason, after); return e && e.stoppedAt != null ? e : null; }, 5000);

let ff = null;
try {
  // 1. The access code, entered on the options page (not while recording). "Check connection" saves it and makes one request through the proxy.
  const opt = await context.newPage();
  await opt.goto(`chrome-extension://${extensionId}/options.html`);
  await opt.fill('#accessCode', accessCode);
  await opt.click('#check');
  const conn = await until(async () => { const t = (await opt.textContent('#conn')).trim(); return t && !/Checking/i.test(t) ? t : null; }, 60000);
  log(`options: connection check says: ${conn}`);
  await opt.close();

  // Show the open shadow root so the replay can find the dock and the marks (ttTest changes the root mode only, nothing else).
  await sw.evaluate(() => chrome.storage.local.set({ ttTest: true }));

  // 2. The LHDN page.
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(LHDN, { waitUntil: 'load', timeout: 90000 });
  await page.bringToFront();
  await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 20000);
  await sleep(1500);

  // 3. Start the window capture.
  const pageTitle = await until(async () => { const t = (await page.title()).trim(); return t.length >= 4 ? t : null; }, 20000);
  const winTitle = await until(async () => windowTitleLike(pageTitle.slice(0, 18)), 10000);
  if (!winTitle) { log('STOP: could not find the browser window title for the capture.'); process.exit(3); }
  log(`capturing window: ${winTitle}`);
  ff = spawn(FFMPEG, ['-hide_banner', '-y', '-f', 'gdigrab', '-framerate', '25', '-i', `title=${winTitle}`, '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-an', outFile], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ffErr = '';
  ff.stderr.on('data', (d) => { ffErr = (ffErr + d).slice(-2000); });
  await sleep(2000);
  await page.bringToFront();

  // (a) Ask by typing, then press Esc while it speaks.
  await askTyped(page, sw, '', Q);
  const speakingA = await until(() => speaking(), 120000);
  log(`(a) speaking before Esc: ${!!speakingA}`);
  await snapshot(page, '(a) before Esc');
  await sleep(800);
  const keyA = Date.now();
  await page.keyboard.press('Escape');
  const escEntry = await waitStopped('esc', keyA - 2000);
  const escClear = await until(() => page.evaluate(() => Number(document.documentElement.dataset.ttClearedAt) || 0), 3000);
  const escKey = escEntry?.keyAt;
  log(`(a) Esc: key to silence ${escEntry ? escEntry.stoppedAt - escEntry.keyAt : 'n/a'} ms; key to clear ${escClear && escKey ? escClear - escKey : 'n/a'} ms`);
  await sleep(2500);

  // (b) Ask again, then click the pointed MyTax link while it speaks.
  await askTyped(page, sw, '', Q);
  const speakingB = await until(async () => (await overlay(page))?.marks && (await speaking()), 120000);
  log(`(b) marks up and speaking before the click: ${!!speakingB}`);
  await snapshot(page, '(b) before click');
  const turnsBeforeClick = (await sessionGuide())?.turns?.length ?? 0;
  const clickAt = Date.now();
  await page.locator('a:visible', { hasText: /MyTax/i }).first().click().catch((e) => log(`(b) click: ${e.message.split('\n')[0]}`));
  const clickEntry = await waitStopped('click', clickAt - 2000);
  log(`(b) click: key to silence ${clickEntry ? clickEntry.stoppedAt - clickEntry.keyAt : 'n/a'} ms`);
  await page.waitForURL(/mytax/i, { timeout: 30000 }).catch(() => log('(b) the page did not move to MyTax'));
  const autoAfterClick = await until(async () => (await sessionGuide())?.turns?.slice(turnsBeforeClick).some((t) => /The user is now on the page/.test(t.text || '')), 25000);
  log(`(b) an automatic turn ran on MyTax after the click: ${!!autoAfterClick}`);
  await sleep(2000);

  // (c) Reload MyTax. No automatic turn, no audio.
  const turnsBeforeReload = (await sessionGuide())?.turns?.length ?? 0;
  const reloadAt = Date.now();
  await page.reload({ waitUntil: 'load', timeout: 90000 }).catch(() => log('(c) reload: the page did not finish loading'));
  await sleep(6000);
  const turnsAfterReload = (await sessionGuide())?.turns?.length ?? 0;
  const reloadStop = await sw.evaluate(() => self.tt.audioState());
  log(`(c) reload: new automatic turns ${turnsAfterReload - turnsBeforeReload}; audio playing ${reloadStop.playing}; silenced after reload start: ${reloadStop.stoppedAt >= reloadAt}`);
  log('[console lines from the worker]');
  for (const l of consoleLines) log(l);
  if (ffErr.trim()) log('ffmpeg:', ffErr.split('\n').filter((x) => /error|Error/.test(x)).slice(-3).join(' | '));
} catch (e) {
  log(`ERROR: ${String(e.message || e).split('\n')[0]}`);
  process.exitCode = 1;
} finally {
  if (ff) { ff.stdin.write('q\n'); await new Promise((ok) => ff.on('exit', ok)); }
  await context.close();
}
