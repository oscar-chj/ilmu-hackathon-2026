// The buddy exists only in flight (docs/ux-spec.md S08): the arrowhead leaves the thinking pill, flies to the target in 600 ms, and is
// gone when it lands (content.js then draws the corner marks). With nothing to point at, it never appears. No idle follow, no spring.
// Also a small frame loop (tick) that content.js and bubble.js use for things that need every frame: the marks following scroll, the waveform.
//
// The flight curve and easing are adapted from Clicky (MIT, Farza), OverlayWindow.swift:508-522 and animateBezierFlightArc:
// a quadratic bezier whose control point is raised above the midpoint, smoothstep 3t^2 - 2t^3, the arrow turned to the
// curve's tangent, and a small scale pulse mid-flight. Tuntun uses a fixed 600 ms, a smaller arc and a smaller pulse.
// Classic script: it sets globalThis.TT_BUDDY.
(() => {
  const FLIGHT_MS = 600;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smooth = (t) => t * t * (3 - 2 * t);
  const turn = (a, b) => ((b - a + 540) % 360) - 180; // shortest signed angle from a to b

  function create(ui) {
    let flight = null, raf = 0, last = 0;
    const tickers = new Set(); // fn(dt) -> true while it still needs frames
    const frames = []; // test hook: every flight frame { x, y }, so a test can prove the flight is drawn over many frames
    const apply = (x, y, angle, scale) => { ui.buddy.style.transform = `translate(${x - 13}px,${y - 1}px) rotate(${angle}deg) scale(${scale})`; };

    function kick() { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }

    function stepFlight(ts) {
      const f = flight;
      if (!f.t0) f.t0 = ts;
      const t = Math.min(1, (ts - f.t0) / FLIGHT_MS), s = smooth(t);
      const p0 = f.from, p2 = f.fn();
      const d = Math.hypot(p2.x - p0.x, p2.y - p0.y), lift = Math.min(0.15 * d, 60);
      const p1 = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 - lift };
      const u = 1 - s;
      const x = u * u * p0.x + 2 * u * s * p1.x + s * s * p2.x, y = u * u * p0.y + 2 * u * s * p1.y + s * s * p2.y;
      const dx = 2 * u * (p1.x - p0.x) + 2 * s * (p2.x - p1.x), dy = 2 * u * (p1.y - p0.y) + 2 * s * (p2.y - p1.y);
      const tangent = Math.atan2(dy, dx) * 180 / Math.PI + 90;
      const end = p2.angle ?? tangent;
      const angle = t < 0.85 ? tangent : tangent + turn(tangent, end) * smooth((t - 0.85) / 0.15);
      apply(x, y, angle, 1 + 0.12 * Math.sin(Math.PI * t));
      frames.push({ x, y });
      if (t >= 1) land(true);
    }

    function land(ok) {
      const f = flight; flight = null;
      ui.buddy.hidden = true;
      f?.res(ok);
    }

    function frame(ts) {
      raf = 0;
      const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016); last = ts;
      let more = false;
      if (flight) { stepFlight(ts); more = !!flight; }
      for (const fn of [...tickers]) if (fn(dt, ts)) more = true;
      if (more) raf = requestAnimationFrame(frame);
    }

    // Fly from `from` ({x,y}) to fn() ({x,y,angle}), called every frame so a target that scrolls is followed. Resolves true on landing,
    // false if cancelled. With reduced motion there is no path: it resolves at once and the caller fades the marks in.
    function fly(from, fn) {
      if (flight) land(false);
      frames.length = 0;
      if (reduced()) return Promise.resolve(true);
      return new Promise((res) => {
        flight = { from, fn, res, t0: 0 };
        const p = fn();
        apply(from.x, from.y, p.angle ?? 0, 1);
        ui.buddy.hidden = false;
        kick();
      });
    }

    return {
      fly, kick, reduced, frames,
      cancel() { if (flight) land(false); ui.buddy.hidden = true; },
      flying: () => !!flight,
      tick(fn) { tickers.add(fn); kick(); return () => tickers.delete(fn); },
    };
  }

  globalThis.TT_BUDDY = { create };
})();
