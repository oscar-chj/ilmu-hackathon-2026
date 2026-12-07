// The overlay's DOM and CSS: one Shadow DOM root on the page. Nothing in it is visible at rest except the dock (docs/ux-spec.md S01).
// No behaviour here; buddy.js, bubble.js, content.js, ask.js and menu.js drive it.
// Every colour, font, radius, shadow and timing comes from tokens.css (copied from docs/tokens.css): the brand replaces that one file.
// The worker sends the tokens and the bundled fonts ('tt:assets'); the fonts are registered with the FontFace API on the document
// because @font-face inside a shadow root is not applied. Classic script: it sets globalThis.TT_OVERLAY.
(() => {
  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box}
    [hidden]{display:none!important}
    .root{--tt-bar-top:8px;--tt-bar-h:34px;--tt-bar-btn:32px;position:fixed;inset:0;pointer-events:none;font-family:var(--tt-font-head);font-size:var(--tt-text-sm);line-height:var(--tt-lh-text);color:var(--tt-ink)}
    .root *{pointer-events:none}
    button{font:inherit;margin:0;color:inherit;background:none;border:0;padding:0;cursor:pointer}
    svg{display:block}
    .icon{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .arrow path{fill:var(--tt-accent)}
    button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid var(--tt-accent-strong);outline-offset:2px}

    /* S01-S02: the dock, the only thing on the page at rest */
    .dockzone{position:fixed;left:0;top:50%;width:var(--tt-dock-rest);height:var(--tt-dock-h);transform:translateY(-50%);pointer-events:auto;transition:width var(--tt-hover-in) var(--tt-ease)}
    .dockzone:hover,.dockzone:focus-within,.dockzone.open{width:var(--tt-dock-w)}
    .dock{position:absolute;inset:0;width:100%;height:100%;display:grid;place-items:center;background:var(--tt-ink);border-radius:0 14px 14px 0;box-shadow:var(--tt-shadow-float);pointer-events:auto}
    .dock .arrow{width:20px;height:20px;transform:rotate(-30deg)}
    .dockopts{position:absolute;left:calc(var(--tt-dock-w) + var(--tt-space-2));top:0;height:100%;width:200px;opacity:0;visibility:hidden;transition:opacity var(--tt-dur-fast) var(--tt-ease),transform var(--tt-dur-fast) var(--tt-ease);transform:translateX(-8px)}
    .dockopts::before{content:"";position:absolute;left:-16px;top:-40px;width:16px;height:calc(100% + 80px);pointer-events:auto}
    .dockzone.open .dockopts{opacity:1;visibility:visible;transform:none}
    .dockopt{position:absolute;left:0;display:flex;align-items:center;gap:var(--tt-space-2);height:var(--tt-hit);pointer-events:auto}
    .dockopt.speak{top:calc(50% - 30px - var(--tt-hit) / 2)}
    .dockopt.type{top:calc(50% + 30px - var(--tt-hit) / 2)}
    .circle{width:var(--tt-hit);height:var(--tt-hit);flex:none;display:grid;place-items:center;border-radius:50%;background:var(--tt-cream);border:1px solid var(--tt-gray-500);box-shadow:var(--tt-shadow-float);pointer-events:auto}
    .dockopt:hover .circle,.dockopt:focus-visible .circle{background:var(--tt-gray-300)}
    .chip{background:var(--tt-cream);border:1px solid var(--tt-gray-500);border-radius:var(--tt-radius-pill);padding:2px 12px;font-weight:var(--tt-weight-medium);font-size:var(--tt-text-sm);white-space:nowrap;pointer-events:auto}

    /* S03-S04: the radial menu, centred on --cx,--cy */
    .menu{position:fixed;left:0;top:0;width:0;height:0;opacity:0;transform:scale(.96);transition:opacity var(--tt-dur-base) var(--tt-ease),transform var(--tt-dur-base) var(--tt-ease)}
    .menu.on{opacity:1;transform:none}
    .menu.out{opacity:0;transform:scale(.96);transition-duration:var(--tt-dur-fast)}
    .menu-centre{position:absolute;left:-28px;top:-28px;width:56px;height:56px;border-radius:50%;background:var(--tt-ink);display:grid;place-items:center;box-shadow:var(--tt-shadow-float)}
    .menu-centre .arrow{width:22px;height:22px;transform:rotate(-30deg)}
    .menu-arc{position:absolute;left:-28px;top:-28px;width:56px;height:56px;overflow:visible;z-index:1}
    .menu-arc path{fill:none;stroke:var(--tt-accent-strong);stroke-width:3;stroke-linecap:round}
    .mopt{position:absolute;height:48px;padding:0 18px;display:flex;align-items:center;gap:var(--tt-space-2);white-space:nowrap;background:var(--tt-cream);color:var(--tt-ink);border:1px solid var(--tt-gray-500);border-radius:var(--tt-radius-pill);
      box-shadow:var(--tt-shadow-float);font-size:var(--tt-text-lg);font-weight:var(--tt-weight-medium);transition:transform var(--tt-dur-fast) var(--tt-ease)}
    .mopt.n{left:0;top:calc(-1 * var(--tt-menu-radius));transform:translate(-50%,-50%)}
    .mopt.s{left:0;top:var(--tt-menu-radius);transform:translate(-50%,-50%)}
    .mopt.e{left:var(--tt-menu-radius);top:0;transform:translate(0,-50%)}
    .mopt.w{left:calc(-1 * var(--tt-menu-radius));top:0;transform:translate(-100%,-50%)}
    .mopt.sel{background:var(--tt-ink);color:var(--tt-cream);border-color:var(--tt-ink)}
    .mopt.n.sel,.mopt.s.sel{transform:translate(-50%,-50%) scale(1.04)}
    .mopt.e.sel{transform:translate(0,-50%) scale(1.04)}
    .mopt.w.sel{transform:translate(-100%,-50%) scale(1.04)}
    .menu-hint{position:absolute;left:0;top:calc(var(--tt-menu-radius) + 44px);transform:translateX(-50%);white-space:nowrap;color:var(--tt-muted);font-weight:var(--tt-weight-regular)}

    /* S05-S07: the pills at the top centre, 8 px below the viewport top, about two-thirds of the old height */
    .pill,.bar,.typebar{position:fixed;left:50%;top:var(--tt-bar-top);transform:translateX(-50%);min-height:var(--tt-bar-h);display:flex;align-items:center;white-space:nowrap}
    .pill,.bar{background:var(--tt-ink);color:var(--tt-cream);border-radius:var(--tt-radius-pill);box-shadow:var(--tt-shadow-float)}
    .bar{gap:8px;padding:1px 1px 1px 12px;animation:rise var(--tt-dur-fast) var(--tt-ease)}
    @keyframes rise{from{opacity:0;transform:translateX(-50%) translateY(-8px)}to{opacity:1;transform:translateX(-50%)}}
    .word{font-size:var(--tt-text-sm);line-height:1.15;font-weight:var(--tt-weight-medium);color:var(--tt-cream)}
    .wave{display:flex;align-items:center;gap:3px;height:24px}
    .wave i{display:block;width:3px;height:4px;border-radius:2px;background:var(--tt-accent)}
    .stop{width:var(--tt-bar-btn);height:var(--tt-bar-btn);border-radius:50%;background:rgba(250,249,245,.12);display:grid;place-items:center;pointer-events:auto}
    .stop i{display:block;width:12px;height:12px;border-radius:2px;background:var(--tt-cream)}
    .pill{gap:8px;padding:2px 14px 2px 12px;max-width:560px;animation:rise var(--tt-dur-fast) var(--tt-ease)}
    .pill.fadeout{opacity:0;transition:opacity var(--tt-dur-fast)}
    .dots{display:flex;gap:6px;align-items:center;height:16px;flex:none}
    .dots i{display:block;width:8px;height:8px;border-radius:50%;background:var(--tt-accent);animation:dot var(--tt-dur-dots) ease-in-out infinite}
    .dots i:nth-child(2){animation-delay:120ms}.dots i:nth-child(3){animation-delay:240ms}
    @keyframes dot{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-6px)}}
    .lines{display:flex;flex-direction:column;min-width:0;line-height:1.15}
    .lines .word{transition:opacity var(--tt-dur-fast)}
    .lines .word.swap{opacity:0}
    .transcript{font-family:var(--tt-font-body);font-size:var(--tt-text-sm);color:var(--tt-muted-on-ink);overflow:hidden;text-overflow:ellipsis}
    .typebar{width:480px;max-width:calc(100vw - 48px);gap:8px;padding:1px 1px 1px 12px;background:var(--tt-cream);border:1.5px solid var(--tt-gray-500);border-radius:var(--tt-radius-pill);box-shadow:var(--tt-shadow-float);animation:rise var(--tt-dur-fast) var(--tt-ease)}
    .typebar input{flex:1;min-width:0;border:0;background:transparent;color:var(--tt-ink);font-family:var(--tt-font-body);font-size:var(--tt-text-sm);pointer-events:auto}
    .typebar input::placeholder{color:var(--tt-muted)}
    .typebar input:focus-visible{outline:0}
    .typebar:focus-within{outline:0;border-color:var(--tt-ink)}
    .send{width:var(--tt-bar-btn);height:var(--tt-bar-btn);flex:none;border-radius:50%;background:var(--tt-ink);color:var(--tt-cream);display:grid;place-items:center;pointer-events:auto}

    /* S08: the buddy exists only in flight */
    .buddy{position:fixed;left:0;top:0;width:var(--tt-buddy);height:var(--tt-buddy);transform-origin:13px 1px;will-change:transform}
    .buddy svg{width:100%;height:100%;overflow:visible}

    /* S09: four corner marks, no glow */
    .marks{position:fixed;opacity:0}
    .marks.on{opacity:1}
    .marks.fast{transition:opacity 120ms}
    .corner{position:absolute;overflow:visible}
    .corner .halo{stroke:var(--tt-cream);stroke-width:7;fill:none;stroke-linecap:round;stroke-linejoin:round}
    .corner .mark{stroke:var(--tt-accent-strong);stroke-width:var(--tt-corner-stroke);fill:none;stroke-linecap:round;stroke-linejoin:round}

    /* the reply bubble: SHOW or SPEAK, errors, the no-speech note */
    .bubble{position:fixed;left:0;top:0;max-width:340px;width:max-content;padding:12px 16px;background:var(--tt-cream);border:1px solid var(--tt-gray-500);border-radius:var(--tt-radius-bubble);
      box-shadow:var(--tt-shadow-float);font-size:var(--tt-text-lg);font-weight:var(--tt-weight-medium);line-height:1.3;color:var(--tt-ink);opacity:1;transition:opacity var(--tt-dur-fade)}
    .bubble.speak{font-family:var(--tt-font-body);font-size:var(--tt-text-md);font-weight:var(--tt-weight-regular);line-height:var(--tt-lh-text)}
    .bubble.fading{opacity:0}
    .bubble.pop{animation:bpop var(--tt-dur-fast) var(--tt-ease)}
    @keyframes bpop{from{opacity:0}to{opacity:1}}
    .bubble.centre{left:50%;top:var(--tt-bar-top);bottom:auto;transform:translateX(-50%)}
    .bubble::after{content:"";position:absolute;width:10px;height:10px;background:inherit;border:1px solid var(--tt-gray-500);transform:rotate(45deg)}
    .bubble[data-side=left]::after{right:-6px;top:var(--tail,18px);border-left:0;border-bottom:0}
    .bubble[data-side=right]::after{left:-6px;top:var(--tail,18px);border-right:0;border-top:0}
    .bubble[data-side=above]::after{bottom:-6px;left:var(--tail,18px);border-top:0;border-left:0}
    .bubble[data-side=below]::after{top:-6px;left:var(--tail,18px);border-bottom:0;border-right:0}
    .bubble.centre::after,.bubble:not([data-side])::after{display:none}
    .bubble.err{background:var(--tt-error-tint);border-color:var(--tt-error);color:var(--tt-error)}
    .bubble.err::after{border-color:var(--tt-error)}
    .bubble .source a{color:inherit}
    .bubble .sub{display:block;margin-top:4px;color:var(--tt-muted);font-family:var(--tt-font-body);font-size:var(--tt-text-sm);font-weight:var(--tt-weight-regular);line-height:1.4}
    .bubble.err .sub{color:var(--tt-error)}
    .bubble kbd,.card kbd{font:var(--tt-weight-medium) var(--tt-text-sm)/1.4 var(--tt-font-head);border:1px solid var(--tt-gray-500);border-radius:var(--tt-radius-kbd);padding:0 6px;background:var(--tt-white);color:var(--tt-ink)}
    .bubble button{pointer-events:auto}
    .btns{display:flex;flex-wrap:wrap;gap:var(--tt-space-2);margin-top:var(--tt-space-2)}
    .btn{min-height:var(--tt-hit);padding:6px 16px;border:1px solid var(--tt-error);border-radius:var(--tt-radius-button);background:var(--tt-white);color:var(--tt-error);font-weight:var(--tt-weight-medium);font-size:var(--tt-text-sm);pointer-events:auto}
    .btn.primary{background:var(--tt-ink);border-color:var(--tt-ink);color:var(--tt-cream)}

    /* S11-S14: the checklist card and its shrunk pill */
    .card{position:fixed;right:16px;bottom:16px;width:var(--tt-card-w);max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);overflow:hidden;display:flex;flex-direction:column;padding:14px 16px;background:var(--tt-white);border:1px solid var(--tt-gray-300);border-radius:var(--tt-radius-bubble);
      box-shadow:var(--tt-shadow-float);color:var(--tt-ink);animation:cardin var(--tt-dur-base) var(--tt-ease)}
    @keyframes cardin{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}
    .card,.card *{pointer-events:auto}
    .eyebrow{display:flex;align-items:flex-start;gap:var(--tt-space-2);color:var(--tt-muted);font-weight:var(--tt-weight-medium)}
    .eb-text{flex:1;min-width:0;display:flex;flex-wrap:wrap;column-gap:var(--tt-space-2)}
    .eb-text>span{white-space:nowrap}
    .eb-btns{flex:none;display:flex;margin:-12px -10px -12px 0}
    .ghost{width:var(--tt-hit);height:var(--tt-hit);display:grid;place-items:center;color:var(--tt-muted);border-radius:var(--tt-radius-button)}
    .ghost:hover{background:var(--tt-gray-300)}
    .fact{margin-top:var(--tt-space-2);font-size:var(--tt-text-fact);font-weight:var(--tt-weight-semibold);line-height:var(--tt-lh-tight);letter-spacing:-.01em;overflow-wrap:break-word}
    .fact.long{font-size:var(--tt-text-xl)}
    .card .sub{margin-top:var(--tt-space-1);font-family:var(--tt-font-body);font-size:var(--tt-text-sm);color:var(--tt-muted)}
    .card>*{flex:none}
    .card>.list{flex:0 1 auto;min-height:104px;overflow:auto}
    .list{list-style:none;margin:var(--tt-space-2) 0 0;padding:0;scrollbar-width:thin;scrollbar-color:var(--tt-muted) transparent}
    .item{display:flex;align-items:center;gap:10px;min-height:44px;width:100%;text-align:left;font-family:var(--tt-font-body);font-size:var(--tt-text-sm);line-height:var(--tt-lh-text);color:var(--tt-ink)}
    .item .check{flex:none;width:28px;height:28px;border-radius:50%;border:1.5px solid var(--tt-gray-500);display:grid;place-items:center;transition:background var(--tt-dur-fast)}
    .item .check svg{width:16px;height:16px;stroke:var(--tt-cream);fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;opacity:0}
    .item.done{color:var(--tt-muted)}
    .item.done .check{background:var(--tt-green);border-color:var(--tt-green)}
    .item.done .check svg{opacity:1}
    .item.now{font-family:var(--tt-font-head);font-weight:var(--tt-weight-medium)}
    .scrollhint{margin-top:var(--tt-space-1);font-family:var(--tt-font-body);font-size:var(--tt-text-sm);color:var(--tt-muted)}
    .scrollhint[hidden]{display:none}
    .more{margin-top:var(--tt-space-2);font-size:var(--tt-text-sm);color:var(--tt-muted);text-decoration:underline;min-height:var(--tt-hit)}
    .go{display:flex;align-items:center;justify-content:center;gap:var(--tt-space-2);width:100%;min-height:48px;margin-top:var(--tt-space-4);background:var(--tt-ink);color:var(--tt-cream);border-radius:var(--tt-radius-button);
      font-size:var(--tt-text-md);font-weight:var(--tt-weight-medium);text-decoration:none}
    .go svg{width:18px;height:18px}
    .source{margin-top:var(--tt-space-4);padding-top:var(--tt-space-3);border-top:1px solid var(--tt-gray-300);font-family:var(--tt-font-body);font-size:var(--tt-text-sm);color:var(--tt-muted)}
    .source.first{margin-top:var(--tt-space-4);padding-top:0;border-top:0}
    .nowrap{white-space:nowrap}
    .mini{position:fixed;right:16px;bottom:16px;height:48px;display:flex;align-items:center;gap:10px;padding:0 20px 0 12px;background:var(--tt-cream);border:1px solid var(--tt-gray-500);border-radius:var(--tt-radius-pill);
      box-shadow:var(--tt-shadow-float);font-size:var(--tt-text-md);font-weight:var(--tt-weight-medium);white-space:nowrap;color:var(--tt-ink);pointer-events:auto;animation:cardin var(--tt-dur-settle) var(--tt-ease)}
    .mini *{pointer-events:none}
    .mini .muted{color:var(--tt-muted);font-weight:var(--tt-weight-regular)}
    .ring-svg{width:24px;height:24px;flex:none}

    /* D4: the flow chip, at the left edge under the dock. Its ✕ is a 44 px target with the focus ring. */
    .flow{position:fixed;left:0;top:calc(50% + var(--tt-dock-h) / 2 + 8px);max-width:360px;display:flex;align-items:center;gap:4px;padding:0 0 0 14px;min-height:var(--tt-hit);background:var(--tt-ink);color:var(--tt-cream);
      border-radius:0 14px 14px 0;box-shadow:var(--tt-shadow-float);font-family:var(--tt-font-head);font-size:16px;font-weight:var(--tt-weight-medium);line-height:1.2;pointer-events:auto}
    .flow *{pointer-events:auto}
    .flow-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .flow-x{flex:none;width:var(--tt-hit);height:var(--tt-hit);display:grid;place-items:center;color:var(--tt-cream);border-radius:var(--tt-radius-button)}
    .flow-x .icon{width:18px;height:18px}
    .flow-x:focus-visible{outline:3px solid var(--tt-accent-strong);outline-offset:-3px}

    @media (prefers-reduced-motion:reduce){
      .dots i{animation:none}
      .bar,.pill,.typebar,.card,.mini{animation:none}
    }
  `;

  const ARROW = 'M13 1 L21 25 L13 19 L5 25 Z';
  // The arrowhead: one path, filled with the accent on ink, hairline outline on cream.
  const arrowSvg = (stroke = 'var(--tt-cream)') => `<svg class="arrow" viewBox="0 0 26 26" aria-hidden="true"><path d="${ARROW}" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  const ICON = {
    mic: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    keyboard: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
    next: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
    page: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
    tick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    minus: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>',
    close: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    open: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
    send: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  };
  const corner = () => '<svg class="corner" viewBox="0 0 20 20" aria-hidden="true"><path class="halo" d="M2 18 V2 H18"/><path class="mark" d="M2 18 V2 H18"/></svg>';

  const HTML = (css) => `<style>${css}${CSS}</style>
    <div class="root">
      <div class="dockzone">
        <div class="dockopts">
          <button type="button" class="dockopt speak"><span class="circle">${ICON.mic}</span><span class="chip"></span></button>
          <button type="button" class="dockopt type"><span class="circle">${ICON.keyboard}</span><span class="chip"></span></button>
        </div>
        <button type="button" class="dock">${arrowSvg()}</button>
      </div>
      <div class="menu" hidden>
        <svg class="menu-arc" viewBox="-28 -28 56 56" aria-hidden="true"><path d=""/></svg>
        <div class="menu-centre">${arrowSvg()}</div>
        <div class="mopt n" data-opt="speak">${ICON.mic}<span></span></div>
        <div class="mopt e" data-opt="type">${ICON.keyboard}<span></span></div>
        <div class="mopt s" data-opt="next">${ICON.next}<span></span></div>
        <div class="mopt w" data-opt="explain">${ICON.page}<span></span></div>
        <div class="menu-hint"><span class="chip"></span></div>
      </div>
      <div class="bar" hidden role="status" aria-live="polite">
        <div class="wave">${'<i></i>'.repeat(14)}</div><span class="word"></span>
        <button type="button" class="stop"><i></i></button>
      </div>
      <div class="typebar" hidden><input type="text" autocomplete="off"><button type="button" class="send">${ICON.send}</button></div>
      <div class="pill" hidden role="status" aria-live="polite">
        <div class="dots"><i></i><i></i><i></i></div>
        <div class="lines"><span class="word"></span><span class="transcript"></span></div>
      </div>
      <div class="marks" hidden>${corner()}${corner()}${corner()}${corner()}</div>
      <div class="buddy" hidden>${arrowSvg('var(--tt-cream)')}</div>
      <div class="bubble" hidden role="status" aria-live="polite"></div>
      <section class="card" hidden role="region"></section>
      <button type="button" class="mini" hidden></button>
      <div class="flow" hidden><span class="flow-text"></span><button type="button" class="flow-x">${ICON.close}</button></div>
    </div>`;

  // Register the bundled fonts on the page's FontFaceSet. Never blocks the overlay: without them the Arial and Georgia fallbacks show.
  function loadFonts(fonts) {
    for (const f of fonts || []) {
      try {
        const bytes = Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0));
        const face = new FontFace(f.family, bytes.buffer, { weight: f.weight, display: 'swap' });
        document.fonts.add(face);
        face.load().catch(() => {});
      } catch { /* a font is a bonus */ }
    }
  }

  // open = true only for tests (chrome.storage.local ttTest): a closed root cannot be read by page scripts, or by Playwright.
  // assets = { css, fonts } from the worker; the @font-face rules are dropped here, the FontFace objects replace them.
  function build(open, assets = {}) {
    const host = document.createElement('div');
    host.id = '__tt_overlay';
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
    const sr = host.attachShadow({ mode: open ? 'open' : 'closed' });
    sr.innerHTML = HTML((assets.css || '').replace(/@font-face\s*\{[^}]*\}/g, ''));
    loadFonts(assets.fonts);
    document.documentElement.appendChild(host);
    const q = (s) => sr.querySelector(s);
    const qa = (s) => [...sr.querySelectorAll(s)];
    return {
      host, sr, root: q('.root'), dockzone: q('.dockzone'), dock: q('.dock'), dockopts: q('.dockopts'), optSpeak: q('.dockopt.speak'), optType: q('.dockopt.type'),
      menu: q('.menu'), menuArc: q('.menu-arc path'), mopts: qa('.mopt'), menuHint: q('.menu-hint .chip'),
      bar: q('.bar'), wave: qa('.wave i'), barWord: q('.bar .word'), stop: q('.stop'),
      typebar: q('.typebar'), input: q('.typebar input'), send: q('.send'),
      pill: q('.pill'), pillWord: q('.pill .word'), transcript: q('.transcript'),
      marks: q('.marks'), corners: qa('.corner'), buddy: q('.buddy'), bubble: q('.bubble'), card: q('.card'), mini: q('.mini'),
      flow: q('.flow'), flowText: q('.flow-text'), flowX: q('.flow-x'),
      icons: ICON,
    };
  }

  globalThis.TT_OVERLAY = { build, ICON, arrowSvg };
})();
