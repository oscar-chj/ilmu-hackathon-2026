// Unit test for reply parsing (tags, names left out of "click on ."). Run from tuntun/: node tests/parse.test.mjs
import { parseReply, replyForHistory, systemPrompt, groundCheck } from '../extension/llm.js';
import { reporter } from './_harness/util.mjs';

const { check, done } = reporter();
const cases = [
  ['tag inside a sentence is removed', 'Press the green button [POINT:3] to start.', 'Press the green button to start.'],
  ['tag right before the full stop', 'Press the green button [POINT:3].', 'Press the green button.'],
  ['Malay reply, tag last', 'Tekan Hantar. [POINT:5]', 'Tekan Hantar.'],
  ['quotes around the tag', 'Klik "[POINT:2]" untuk mula.', 'Klik "" untuk mula.'],
  ['trailing tags are dropped when the sentence is complete', 'Great, start now. [STEP:1/3:Click Apply now] [POINT:3]', 'Great, start now.'],
  ['DONE is dropped', 'Check it, then press Submit yourself. [DONE] [POINT:4]', 'Check it, then press Submit yourself.'],
  ['text pointer is dropped from the sentence', 'The limit is RM5,000 a day. [POINT:61]', 'The limit is RM5,000 a day.'],
  ['POINT:none is dropped from the sentence', 'It is not on this page. [POINT:none]', 'It is not on this page.'],
];
for (const [name, input, want] of cases) {
  const got = parseReply(input).text;
  check(got === want, `${name}: "${got}"${got === want ? '' : ` (wanted "${want}")`}`);
}
// The one pointing tag that ends every reply: [POINT:<id>] (digits), [POINT:none], or a format miss.
const t = parseReply('The limit is RM5,000 a day. [STEP:1/1:Read it] [POINT:61]');
check(t.point?.id === '61' && t.pointTag === 'ref' && t.step?.n === 1 && t.pointCount === 1, 'POINT:<id> gives the id as the digits written, STEP still parsed');
// Owner, 2026-12-03: "where can I find corporate information?" pointed at the menu AND opened a card that only
// repeated the label. A card needs at least one fact to keep; a title alone is never a card.
const where = parseReply('[SRC:page][SHOW:Corporate information] This menu has the corporate information. [POINT:12]');
check(where.card === null && where.showText === 'Corporate information', `a pointing reply with a source but only a SHOW title has no card (${JSON.stringify(where.card)})`);
const oneFact = parseReply('[SRC:page][SHOW:What to bring][SHOW:Your MyKad] Bring your MyKad. [POINT:12]');
check(oneFact.card === null && oneFact.showText === 'What to bring', 'a title and one item make no card (the bubble shows the one fact)');
const facts = parseReply('[SRC:page][VIEW:card][SHOW:What to bring][SHOW:Your MyKad][SHOW:Your old passport] Bring your MyKad and passport. [POINT:12]');
check(facts.card?.items.length === 2, 'a title and 2 items get a card');
const withStep = parseReply('[SRC:page][VIEW:highlight][SHOW:Your steps][SHOW:Open the menu] Start here. [STEP:1/2:Open the menu] [POINT:12]');
check(withStep.card?.items.length === 1, 'a STEP tag on a highlight reply forces a card (backstop), even with one item');
const e = parseReply('Here. [DONE] [POINT:7]');
check(e.point?.id === '7' && e.done === true, 'POINT and DONE parsed');
const none = parseReply('It is not on this page. [POINT:none]');
check(none.point === null && none.pointTag === 'none', 'POINT:none is a deliberate "nothing to point at"');
const miss = parseReply('Here you go.');
check(miss.point === null && miss.pointTag === 'missing' && miss.pointCount === 0, 'no POINT tag at all is a format miss, apart from POINT:none');
check(parseReply('[NOSRC]').pointTag === 'missing' && parseReply('[NOSRC][POINT:none]').pointTag === 'none', '[NOSRC] alone is a format miss, [NOSRC][POINT:none] is not');
for (const bad of ['e116', 't116', 'f1', 'abc', '', '12.5', '-3']) {
  const r = parseReply(`Here. [POINT:${bad}]`);
  check(r.point === null && r.pointTag === 'bad', `POINT:${bad || '(empty)'} does not point (the id is digits only), pointTag=${r.pointTag}`);
}
check(parseReply('Here. [POINT: 12 ]').point?.id === '12' && parseReply('Here. [point:none]').pointTag === 'none', 'spaces inside the tag and lower case are tolerated');
const two = parseReply('Here. [POINT:3] [POINT:9]');
check(two.point?.id === '3' && two.pointCount === 2, 'two POINT tags: the first one points, and the count shows the reply broke the rule');
check(!/\[|\]/.test(parseReply('Hi [POINT:1] there [STEP:2/3:y] [DONE]').text), 'no tag text is left in the reply');

