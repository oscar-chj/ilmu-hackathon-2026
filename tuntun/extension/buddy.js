// Buddy motion (C4): the arrowhead follows the pointer with a spring, flies in an arc to a target, waits there,
// and returns when the pointer moves. Also places the bubble beside the buddy. See docs/ux-spec.md S01-S03, S08-S10, S26.
//
// The flight curve and easing are adapted from Clicky (MIT, Farza), OverlayWindow.swift:508-522 and animateBezierFlightArc:
// a quadratic bezier whose control point is raised above the midpoint, smoothstep 3t^2 - 2t^3, the arrow turned to the
// curve's tangent, and a small scale pulse mid-flight. Tuntun uses a fixed 600 ms, a smaller arc and a smaller pulse.
// Classic script: it sets globalThis.TT_BUDDY.
(() => {
  const REST_ANGLE = -30, FLIGHT_MS = 600, OFFSET = 22, RETURN_PX = 48;
  const K = 170, C = 26; // spring stiffness and damping, mass 1: critically damped, settles in about 250-350 ms, no overshoot
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smooth = (t) => t * t * (3 - 2 * t);
  const turn = (a, b) => ((b - a + 540) % 360) - 180; // shortest signed angle from a to b

  function create(ui) {
    const homeless = () => ({ x: innerWidth - 110, y: innerHeight - 130 }); // S01: above-left of the floating button
    let { x, y } = homeless();
    let vx = 0, vy = 0, angle = REST_ANGLE, scale = 1;
    let mouse = null; // last pointer position seen on this page
    let mode = 'follow'; // follow | flight | rest
    let restFn = null, restMouse = null, flight = null, raf = 0, last = 0, visible = false;
    const tickers = new Set(); // fn(dt) -> true while it still needs frames (meter, ring tracking)
    let onReturn = null;

    const home = () => (mouse ? { x: mouse.x + OFFSET, y: mouse.y + OFFSET, angle: REST_ANGLE } : { ...homeless(), angle: REST_ANGLE });
    const apply = () => { ui.buddy.style.transform = `translate(${x - 13}px,${y - 1}px) rotate(${angle}deg) scale(${scale})`; };

    function kick() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }

    function stepFollow(dt) {
      const g = home();
      angle = REST_ANGLE; scale = 1;
      if (reduced()) { x = g.x; y = g.y; vx = vy = 0; return false; } // no spring: the buddy jumps to the pointer offset
      const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
      for (let i = 0; i < n; i++) {
        vx += (K * (g.x - x) - C * vx) * h; vy += (K * (g.y - y) - C * vy) * h;
        x += vx * h; y += vy * h;
      }
      if (Math.hypot(g.x - x, g.y - y) < 0.3 && Math.hypot(vx, vy) < 0.5) { x = g.x; y = g.y; vx = vy = 0; return false; }
      return true;
    }

    function stepFlight(ts) {
      const f = flight;
      if (!f.t0) f.t0 = ts;
      const t = Math.min(1, (ts - f.t0) / FLIGHT_MS), s = smooth(t);
      const p0 = f.from, p2 = f.fn();
      const d = Math.hypot(p2.x - p0.x, p2.y - p0.y), lift = Math.min(0.15 * d, 60);
      const p1 = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 - lift };
      const u = 1 - s;
      x = u * u * p0.x + 2 * u * s * p1.x + s * s * p2.x;
      y = u * u * p0.y + 2 * u * s * p1.y + s * s * p2.y;
      const dx = 2 * u * (p1.x - p0.x) + 2 * s * (p2.x - p1.x), dy = 2 * u * (p1.y - p0.y) + 2 * s * (p2.y - p1.y);
      const tangent = Math.atan2(dy, dx) * 180 / Math.PI + 90;
      const end = p2.angle ?? REST_ANGLE;
      angle = t < 0.85 ? tangent : tangent + turn(tangent, end) * smooth((t - 0.85) / 0.15);
      scale = 1 + 0.12 * Math.sin(Math.PI * t);
      if (t >= 1) { x = p2.x; y = p2.y; angle = end; scale = 1; vx = vy = 0; finishFlight(true); }
    }

    function finishFlight(ok) {
      const f = flight; flight = null;
      if (!f) return;
      if (f.after === 'rest') { mode = 'rest'; restFn = f.fn; restMouse = mouse ? { ...mouse } : null; }
      else mode = 'follow';
      f.res(ok);
    }

    function frame(ts) {
      raf = 0;
      const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016); last = ts;
      let more = false;
      if (mode === 'follow') more = stepFollow(dt);
      else if (mode === 'flight') { if (flight && !flight.jump) { stepFlight(ts); more = true; } }
      else if (mode === 'rest') { const p = restFn(); x = p.x; y = p.y; angle = p.angle ?? REST_ANGLE; scale = 1; }
      apply();
      for (const fn of [...tickers]) if (fn(dt, ts)) more = true;
      if (more) raf = requestAnimationFrame(frame);
    }

    // Fly to fn() (called every frame, so a moving target is followed). after: 'rest' stays there, 'follow' goes back to the pointer.
    function flyTo(fn, after = 'rest') {
      if (flight) finishFlight(false);
      const from = { x, y };
      const p = fn();
      if (Math.hypot(p.x - x, p.y - y) < 4 && after === 'rest') { // already there
        mode = 'rest'; restFn = fn; restMouse = mouse ? { ...mouse } : null; x = p.x; y = p.y; angle = p.angle ?? REST_ANGLE; apply(); kick();
        return Promise.resolve(true);
      }
      return new Promise((res) => {
        if (reduced()) { // S26: fade out, appear at the target, fade in; no path
          flight = { fn, res, after, from, t0: 0, jump: true };
          mode = 'flight';
          ui.buddy.classList.remove('on');
          setTimeout(() => {
            if (flight?.res !== res) return;
            const q = fn(); x = q.x; y = q.y; angle = q.angle ?? REST_ANGLE; scale = 1; apply();
            if (visible) ui.buddy.classList.add('on');
            setTimeout(() => flight?.res === res && finishFlight(true), 120);
          }, 120);
          return;
        }
        flight = { fn, res, after, from, t0: 0 };
        mode = 'flight'; kick();
      });
    }

    function returnHome() {
      return flyTo(home, 'follow').then((ok) => { if (ok) { kick(); onReturn?.(); } return ok; });
    }

    function mouseMove(mx, my) {
      mouse = { x: mx, y: my };
      if (mode === 'follow') kick();
      else if (mode === 'rest') {
        if (!restMouse) restMouse = { ...mouse }; // the pointer had not been seen when the buddy landed
        else if (Math.hypot(mx - restMouse.x, my - restMouse.y) > RETURN_PX) returnHome();
      }
    }

    // Bubble: above-right of the tip, else above-left, below-right, below-left. 8 px from the edges, never on `avoid` (+8 px).
    function placeBubble(avoid) {
      const b = ui.bubble;
      if (b.style.display === 'none') return;
      const w = b.offsetWidth, h = b.offsetHeight, G = 8;
      const at = (v, hz) => ({ v, hz, l: hz === 'right' ? x + 12 : x - 12 - w, t: v === 'above' ? y - 8 - h : y + 34 });
      const fits = (p) => p.l >= G && p.t >= G && p.l + w <= innerWidth - G && p.t + h <= innerHeight - G;
      const clear = (p) => !avoid || p.l + w <= avoid.l - 8 || p.l >= avoid.r + 8 || p.t + h <= avoid.t - 8 || p.t >= avoid.b + 8;
      // A target in the top bar: the answer bubble goes below it, so it does not hide the next menu links (S09).
      const top = avoid && avoid.t < 120;
      const tries = top ? [at('below', 'right'), at('below', 'left'), at('above', 'right'), at('above', 'left')] : [at('above', 'right'), at('above', 'left'), at('below', 'right'), at('below', 'left')];
      const p = tries.find((q) => fits(q) && clear(q)) || tries.find(fits) || tries[0];
      b.style.left = Math.max(G, Math.min(p.l, innerWidth - w - G)) + 'px';
      b.style.top = Math.max(G, Math.min(p.t, innerHeight - h - G)) + 'px';
      b.dataset.v = p.v; b.dataset.h = p.hz;
    }

    return {
      show({ jump = false } = {}) {
        if (!visible && jump && mode === 'follow') { const g = home(); x = g.x; y = g.y; vx = vy = 0; apply(); }
        visible = true; ui.buddy.classList.add('on'); apply(); kick();
      },
      hide() { visible = false; ui.buddy.classList.remove('on'); },
      isVisible: () => visible,
      pos: () => ({ x, y }),
      mode: () => mode,
      home, flyTo, mouseMove, placeBubble, kick, returnHome,
      mouse: () => mouse,
      tick(fn) { tickers.add(fn); kick(); return () => tickers.delete(fn); },
      onReturn(fn) { onReturn = fn; },
      follow() { if (flight) finishFlight(false); mode = 'follow'; kick(); },
      reduced,
    };
  }

  globalThis.TT_BUDDY = { create, REST_ANGLE };
})();
