// The radial menu (docs/ux-spec.md S03-S04), like a ping wheel: hold Alt+T, move the pointer toward an option, release to pick it.
// Four options at 90 degrees each, centred on the pointer and shifted inward so every option stays 8 px inside the viewport.
// This file only draws the wheel and says which option the pointer is in; ask.js decides what to do when the key is released.
// Classic script: it sets globalThis.TT_MENU.
(() => {
  const DEAD = 28, MOVED = 4, EDGE = 8, ARC_R = 26; // dead centre zone radius, pointer travel that counts as "moved", viewport margin, arc radius (px)
  const OPTS = ['speak', 'type', 'next', 'explain']; // north, east, south, west
  const DIR = { speak: -90, type: 0, next: 90, explain: 180 }; // degrees, 0 = east

  function create(ui, { lang }) {
    const { t } = globalThis.TT_I18N;
    const KEY = { speak: 'menuSpeak', type: 'menuType', next: 'menuNext', explain: 'menuExplain' };
    let open = false, cx = 0, cy = 0, start = null, moved = false, sel = null, outTimer = 0;

    const centre = () => ({ x: cx, y: cy });
    function arc(opt) {
      if (!opt) return '';
      const a = (DIR[opt] - 38) * Math.PI / 180, b = (DIR[opt] + 38) * Math.PI / 180;
      return `M ${(ARC_R * Math.cos(a)).toFixed(2)} ${(ARC_R * Math.sin(a)).toFixed(2)} A ${ARC_R} ${ARC_R} 0 0 1 ${(ARC_R * Math.cos(b)).toFixed(2)} ${(ARC_R * Math.sin(b)).toFixed(2)}`;
    }
    function paint() {
      ui.mopts.forEach((o) => { o.classList.toggle('sel', o.dataset.opt === sel); });
      ui.menuArc.setAttribute('d', arc(sel));
    }
    function labels() {
      ui.mopts.forEach((o) => { o.querySelector('span').textContent = t(lang(), KEY[o.dataset.opt]); });
      ui.menuHint.textContent = t(lang(), 'menuHint');
    }
    function placeAt(x, y) {
      cx = x; cy = y;
      ui.menu.style.left = cx + 'px'; ui.menu.style.top = cy + 'px';
    }

    // x, y: the pointer, or null for the middle of the viewport.
    function openAt(x, y) {
      clearTimeout(outTimer);
      const px = x ?? innerWidth / 2, py = y ?? innerHeight / 2;
      labels();
      ui.menu.classList.remove('on', 'out');
      ui.menu.hidden = false;
      ui.menu.style.transition = 'none'; ui.menu.style.transform = 'none'; // measure at full size
      placeAt(px, py);
      // Shift the wheel inward so no option leaves the viewport.
      let dx = 0, dy = 0;
      for (const o of ui.mopts) {
        const r = o.getBoundingClientRect();
        if (r.left < EDGE) dx = Math.max(dx, EDGE - r.left);
        if (r.right > innerWidth - EDGE) dx = Math.min(dx, innerWidth - EDGE - r.right);
        if (r.top < EDGE) dy = Math.max(dy, EDGE - r.top);
        if (r.bottom > innerHeight - EDGE) dy = Math.min(dy, innerHeight - EDGE - r.bottom);
      }
      const hr = ui.menuHint.getBoundingClientRect(); // the hint chip under the wheel counts too
      if (hr.bottom + dy > innerHeight - EDGE) dy -= hr.bottom + dy - (innerHeight - EDGE);
      placeAt(px + dx, py + dy);
      start = { x: px, y: py }; moved = false; sel = null; open = true;
      paint();
      ui.menu.style.transform = '';
      void ui.menu.offsetWidth;
      ui.menu.style.transition = '';
      ui.menu.classList.add('on');
    }

    // The pointer moved: which option is it in? Inside the centre zone: none.
    function move(x, y) {
      if (!open) return;
      if (!moved && Math.hypot(x - start.x, y - start.y) > MOVED) moved = true;
      const dx = x - cx, dy = y - cy;
      const next = Math.hypot(dx, dy) <= DEAD ? null : Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'type' : 'explain') : (dy > 0 ? 'next' : 'speak');
      if (next !== sel) { sel = next; paint(); }
    }

    function close() {
      if (!open) return;
      open = false;
      ui.menu.classList.remove('on'); ui.menu.classList.add('out');
      clearTimeout(outTimer);
      outTimer = setTimeout(() => { if (!open) { ui.menu.hidden = true; ui.menu.classList.remove('out'); } }, globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150);
    }

    // What a release means: an option; Speak if the pointer never moved (a slow press, challenge C1); nothing if the pointer came back to the centre.
    function result() {
      if (sel) return sel;
      return moved ? null : 'speak';
    }

    return {
      open: openAt, move, close, centre, result,
      isOpen: () => open, selected: () => sel, hasMoved: () => moved,
      relang() { if (open) labels(); },
    };
  }

  globalThis.TT_MENU = { create, OPTS };
})();
