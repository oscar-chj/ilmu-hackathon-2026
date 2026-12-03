// The overlay's DOM and CSS: one Shadow DOM root on the page that holds the buddy, the bubble, the ring, the spotlight,
// the card and the floating button. No behaviour here; buddy.js, bubble.js, content.js and ask.js drive it.
// Design values come from docs/ux-spec.md section 2 (tokens). Classic script: it sets globalThis.TT_OVERLAY.
(() => {
  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box}
    .root{position:fixed;inset:0;pointer-events:none;font-family:"Segoe UI",system-ui,-apple-system,Roboto,"Noto Sans",sans-serif;color:#1F2328}
    .root *{pointer-events:none}
    button{font:inherit;margin:0}
    .emo{font-family:"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif}

    /* ring around an element, and the spotlight around words */
    .ring{position:fixed;border-radius:10px;box-shadow:0 0 0 2px #fff,0 0 0 5px #E8590C,0 0 20px 6px rgba(232,89,12,.35)}
    .ring[hidden]{display:none}
    .ring.enter{animation:enter .3s cubic-bezier(.2,.8,.2,1)}
    @keyframes enter{0%{transform:scale(1.08);opacity:0}100%{transform:scale(1);opacity:1}}
    .dim{position:fixed;left:0;top:0;width:100%;height:100%}
    .spot{position:fixed;border:2px solid #fff;border-radius:8px;box-shadow:0 0 0 3px #E8590C,0 0 20px 4px rgba(232,89,12,.45)}
    .spot.pop{animation:pop .4s cubic-bezier(.2,.8,.2,1)}
    @keyframes pop{0%{transform:scale(1.4);opacity:0}60%{opacity:1}100%{transform:scale(1);opacity:1}}

    /* buddy: the tip of the arrowhead is at 13px,1px of the element (buddy.js moves it there) */
    .buddy{position:fixed;left:0;top:0;width:26px;height:26px;opacity:0;transform-origin:13px 1px;will-change:transform;transition:opacity .4s;filter:drop-shadow(0 0 5px rgba(232,89,12,.45))}
    .buddy.on{opacity:1}
    .buddy svg{display:block;width:26px;height:26px;overflow:visible}

    /* bubble: status, reply, hint, input and error all use this one box */
    .bubble{position:fixed;left:0;top:0;max-width:340px;width:max-content;padding:10px 14px;background:#fff;border:1px solid #D0D7DE;border-radius:12px;
      font:500 18px/1.35 "Segoe UI",system-ui,-apple-system,Roboto,"Noto Sans",sans-serif;color:#1F2328;opacity:1;transition:opacity .4s;
      box-shadow:0 6px 20px rgba(31,35,40,.18),0 1px 3px rgba(31,35,40,.12)}
    .bubble.fading{opacity:0}
    .bubble.pop{animation:bpop .18s cubic-bezier(.2,.8,.2,1)}
    @keyframes bpop{0%{transform:scale(.92);opacity:0}100%{transform:scale(1);opacity:1}}
    .bubble::after{content:"";position:absolute;left:10px;width:12px;height:12px;background:inherit;border:1px solid #D0D7DE;transform:rotate(45deg)}
    .bubble[data-v=above]::after{bottom:-7px;border-top:0;border-left:0}
    .bubble[data-v=below]::after{top:-7px;border-bottom:0;border-right:0}
    .bubble[data-h=left]::after{left:auto;right:10px}
    .bubble.err{background:#FEF3F2;border-color:#B42318;color:#B42318}
    .bubble.err::after{border-color:#B42318}
    .bubble small,.bubble .sub{display:block;margin-top:4px;color:#57606A;font-size:16px;font-weight:400;line-height:1.4}
    .bubble.err .sub{color:#B42318}
    .bubble .quote{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    .bubble .row{display:flex;align-items:center;gap:10px;font-weight:600}
    .bubble .emo{font-size:22px;line-height:1}
    .bubble kbd{font:600 16px/1.4 "Segoe UI",system-ui,sans-serif;border:1px solid #D0D7DE;border-radius:6px;padding:0 6px;background:#F6F8FA}
    .meter{display:inline-flex;align-items:center;gap:3px;height:22px;margin-left:4px}
    .meter i{display:block;width:4px;height:6px;border-radius:2px;background:#E8590C}
    .dots{display:inline-flex;gap:4px;margin-left:2px}
    .dots i{display:block;width:6px;height:6px;border-radius:50%;background:#E8590C;animation:dot .9s ease-in-out infinite}
    .dots i:nth-child(2){animation-delay:.15s} .dots i:nth-child(3){animation-delay:.3s}
    @keyframes dot{0%,100%{opacity:.3}50%{opacity:1}}
    .bubble a,.bubble button,.bubble input{pointer-events:auto}
    .bubble .link{display:inline-block;margin-top:6px;padding:0;border:0;background:none;color:#0B57D0;font-size:16px;font-weight:400;text-decoration:underline;cursor:pointer}
    .bubble input{display:block;width:280px;padding:8px 10px;border:1px solid #D0D7DE;border-radius:8px;font:500 18px/1.35 "Segoe UI",system-ui,sans-serif;color:#1F2328;background:#fff}
    .bubble input:focus{outline:3px solid #E8590C;outline-offset:0}
    .btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
    .btn{min-height:40px;padding:6px 14px;border:1px solid #B42318;border-radius:8px;background:#fff;color:#B42318;font:600 16px "Segoe UI",system-ui,sans-serif;cursor:pointer}
    .btn.primary{background:#C2410C;border-color:#C2410C;color:#fff}

    /* card: what the user must act on or remember, with its source */
    .card{position:fixed;width:360px;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);overflow:auto;padding:16px;background:#fff;border:1px solid #D0D7DE;border-left:4px solid #E8590C;border-radius:12px;
      font:500 18px/1.35 "Segoe UI",system-ui,-apple-system,Roboto,"Noto Sans",sans-serif;color:#1F2328;box-shadow:0 6px 20px rgba(31,35,40,.18),0 1px 3px rgba(31,35,40,.12);animation:cardin .18s cubic-bezier(.2,.8,.2,1)}
    @keyframes cardin{0%{transform:translateY(8px);opacity:0}100%{transform:translateY(0);opacity:1}}
    .card,.card *{pointer-events:auto}
    .card h2{margin:0 36px 8px 0;font-size:18px;font-weight:700;line-height:1.35}
    .card .step{margin:0 36px 2px 0;color:#57606A;font-size:16px;font-weight:400}
    .card ol{margin:0 0 8px;padding-left:22px;font-size:16px;font-weight:400;line-height:1.5}
    .card li.done{color:#57606A}
    .card li.now{font-weight:700}
    .card .more{margin:0 0 8px;padding:0;border:0;background:none;color:#0B57D0;font-size:16px;text-decoration:underline;cursor:pointer}
    .card .src{color:#57606A;font-size:16px;font-weight:400}
    .card .nowrap{white-space:nowrap}
.card .help{font-size:16px;font-weight:400}
    .card a{color:#0B57D0}
    .card .x{position:absolute;top:6px;right:6px;width:36px;height:36px;border:0;border-radius:8px;background:transparent;color:#1F2328;font-size:22px;cursor:pointer}

    /* floating button: always there on supported pages, the fallback when Alt+T is taken or forgotten */
    .fab{position:fixed;right:24px;bottom:24px;width:56px;height:56px;padding:0;border-radius:50%;background:#fff;border:1px solid #D0D7DE;cursor:pointer;
      display:grid;place-items:center;pointer-events:auto;opacity:1;transition:opacity .4s;box-shadow:0 6px 20px rgba(31,35,40,.18),0 1px 3px rgba(31,35,40,.12)}
    .fab:hover,.fab:focus-visible{outline:3px solid #E8590C;outline-offset:2px}
    .fab svg{width:26px;height:26px}
    .tip{position:fixed;right:24px;bottom:88px;padding:6px 10px;border-radius:8px;background:#1F2328;color:#fff;font:500 16px/1.35 "Segoe UI",system-ui,sans-serif;display:none;white-space:nowrap}
    .fab:hover + .tip,.fab:focus-visible + .tip{display:block}

    /* typing in a page field: the buddy, the bubble and the button step aside (S03) */
    .typing .buddy,.typing .bubble,.typing .fab{opacity:0;transition-duration:.15s}

    /* the pointer is on the floating button: the buddy would sit on its focus ring, so it fades out and comes back after (S16) */
    .fabhover .buddy{opacity:0;transition-duration:.15s}

    @media (prefers-reduced-motion:reduce){
      *,*::after{animation:none!important;transition-duration:.12s!important}
    }
  `;

  // The arrowhead: a triangle with a V cut in its base, pointing up. Dark outline under a white stroke under the orange fill.
  const ARROW = 'M13 1 L21 25 L13 19 L5 25 Z';
  const arrowSvg = (cls = '') => `<svg class="${cls}" viewBox="0 0 26 26" aria-hidden="true">
    <path d="${ARROW}" fill="#7A2E06" stroke="#7A2E06" stroke-width="5" stroke-linejoin="round"/>
    <path d="${ARROW}" fill="#E8590C" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>`;

  const HTML = `<style>${CSS}</style>
    <div class="root">
      <svg class="dim" style="display:none"><defs>
        <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter>
        <mask id="hole" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100"><rect class="mfull" x="0" y="0" width="100" height="100" fill="#fff"/><g class="holes" filter="url(#soft)" fill="#000"></g></mask>
      </defs><rect class="shade" x="0" y="0" width="100" height="100" fill="rgba(8,16,40,.6)" mask="url(#hole)"/></svg>
      <div class="spots"></div>
      <div class="ring" hidden></div>
      <div class="card" style="display:none" role="region"></div>
      <button class="fab" type="button">${arrowSvg()}</button><div class="tip" role="tooltip"></div>
      <div class="buddy">${arrowSvg()}</div>
      <div class="bubble" style="display:none" role="status" aria-live="polite"></div>
    </div>`;

  // open = true only for tests (chrome.storage.local ttTest): a closed root cannot be read by page scripts, or by Playwright.
  function build(open) {
    const host = document.createElement('div');
    host.id = '__tt_overlay';
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
    const sr = host.attachShadow({ mode: open ? 'open' : 'closed' });
    sr.innerHTML = HTML;
    document.documentElement.appendChild(host);
    const q = (s) => sr.querySelector(s);
    return {
      host, sr, root: q('.root'), ring: q('.ring'), dim: q('.dim'), holes: q('.holes'), spots: q('.spots'), card: q('.card'),
      fab: q('.fab'), tip: q('.tip'), buddy: q('.buddy'), bubble: q('.bubble'), sig: '',
    };
  }

  globalThis.TT_OVERLAY = { build };
})();
