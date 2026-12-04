// Shared mock helpers: a fake *.gov.my page behind the overlay, icons, ?lang=ms copy swap, and corner-mark placement.
// Static mocks only; the extension does not use this file.
const ICONS = {
  arrow: '<svg viewBox="0 0 26 26" class="tt-dock-arrow"><path d="M13 1 L21 25 L13 19 L5 25 Z" stroke="#faf9f5" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  mic: '<svg viewBox="0 0 24 24" class="tt-icon"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  keyboard: '<svg viewBox="0 0 24 24" class="tt-icon"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
  next: '<svg viewBox="0 0 24 24" class="tt-icon"><path d="M5 12h13M13 6l6 6-6 6"/></svg>',
  page: '<svg viewBox="0 0 24 24" class="tt-icon"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
  tick: '<svg viewBox="0 0 24 24" class="tt-icon" style="width:16px;height:16px;stroke-width:2.6"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  minus: '<svg viewBox="0 0 24 24" class="tt-icon"><path d="M6 12h12"/></svg>',
  close: '<svg viewBox="0 0 24 24" class="tt-icon"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  open: '<svg viewBox="0 0 24 24" class="tt-icon" style="width:18px;height:18px"><path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/></svg>',
};

const GOV = `
<header class="gov-top"><div class="gov-wrap"><div class="gov-crest"></div><div><b>Jabatan Contoh Malaysia</b><small>Portal Rasmi · mock.gov.my</small></div>
<nav><a>Utama</a><a>Perkhidmatan</a><a>Hubungi Kami</a><a>FAQ</a></nav></div></header>
<div class="gov-wrap gov-crumb">Utama › Perkhidmatan › Pembaharuan Lesen Memandu</div>
<main class="gov-wrap gov-main">
  <section class="gov-col">
    <h1>Pembaharuan Lesen Memandu</h1>
    <p>Sila log masuk untuk memperbaharui lesen memandu anda secara dalam talian. Pastikan maklumat anda adalah tepat.</p>
    <form class="gov-form" onsubmit="return false">
      <label>No. Kad Pengenalan <input placeholder="contoh: 800101-14-5678"></label>
      <label>Kata Laluan <input type="password"></label>
      <button id="target" type="button">Log Masuk</button>
      <a class="gov-link">Lupa kata laluan?</a>
    </form>
  </section>
  <aside class="gov-side"><h2>Maklumat</h2><ul><li>Bayaran pembaharuan</li><li>Dokumen diperlukan</li><li>Waktu operasi kaunter</li></ul></aside>
</main>
<div class="gov-chat">Tanya Kami</div>`;

document.body.insertAdjacentHTML('afterbegin', GOV);
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = ICONS[el.dataset.icon];
if (new URLSearchParams(location.search).get('lang') === 'ms') {
  document.documentElement.lang = 'ms';
  for (const el of document.querySelectorAll('[data-ms]')) el.textContent = el.dataset.ms;
}

// Four L-shaped corners at the target rect + pad, then the bubble above-right of them (spec S09 placement order).
function corner(x, y, rot) {
  const d = 'M2 18 V2 H18';
  return `<svg class="tt-corner" viewBox="0 0 20 20" style="left:${x}px;top:${y}px;transform:rotate(${rot}deg)"><path class="halo" d="${d}"/><path class="mark" d="${d}"/></svg>`;
}
window.placeMarks = function (sel, bubbleSel, pad = 6) {
  const r = document.querySelector(sel).getBoundingClientRect();
  const box = { left: r.left - pad, top: r.top - pad, width: r.width + 2 * pad, height: r.height + 2 * pad };
  const arm = Math.min(16, 0.25 * Math.min(box.width, box.height)), s = arm * 20 / 16, o = -2 * s / 20;
  const m = document.createElement('div');
  m.className = 'tt-marks tt';
  Object.assign(m.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
  m.innerHTML = corner(o, o, 0) + corner(box.width - s - o, o, 90) + corner(box.width - s - o, box.height - s - o, 180) + corner(o, box.height - s - o, 270);
  m.querySelectorAll('.tt-corner').forEach((c) => { c.style.width = c.style.height = s + 'px'; });
  document.body.appendChild(m);
  if (bubbleSel) {
    const b = document.querySelector(bubbleSel), bh = b.offsetHeight;
    b.style.left = Math.min(box.left + box.width * 0.5, innerWidth - b.offsetWidth - 8) + 'px';
    b.style.top = Math.max(8, box.top - 12 - bh - 6) + 'px';
  }
};