check(/Reply in English/.test(systemPrompt('en')) && !/Reply in Bahasa/.test(systemPrompt('en')), 'prompt en: English');
check(/Reply in Bahasa Melayu/.test(systemPrompt('ms')) && /mesra/.test(systemPrompt('ms')), 'prompt ms: Bahasa Melayu, friendly tone');
check(/Reply in Simplified Chinese \(Mandarin\)/.test(systemPrompt('zh')) && /never switch language/.test(systemPrompt('zh')), 'prompt zh: Simplified Chinese (Mandarin), and the reply stays in that language');
check(/warm and encouraging/.test(systemPrompt('en')) && /Never write "click on \."/.test(systemPrompt('en')), 'prompt asks for a friendly tone and for names to stay in the sentence');
// ---- C1: wording. A spoken web address or a sentence ending on a preposition is cleaned up ----
const c1 = [
  ['link question, model writes the address', 'You can log into the MyTax system at https://mytax.hasil.gov.my. [POINT:5]', 'You can log into the MyTax system.'],
  ['bare host with a path', 'You can log in at mytax.hasil.gov.my/login. [POINT:5]', 'You can log in.'],
  ['www host', 'Sign in at www.kwsp.gov.my.', 'Sign in.'],
  ['address already removed by the model', 'You can log into the MyTax system at. [POINT:5]', 'You can log into the MyTax system.'],
  ['ends on "on"', 'Tell me what to click on.', 'Tell me what to click.'],
  ['ends on "to" before a question mark', 'Do you know where to go to?', 'Do you know where to go?'],
  ['Malay "di" and "pada" and "ke"', 'Log masuk di https://mytax.hasil.gov.my. Tekan pada. Pergi ke.', 'Log masuk. Tekan. Pergi.'],
  ['a bare "Here!" is kept', 'Here!', 'Here!'],
  ['no change when nothing is wrong', 'This is the MyTax login link. It needs your IC and password.', 'This is the MyTax login link. It needs your IC and password.'],
  ['amounts and dates survive', 'The limit is RM5,000 a day, until 31/12/2025.', 'The limit is RM5,000 a day, until 31/12/2025.'],
];
for (const [name, input, want] of c1) {
  const got = parseReply(input).speak;
  check(got === want, `C1 ${name}: "${got}"${got === want ? '' : ` (wanted "${want}")`}`);
}
check(!/https?:|www\.|gov\.my/.test(parseReply('[SHOW:Open https://x.gov.my now] Go.').show.join(' ')), 'C1 a web address in SHOW is removed too');
const sys = systemPrompt('en');
check(/MyTax login link/.test(sys) && /can you give me the link to mytax\?/.test(sys), 'C1 prompt has the link few-shot example');
check(/Never say or write a web address/.test(sys) && /never end a sentence on "at", "on", "to", "here", "di", "pada" or "ke"/.test(sys), 'C1 prompt bans web addresses and trailing prepositions');
check(/Pengguna: boleh bagi pautan MyTax\?/.test(systemPrompt('ms')), 'C1 Malay prompt has the Malay few-shot example');

