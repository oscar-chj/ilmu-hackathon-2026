// Small helpers shared by the Tuntun tests.
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(fn, ms = 6000) {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) { try { v = await fn(); if (v) return v; } catch { /* retry */ } await sleep(100); }
  return v;
}

// check/info print one line each; done() prints PASS or FAIL and exits.
export function reporter() {
  let failures = 0;
  return {
    check(cond, msg) { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failures++; },
    info(msg) { console.log(`info ${msg}`); },
    done() { console.log(failures ? `FAIL (${failures})` : 'PASS'); process.exit(failures ? 1 : 0); },
  };
}