// ---- C8: [SHOW:...] = what stays on screen, the rest = what is said ----
let p = parseReply('[SHOW:Fill this in.] This box is for your monthly income. [POINT:12]');
check(p.show.length === 1 && p.showText === 'Fill this in.' && p.speak === 'This box is for your monthly income.' && p.card === null && p.point?.id === '12', 'C8 one SHOW + SPEAK + pointer: no card');
p = parseReply('This box is for your income. [POINT:12] [SHOW:Fill this in.]');
check(p.showText === 'Fill this in.' && p.speak === 'This box is for your income.', 'C8 SHOW tag at the end');
p = parseReply('This box is for your income. [POINT:12]');
check(p.show.length === 0 && p.showText === 'This box is for your income.' && p.speak === p.showText, 'C8 no SHOW tag: the bubble falls back to SPEAK');
p = parseReply('[SHOW:Isi di sini.] Kotak ini untuk pendapatan bulanan anda. [POINT:12]');
check(p.showText === 'Isi di sini.' && p.speak === 'Kotak ini untuk pendapatan bulanan anda.', 'C8 Malay reply');
p = parseReply('[SRC:page][VIEW:card][SHOW:3 documents][SHOW:Your MyKad][SHOW:Your old passport][FOR:passport  collection] Bring these. [POINT:none]');
check(p.card.task === 'passport collection' && p.speak === 'Bring these.', 'N2 [FOR:task] names the card task and is never spoken');
p = parseReply('[SRC:page][VIEW:card][SHOW:3 documents][SHOW:Your MyKad][SHOW:Your old passport] Bring these. [POINT:none]');
check(p.card.task === undefined, 'N2 no [FOR:] tag: the card has no task, so no line is shown');
p = parseReply('[SHOW:Almost there!] Press the button. [SHOW:Fill th');
check(p.show.join('|') === 'Almost there!|Fill th', 'C8 a SHOW tag cut off mid-reply still counts');
p = parseReply('[SHOW:Only a title]');
check(p.speak === 'Only a title' && p.showText === 'Only a title', 'C8 no spoken part: SPEAK falls back to SHOW');
p = parseReply('[VIEW:card][SHOW:What to bring][SHOW:Your MyKad][SHOW:Your old passport][SRC:https://www.imi.gov.my/passport|2025-11-20] You need two documents, and I put them on screen.');
check(p.card && p.card.title === 'What to bring' && p.card.items.join('|') === 'Your MyKad|Your old passport' && p.card.src.url === 'https://www.imi.gov.my/passport' && p.card.src.date === '2025-11-20' && p.card.src.page === false, 'C8 several SHOW tags + SRC url|date make a card with its source');
check(p.speak === 'You need two documents, and I put them on screen.' && !/\[|\]/.test(p.speak), 'C8 the card lines are not repeated in SPEAK and no tag text is left');
p = parseReply('[VIEW:card][SHOW:Limit][SHOW:RM5,000 a day][SHOW:Per day][SRC:page] It is on this page. [POINT:4]');
check(p.card?.src?.page === true && p.card.src.url === '' && p.point?.id === '4', 'C8 SRC:page marks the current page as the source');
p = parseReply('Just words. [POINT:1]');
check(p.card === null && p.src === null, 'C8 no SHOW and no SRC: no card');
p = parseReply('[SRC:page][SHOW:Limit][SHOW:RM5,000 a year] Up to RM5,000. [POINT:');
check(p.speak === 'Up to RM5,000.' && p.point === null, 'a pointing tag cut off at the end of the reply is dropped, not read aloud');
check(/\[SHOW:/.test(sys) && /never only in the spoken part/.test(sys) && /\[SRC:page\]/.test(sys), 'C8 prompt describes SHOW, SPEAK, the card rule and SRC');
const hist = replyForHistory(parseReply('[SHOW:Fill this in.] This box is for your income. [POINT:12]'));
check(hist === '[SHOW:Fill this in.] This box is for your income.', `C8 chat history keeps the SHOW/SPEAK form without pointing tags ("${hist}")`);
const histS1 = replyForHistory(parseReply('[SRC:S1][SHOW:File via MyTax] Use MyTax. [POINT:none]'), { url: 'https://www.hasil.gov.my/en/a/', date: '2026-12-03', page: false });
check(histS1 === '[SRC:https://www.hasil.gov.my/en/a/|2026-12-03][SHOW:File via MyTax] Use MyTax.', `S1 resolvedSrc serializes url|date in history even without a card ("${histS1}")`);
const histS1Unresolved = replyForHistory(parseReply('[SRC:S1][SHOW:File via MyTax] Use MyTax. [POINT:none]'));
check(histS1Unresolved === '[SHOW:File via MyTax] Use MyTax.', `unresolved S1 does not leak S1 into history ("${histS1Unresolved}")`);
check(/\[SRC:S1\]/.test(sys) && /\[SRC:S2\]/.test(sys) && /\[SRC:S1\]/.test(systemPrompt('ms')) && /\[SRC:S2\]/.test(systemPrompt('ms')), 'prompts instruct and exemplify [SRC:S1]/[SRC:S2]');
check(/without "Step 1:" or "Langkah 1:"/.test(sys), 'prompt instructs against Step/Langkah prefixes in SHOW');
check(/both SHOW and the spoken part are in English/.test(sys) && /both SHOW and the spoken part are in Bahasa Melayu/.test(systemPrompt('ms')), 'prompts remind that both SHOW and SPEAK stay in the reply language');
const steps = parseReply('[SRC:page][SHOW:Step 1: Open MyTax][SHOW:Langkah 2. Fill form][SHOW:Step 2] Open MyTax. [POINT:5]');
check(steps.show.join('|') === 'Open MyTax|Fill form|Step 2', `step prefixes with punctuation are stripped, bare Step 2 is kept ("${steps.show.join('|')}")`);
const c8r = parseReply('[SRC:S1][VIEW:card][SHOW:Replacement fee] Pay RM400 within 5 tahun with 10% penalty before 15th May.');
check(c8r.card && c8r.show.join('|') === 'Replacement fee|RM400|5 tahun|10%|15 May', `C8 repair appends missing tokens and creates card ("${c8r.show.join('|')}")`);
const c8dup = parseReply('[SRC:page][SHOW:Fee][SHOW:RM5000 by 15 May] Pay RM5,000 by 15th May. RM5,000 is due.');
check(c8dup.show.join('|') === 'Fee|RM5000 by 15 May', `C8 repair does not duplicate RM5000/15 May ("${c8dup.show.join('|')}")`);
// S17 (CR-03): an explain turn counts the selected text as this page, even when the model leaves out [SRC:page].
const SEL = 'Had transaksi individu ialah RM5,000 sehari.';
p = parseReply('[SHOW:Daily limit.] Individuals can pay up to RM5,000 a day.');
check(!groundCheck(p, [], undefined).ok && groundCheck(p, [], undefined).why === 'noSource', 'S17: without a selection, a reply with a fact and no source tag is not grounded');
check(groundCheck(p, [], undefined, SEL).ok && groundCheck(p, [], undefined, SEL).src.page === true, 'S17: with the selected text, the same reply counts as this page');
p = parseReply('[SHOW:Daily limit.] Individuals can pay up to RM9,000 a day.');
check(!groundCheck(p, [], undefined, SEL).ok, 'S17: a number that is not in the selection is still not grounded');
p = parseReply('[NOSRC]');
check(!groundCheck(p, [], undefined, SEL).ok, 'S17: an explicit "no source" reply stays not grounded');
// ---- VIEW: the model's tag picks highlight, label or card. A highlight with an actionable fact is forced to a card (backstop). ----
const vHi = parseReply('[SRC:page][VIEW:highlight][SHOW:Approved] Yes, it is approved. [POINT:14]');
check(vHi.view === 'highlight' && vHi.card === null && vHi.backstops === 0 && vHi.point?.id === '14', 'VIEW highlight with no fact: no card, the marks alone');
const vLa = parseReply('[SRC:page][VIEW:label][SHOW:Fill this in.] This box is for your income. [POINT:12]');
check(vLa.view === 'label' && vLa.card === null && vLa.showText === 'Fill this in.', 'VIEW label: the first SHOW line is the bubble text, no card');
const vCa = parseReply('[SRC:page][VIEW:card][SHOW:What to bring][SHOW:Your MyKad][SHOW:Your old passport] You will need both. [POINT:none]');
check(vCa.view === 'card' && vCa.card?.title === 'What to bring' && vCa.card.items.join('|') === 'Your MyKad|Your old passport', 'VIEW card: every SHOW line is on the card');
const vBad = parseReply('[SRC:page][VIEW:maybe][SHOW:Here.] Here it is. [POINT:3]');
check(vBad.viewTag === null && vBad.view === 'label' && vBad.speak === 'Here it is.', 'VIEW an unknown tag counts as label, and is stripped');
check(![vHi, vLa, vCa, vBad].some((x) => /VIEW|\[|\]/.test(x.speak + ' ' + x.show.join(' '))), 'VIEW the tag is stripped from the spoken and shown text');
const vAmt = parseReply('[SRC:page][VIEW:highlight][SHOW:Daily limit.] Individuals can pay up to RM5,000 a day. [POINT:4]');
check(vAmt.viewTag === 'highlight' && vAmt.view === 'card' && vAmt.backstops === 1 && vAmt.backstopKinds.join() === 'amount' && !!vAmt.card?.items.some((x) => /RM5,?000/.test(x)), `VIEW backstop: a highlight with an amount becomes a card (view ${vAmt.view}, kinds ${vAmt.backstopKinds})`);
const vDoc = parseReply('[SRC:page][VIEW:highlight][SHOW:Bring these][SHOW:Your MyKad] Bring your MyKad. [POINT:none]');
check(vDoc.view === 'card' && vDoc.backstopKinds.includes('document'), 'VIEW backstop: a document word in SHOW forces the card too');
// ---- SUBMENU: [SUBMENU:<child>] is parsed, stripped from SPEAK/history, and passes groundCheck ----
const vSub = parseReply('[VIEW:label][SHOW:Hover Pusat Media, then click Borang] Hover over Pusat Media, then click Borang. [SUBMENU:Borang] [POINT:1]');
check(vSub.submenu === 'Borang' && vSub.point?.id === '1' && !/SUBMENU/.test(vSub.speak), 'SUBMENU tag is parsed and stripped from SPEAK');
check(!/SUBMENU/.test(replyForHistory(vSub)), 'SUBMENU tag is stripped from replyForHistory');
check(groundCheck(vSub, []).ok, 'SUBMENU pointing reply passes groundCheck');
const vSubCut = parseReply('[VIEW:label][SHOW:Hover Pusat Media] Hover over Pusat Media. [SUBMENU:Bor');
check(vSubCut.submenu === null && !/SUBMENU|Bor$/.test(vSubCut.speak), 'cut-off SUBMENU tag at stream end is dropped');
// ---- PAUSE: [PAUSE:auth] is parsed, stripped from SPEAK/history, and passes groundCheck ----
const vAuth = parseReply('[VIEW:label][SHOW:Complete sign-in] Complete sign-in, then press Next. [PAUSE:auth] [POINT:none]');
check(vAuth.pause === 'auth' && !/PAUSE/.test(vAuth.speak) && !/PAUSE/.test(replyForHistory(vAuth)), 'PAUSE:auth is parsed and stripped from SPEAK and history');
check(groundCheck(vAuth, []).ok, 'PAUSE:auth reply passes groundCheck');
const vAuthCut = parseReply('[VIEW:label][SHOW:Complete sign-in] Complete sign-in. [PAUSE:au');
check(vAuthCut.pause === null && !/PAUSE/.test(vAuthCut.speak), 'cut-off PAUSE tag at stream end is dropped');
const stepMismatch = parseReply('[SRC:page][VIEW:card][SHOW:Steps][SHOW:A][SHOW:B][SHOW:C][SHOW:D][SHOW:E][SHOW:F][SHOW:G] Follow these. [STEP:1/5:A] [POINT:none]');
check(stepMismatch.step?.total === 7 && stepMismatch.card?.items.length === 7, `step.total syncs to card.items.length when SHOW has more items (got ${stepMismatch.step?.total})`);
check(/filled.*empty/i.test(systemPrompt('en')) && /Skip fields already marked "filled"/i.test(systemPrompt('en')), 'systemPrompt instructs skipping already-filled fields');
done();
