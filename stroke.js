// Stroke section: six simulations for a lesson on stroke. The circle of Willis with
// clickable blockages, a ruptured plaque, an embolus from the heart in atrial
// fibrillation, a paradoxical embolus through a PFO, a hemorrhage inside the rigid
// skull, and a thrombectomy compared with a coronary stent. Loaded on first open.

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const rnd = (a, b) => a + Math.random() * (b - a);

function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}
// A ready-made illustration from assets/stroke (credits at the bottom of the page)
function img(parent, file, x, y, width, height, attrs = {}) {
  return el('image', { href: `assets/stroke/${file}`, x, y, width, height, preserveAspectRatio: 'none', ...attrs }, parent);
}
function txt(parent, x, y, text, attrs = {}) {
  const t = el('text', { x, y, ...attrs }, parent);
  t.textContent = text;
  return t;
}

function seg(box, onPick) {
  box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    box.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
    onPick(b.dataset);
  }));
}

function status(box, html, kind = '') {
  box.innerHTML = html;
  box.className = 'st-status' + (kind ? ' ' + kind : '');
}

const isVisible = () => !$('section-stroke').hidden;
const onScreen = node => isVisible() && !node.closest('.rx-page').hidden;

// One animation loop for the whole section; each simulation runs only while on screen
const tickers = [];
function addTicker(node, fn) { tickers.push({ node, fn }); }
let lastT = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0);
  lastT = now;
  for (const t of tickers) if (onScreen(t.node)) t.fn(dt, now);
  requestAnimationFrame(loop);
}

// ─────────────────────── Paths and flowing blood ───────────────────────
// A hidden SVG to measure path lengths in
let measureSvg = null;
function track(d, step = 2) {
  if (!measureSvg) {
    measureSvg = el('svg', { width: 0, height: 0, style: 'position:absolute;visibility:hidden' });
    document.body.appendChild(measureSvg);
  }
  const p = el('path', { d }, measureSvg);
  const L = p.getTotalLength(), pts = [];
  for (let s = 0; s <= L; s += step) pts.push(p.getPointAtLength(s));
  pts.push(p.getPointAtLength(L));
  p.remove();
  function at(s) {
    const i = clamp(s / step, 0, pts.length - 1), k = Math.floor(i), f = i - k;
    const a = pts[k], b = pts[Math.min(k + 1, pts.length - 1)];
    const c = pts[Math.min(k + 2, pts.length - 1)], z = pts[Math.max(k - 1, 0)];
    return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), ang: Math.atan2(c.y - z.y, c.x - z.x) };
  }
  // Distance along the path closest to a point
  function nearest(x, y) {
    let best = 0, bd = Infinity;
    pts.forEach((q, i) => { const d2 = (q.x - x) ** 2 + (q.y - y) ** 2; if (d2 < bd) { bd = d2; best = i; } });
    return { s: Math.min(best * step, L), d: Math.sqrt(bd) };
  }
  return { d, L, at, nearest };
}

// Particles that ride along a track. `on`: blood is coming in at the start.
// `block`: a distance along the track where nothing passes; particles pile up behind it.
// `dir` -1 runs the track backwards.
class Flow {
  constructor(parent, tr, { n, speed = 70, r = 2.6, color = '#fee2e2', gap = 7 } = {}) {
    this.t = tr; this.speed = speed; this.gap = gap;
    this.on = true; this.block = null; this.dir = 1; this.spawn = 0;
    this.g = el('g', {}, parent);
    const count = n ?? Math.max(3, Math.round(tr.L / 20));
    this.p = Array.from({ length: count }, (_, i) => ({ s: (i / count) * tr.L, alive: true, c: el('circle', { r, fill: color }, this.g) }));
  }
  reset() { this.p.forEach((q, i) => { q.s = (i / this.p.length) * this.t.L; q.alive = this.on; }); }
  tick(dt) {
    const L = this.t.L, v = this.speed * dt;
    const B = this.block == null ? null : (this.dir > 0 ? this.block : L - this.block);
    let limit = B;
    this.spawn -= dt;
    for (const q of [...this.p].sort((a, b) => b.s - a.s)) {
      if (!q.alive) {
        if (this.on && this.spawn <= 0) { q.alive = true; q.s = 0; this.spawn = this.gap * 2.4 / this.speed; }
        continue;
      }
      if (B != null && q.s <= B) {
        q.s = Math.max(q.s, Math.min(q.s + v, limit - this.gap));
        limit = q.s;
      } else {
        q.s += v;
        if (q.s > L) {
          if (this.on && this.spawn <= 0) { q.s -= L; this.spawn = this.gap * 1.2 / this.speed; }
          else q.alive = false;
        }
      }
    }
    for (const q of this.p) {
      if (!q.alive) { q.c.setAttribute('display', 'none'); continue; }
      const pt = this.t.at(this.dir > 0 ? q.s : L - q.s);
      q.c.removeAttribute('display');
      q.c.setAttribute('cx', pt.x.toFixed(1));
      q.c.setAttribute('cy', pt.y.toFixed(1));
    }
  }
}

// A clot blob drawn across a vessel at a point, aligned with it
function clotShape(parent, size = 1) {
  const g = el('g', {}, parent);
  el('ellipse', { rx: 9 * size, ry: 7 * size, fill: '#3f0d0d', stroke: '#1c0505', 'stroke-width': 1.5 }, g);
  for (const [x, y] of [[-3, -2], [3, 1], [-1, 3]]) el('circle', { cx: x * size, cy: y * size, r: 1.6 * size, fill: '#7f1d1d' }, g);
  return g;
}

// Time since blood stopped reaching part of the brain, and the neurons lost meanwhile
// (Saver 2006: about 1.9 million per minute in a large untreated ischemic stroke)
function neuronClock() {
  let since = null;
  return {
    start() { if (since == null) since = performance.now(); },
    stop() { since = null; },
    get running() { return since != null; },
    text() {
      if (since == null) return '';
      const s = (performance.now() - since) / 1000, m = Math.floor(s / 60), ss = Math.floor(s % 60);
      const lost = s * 32000;
      const n = lost >= 1e6 ? `${(lost / 1e6).toFixed(1)} מיליון` : `${Math.round(lost / 1000)} אלף`;
      return `⏱️ <b>${m}:${String(ss).padStart(2, '0')}</b> בלי דם · כ־<b>${n}</b> תאי עצב אבדו`;
    },
  };
}

// Brain folds (sulci) for a drawn brain: the zero line of a smooth wavy field makes a maze
// of folds, like a real cortex. A fixed seed keeps the pattern the same on every visit.
function foldsPath(x0, y0, x1, y1, seed, step = 4) {
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const waves = Array.from({ length: 9 }, () => {
    const ang = rand() * Math.PI, k = (2 * Math.PI) / (34 + rand() * 22);
    return { kx: k * Math.cos(ang), ky: k * Math.sin(ang), ph: rand() * 6.3, a: 0.6 + rand() * 0.6 };
  });
  const field = (x, y) => waves.reduce((v, w) => v + w.a * Math.sin(w.kx * x + w.ky * y + w.ph), 0);
  let d = '';
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
    const c = [field(x, y), field(x + step, y), field(x + step, y + step), field(x, y + step)];
    const cut = [];
    for (const [i, j, ax, ay, bx, by] of [[0, 1, x, y, x + step, y], [1, 2, x + step, y, x + step, y + step], [3, 2, x, y + step, x + step, y + step], [0, 3, x, y, x, y + step]]) {
      if ((c[i] > 0) !== (c[j] > 0)) { const f = c[i] / (c[i] - c[j]); cut.push([ax + (bx - ax) * f, ay + (by - ay) * f]); }
    }
    for (let k = 0; k + 1 < cut.length; k += 2) d += `M${cut[k][0].toFixed(1)},${cut[k][1].toFixed(1)}L${cut[k + 1][0].toFixed(1)},${cut[k + 1][1].toFixed(1)}`;
  }
  return d;
}

// ─────────────────────── Sub-pages ───────────────────────
const PAGES = ['map', 'plaque', 'afib', 'pfo', 'bleed'];
function initPages() {
  const tabs = $('st-tabs'), pager = $('st-pager');
  const pages = [...$('section-stroke').querySelectorAll('.rx-page')];
  const label = p => tabs.querySelector(`[data-page="${p}"]`).textContent;
  const fromHash = () => (PAGES.includes(location.hash.split('/')[1]) ? location.hash.split('/')[1] : 'map');
  function show(p, scroll) {
    pages.forEach(pg => { pg.hidden = pg.dataset.page !== p; });
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.page === p));
    tabs.querySelector('.active').scrollIntoView({ inline: 'nearest', block: 'nearest' });
    const i = PAGES.indexOf(p), prev = PAGES[i - 1], next = PAGES[i + 1];
    pager.innerHTML =
      (prev ? `<button class="small-btn" data-page="${prev}">→ ${label(prev)}</button>` : '<span></span>') +
      (next ? `<button class="small-btn" data-page="${next}">${label(next)} ←</button>` : '<span></span>');
    if (location.hash !== '#stroke/' + p) history.replaceState(null, '', '#stroke/' + p);
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (b) show(b.dataset.page, true); });
  pager.addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (b) show(b.dataset.page, true); });
  window.addEventListener('hashchange', () => { if (location.hash.startsWith('#stroke')) show(fromHash(), true); });
  show(fromHash());
}

// ═══════════════════════ 1. The circle of Willis ═══════════════════════
// Viewed from above with the nose up, so the patient's left is on the viewer's left.
const TERR = {
  tACA_L: { name: 'האזור הקדמי־אמצעי, שמאל', fn: 'חולשה ברגל <b>ימין</b>', color: '#60a5fa' },
  tACA_R: { name: 'האזור הקדמי־אמצעי, ימין', fn: 'חולשה ברגל <b>שמאל</b>', color: '#60a5fa' },
  tMCA_L: { name: 'הצד של המוח, שמאל', fn: 'חולשה בפנים וביד <b>ימין</b>, וקושי לדבר ולהבין (מרכזי השפה בצד שמאל)', color: '#c084fc' },
  tMCA_R: { name: 'הצד של המוח, ימין', fn: 'חולשה בפנים וביד <b>שמאל</b>, ו"שכחה" של כל הצד השמאלי של העולם', color: '#c084fc' },
  tPCA_L: { name: 'האזור האחורי, שמאל', fn: 'לא רואים את הצד ה<b>ימני</b> של העולם', color: '#34d399' },
  tPCA_R: { name: 'האזור האחורי, ימין', fn: 'לא רואים את הצד ה<b>שמאלי</b> של העולם', color: '#34d399' },
  BS: { name: 'גזע המוח והמוח הקטן', fn: 'הכרה, נשימה, בליעה ושיווי משקל. <b>מצב חירום חמור במיוחד</b>', color: '#fbbf24' },
};
// from, to, path, kind (src = from the neck, comm = communicating artery), name
const EDGES = [
  ['ICA_L', 'sICA_L', 'ICL', 'M60,458 C70,340 140,262 185,190', 'src', 'עורק התרדמה הפנימי, שמאל'],
  ['ICA_R', 'sICA_R', 'ICR', 'M460,458 C450,340 380,262 335,190', 'src', 'עורק התרדמה הפנימי, ימין'],
  ['V_L', 'sV_L', 'JV', 'M234,458 C236,430 250,414 260,402', 'src', 'העורק החולייתי, שמאל'],
  ['V_R', 'sV_R', 'JV', 'M286,458 C284,430 270,414 260,402', 'src', 'העורק החולייתי, ימין'],
  ['BAS', 'JV', 'BT', 'M260,402 L260,302', 'main', 'העורק הבזילרי'],
  ['P1_L', 'BT', 'PL', 'M260,302 L205,276', 'main', 'עורק המוח האחורי (תחילתו), שמאל'],
  ['P1_R', 'BT', 'PR', 'M260,302 L315,276', 'main', 'עורק המוח האחורי (תחילתו), ימין'],
  ['PCOM_L', 'ICL', 'PL', 'M185,190 L205,276', 'comm', 'העורק המקשר האחורי, שמאל'],
  ['PCOM_R', 'ICR', 'PR', 'M335,190 L315,276', 'comm', 'העורק המקשר האחורי, ימין'],
  ['A1_L', 'ICL', 'AL', 'M185,190 L232,128', 'main', 'עורק המוח הקדמי (תחילתו), שמאל'],
  ['A1_R', 'ICR', 'AR', 'M335,190 L288,128', 'main', 'עורק המוח הקדמי (תחילתו), ימין'],
  ['ACOM', 'AL', 'AR', 'M232,128 L288,128', 'comm', 'העורק המקשר הקדמי'],
  ['ACA_L', 'AL', 'tACA_L', 'M232,128 C228,90 226,60 226,26', 'main', 'עורק המוח הקדמי, שמאל'],
  ['ACA_R', 'AR', 'tACA_R', 'M288,128 C292,90 294,60 294,26', 'main', 'עורק המוח הקדמי, ימין'],
  ['MCA_L', 'ICL', 'tMCA_L', 'M185,190 C140,186 90,172 40,168', 'main', 'עורק המוח האמצעי, שמאל'],
  ['MCA_R', 'ICR', 'tMCA_R', 'M335,190 C380,186 430,172 480,168', 'main', 'עורק המוח האמצעי, ימין'],
  ['PCA_L', 'PL', 'tPCA_L', 'M205,276 C190,330 172,380 152,428', 'main', 'עורק המוח האחורי, שמאל'],
  ['PCA_R', 'PR', 'tPCA_R', 'M315,276 C330,330 348,380 368,428', 'main', 'עורק המוח האחורי, ימין'],
];
const SOURCES = ['sICA_L', 'sICA_R', 'sV_L', 'sV_R'];

function initMap() {
  const svg = $('st-map-svg'), bsvg = $('st-brain-svg'), stat = $('st-map-status');
  const clock = neuronClock();

  // The underside of a real brain behind the arteries (the circle sits right there)
  img(svg, 'brain-under.webp', 66, 8, 388, 462, { opacity: 0.5 });
  // Orientation and names
  txt(svg, 260, 14, '↑ קדימה (מצח)', { 'text-anchor': 'middle', class: 'small' });
  txt(svg, 12, 40, 'שמאל', { class: 'st-side-lbl', 'text-anchor': 'start' });
  txt(svg, 508, 40, 'ימין', { class: 'st-side-lbl', 'text-anchor': 'end' });
  const ring = el('circle', { cx: 260, cy: 205, r: 96, fill: 'none', stroke: 'var(--border-strong)', 'stroke-dasharray': '3 6' }, svg);
  ring.setAttribute('opacity', 0.7);
  txt(svg, 260, 222, 'מעגל וויליס', { 'text-anchor': 'middle', class: 'st-lbl-muted' });

  const edges = EDGES.map(([id, from, to, d, kind, name]) => {
    const tr = track(d);
    const g = el('g', { class: 'st-artery' }, svg);
    const w = kind === 'comm' ? 6 : 9;
    el('path', { d, class: 'st-tube-out', 'stroke-width': w + 4 }, g);
    const tube = el('path', { d, class: 'st-tube', 'stroke-width': w }, g);
    const dead = el('path', { d, class: 'st-tube-dead', 'stroke-width': w }, g);
    const flow = new Flow(g, tr, { r: kind === 'comm' ? 1.9 : 2.4, speed: 62 });
    const clot = clotShape(g, kind === 'comm' ? 0.8 : 1);
    clot.setAttribute('display', 'none');
    const hit = el('path', { d, class: 'st-hit' }, g);
    el('title', {}, hit).textContent = name + ' · לחצו לחסימה';
    const e = { id, from, to, kind, name, tr, tube, dead, flow, clot, hit, block: null };
    hit.addEventListener('click', ev => {
      const r = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
      const x = ((ev.clientX - r.left) / r.width) * vb.width, y = ((ev.clientY - r.top) / r.height) * vb.height;
      e.block = e.block == null ? clamp(tr.nearest(x, y).s, tr.L * 0.12, tr.L * 0.88) : null;
      update();
    });
    return e;
  });
  const byId = Object.fromEntries(edges.map(e => [e.id, e]));
  // The end of each artery gets a dot in the colour of the brain area it feeds
  for (const e of edges) if (TERR[e.to]) {
    const p = e.tr.at(e.tr.L);
    el('circle', { cx: p.x, cy: p.y, r: 7, fill: TERR[e.to].color, stroke: '#fff', 'stroke-width': 2 }, svg);
  }
  for (const [x, y, t] of [[112, 466, 'עורק התרדמה'], [408, 466, 'עורק התרדמה'], [260, 470, 'חולייתיים'], [300, 356, 'בזילרי'], [196, 22, 'קדמי'], [324, 22, 'קדמי'], [56, 156, 'אמצעי'], [464, 156, 'אמצעי'], [128, 438, 'אחורי'], [392, 438, 'אחורי']]) {
    txt(svg, x, y, t, { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  }

  // ── The brain from above ──
  const defs = el('defs', {}, bsvg);
  const hatch = el('pattern', { id: 'st-hatch', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
  el('rect', { width: 8, height: 8, fill: '#94a3b8' }, hatch);
  el('rect', { width: 3, height: 8, fill: '#334155' }, hatch);
  const clipL = el('clipPath', { id: 'st-hemiL' }, defs);
  el('path', { d: 'M178,18 C90,18 28,95 28,210 C28,320 90,402 178,402 Z' }, clipL);
  const clipR = el('clipPath', { id: 'st-hemiR' }, defs);
  el('path', { d: 'M182,18 C270,18 332,95 332,210 C332,320 270,402 182,402 Z' }, clipR);
  // Hemispheres in the same drawn style as the other illustrations
  const HEMI = 'M178,18 C90,18 28,95 28,210 C28,320 90,402 178,402 Z M182,18 C270,18 332,95 332,210 C332,320 270,402 182,402 Z';
  el('path', { d: HEMI, fill: '#f0e1df' }, bsvg);
  const zones = {};
  function zone(id, d, clip) {
    const g = el('g', { 'clip-path': `url(#${clip})` }, bsvg);
    zones[id] = el('path', { d, class: 'st-zone st-zone-img' }, g);
  }
  zone('tMCA_L', 'M0,0 H180 V420 H0 Z', 'st-hemiL');
  zone('tACA_L', 'M180,10 C150,26 140,80 142,150 C144,220 158,268 180,292 Z', 'st-hemiL');
  zone('tPCA_L', 'M180,292 C140,300 80,300 10,252 L10,420 L180,420 Z', 'st-hemiL');
  zone('tMCA_R', 'M180,0 H360 V420 H180 Z', 'st-hemiR');
  zone('tACA_R', 'M180,10 C210,26 220,80 218,150 C216,220 202,268 180,292 Z', 'st-hemiR');
  zone('tPCA_R', 'M180,292 C220,300 280,300 350,252 L350,420 L180,420 Z', 'st-hemiR');
  const folds = [foldsPath(24, 14, 182, 406, 11)];
  for (const [clip, tf] of [['st-hemiL', ''], ['st-hemiR', 'translate(360,0) scale(-1,1)']]) {
    const g = el('g', { 'clip-path': `url(#${clip})` }, bsvg);
    const gg = el('g', { transform: tf, fill: 'none', stroke: '#8b5e4f', 'stroke-width': 1.6, 'stroke-linecap': 'round', opacity: 0.7 }, g);
    for (const d of folds) el('path', { d }, gg);
  }
  el('path', { d: HEMI, fill: 'none', stroke: '#7c4a3c', 'stroke-width': 2.2 }, bsvg);
  zones.BS = el('rect', { x: 130, y: 412, width: 100, height: 44, rx: 14, class: 'st-zone' }, bsvg);
  txt(bsvg, 180, 439, 'גזע המוח', { 'text-anchor': 'middle', class: 'st-zone-lbl' });
  const zl = (x, y, t) => txt(bsvg, x, y, t, { 'text-anchor': 'middle', class: 'st-zone-lbl' });
  zl(85, 205, '✋ יד ימין'); zl(85, 225, '🗣️ דיבור');
  zl(275, 205, '✋ יד שמאל'); zl(275, 225, '🧭 קשב');
  zl(160, 150, '🦵'); zl(200, 150, '🦵');
  zl(100, 360, '👁️'); zl(260, 360, '👁️');
  txt(bsvg, 180, 12, '↑ מצח', { 'text-anchor': 'middle', class: 'small' });
  txt(bsvg, 8, 30, 'שמאל', { class: 'st-side-lbl', 'text-anchor': 'start' });
  txt(bsvg, 352, 30, 'ימין', { class: 'st-side-lbl', 'text-anchor': 'end' });

  // ── Where does the blood get to? ──
  // First without the communicating arteries (normal flow), then let them carry blood
  // to whatever is still missing: that is the bypass the circle gives.
  function solve() {
    const reached = new Map(); // node → phase
    const used = new Map();    // edge id → { dir, collateral }
    const open = edges.filter(e => e.block == null);
    let frontier = [];
    SOURCES.forEach(s => reached.set(s, 1));
    for (const e of open) if (e.kind === 'src') {
      used.set(e.id, { dir: 1, collateral: false });
      if (!reached.has(e.to)) { reached.set(e.to, 1); frontier.push(e.to); }
    }
    for (const phase of [1, 2]) {
      if (phase === 2) frontier = [...reached.keys()];
      while (frontier.length) {
        const n = frontier.shift();
        for (const e of open) {
          if (phase === 1 && e.kind === 'comm') continue;
          const other = e.from === n ? e.to : e.to === n ? e.from : null;
          if (!other || reached.has(other)) continue;
          if (SOURCES.includes(other)) continue;
          reached.set(other, phase);
          used.set(e.id, { dir: e.from === n ? 1 : -1, collateral: phase === 2 });
          frontier.push(other);
        }
      }
    }
    return { reached, used };
  }

  function update() {
    const { reached, used } = solve();
    for (const e of edges) {
      const u = used.get(e.id);
      e.tube.classList.toggle('collateral', !!u?.collateral && e.kind === 'comm');
      e.clot.setAttribute('display', e.block == null ? 'none' : '');
      if (e.block != null) {
        const p = e.tr.at(e.block);
        e.clot.setAttribute('transform', `translate(${p.x},${p.y}) rotate(${(p.ang * 180) / Math.PI})`);
        // Blood comes from whichever end still has it
        const fromIn = reached.has(e.from), toIn = reached.has(e.to);
        e.flow.dir = fromIn || !toIn ? 1 : -1;
        e.flow.on = fromIn || toIn;
        e.flow.block = e.block;
        const B = e.block, L = e.tr.L;
        // grey the stretch past the clot, unless blood reaches it from the other side
        const otherIn = e.flow.dir > 0 ? toIn : fromIn;
        if (otherIn) e.dead.setAttribute('stroke-dasharray', '0 99999');
        else e.dead.setAttribute('stroke-dasharray', e.flow.dir > 0 ? `0 ${B} ${L}` : `${B} ${L}`);
        e.tube.classList.toggle('dry', !e.flow.on);
      } else {
        e.flow.block = null;
        e.flow.on = !!u;
        e.flow.dir = u ? u.dir : 1;
        e.dead.setAttribute('stroke-dasharray', '0 99999');
        // an artery with blood at either end is full, even if nothing needs to flow through it
        e.tube.classList.toggle('dry', !u && !reached.has(e.from) && !reached.has(e.to));
      }
    }
    const bsOk = used.has('BAS') && byId.BAS.block == null;
    const lost = Object.keys(TERR).filter(t => (t === 'BS' ? !bsOk : !reached.has(t)));
    for (const [t, z] of Object.entries(zones)) {
      const ok = !lost.includes(t);
      z.style.fill = ok ? TERR[t].color : 'url(#st-hatch)';
      z.classList.toggle('lost', !ok);
    }
    const collat = [...used.values()].some(u => u.collateral);
    const blocked = edges.filter(e => e.block != null);
    if (lost.length) clock.start(); else clock.stop();
    let html;
    if (!blocked.length) html = '✅ כל העורקים פתוחים, וכל המוח מקבל דם. לחצו על עורק כדי לחסום אותו.';
    else if (!lost.length) {
      html = collat
        ? '🔄 <b>מעגל וויליס עקף את החסימה!</b> הדם הגיע מצד אחר דרך העורקים המקשרים (בכתום), וכל המוח עדיין מקבל דם.'
        : '✅ החסימה לא עצרה את הדם לאף אזור.';
    } else {
      html = `<b>אזורים בלי דם:</b><ul>${lost.map(t => `<li><span class="st-dot" style="--c:${TERR[t].color}"></span>${TERR[t].name}: ${TERR[t].fn}</li>`).join('')}</ul>`;
      if (collat) html += '<p>🔄 חלק מהמוח ניצל בזכות עקיפה דרך מעגל וויליס (בכתום).</p>';
      html += `<p class="st-clock" id="st-map-clock">${clock.text()}</p>`;
    }
    status(stat, html, lost.length ? 'bad' : collat ? 'warn' : 'good');
  }

  const PRESETS = { mca: [['MCA_L', 0.45]], ica: [['ICA_L', 0.45]], ica2: [['ICA_L', 0.45], ['ICA_R', 0.45]], bas: [['BAS', 0.5]], none: [] };
  document.querySelector('.st-presets').addEventListener('click', ev => {
    const b = ev.target.closest('[data-preset]');
    if (!b) return;
    edges.forEach(e => { e.block = null; });
    for (const [id, f] of PRESETS[b.dataset.preset]) byId[id].block = byId[id].tr.L * f;
    update();
  });

  update();
  edges.forEach(e => e.flow.reset());
  let acc = 0;
  addTicker(svg, dt => {
    edges.forEach(e => e.flow.tick(dt));
    acc += dt;
    if (acc > 0.5 && clock.running) { acc = 0; const c = $('st-map-clock'); if (c) c.innerHTML = clock.text(); }
  });
}

// ═══════════════════════ 2. A plaque that ruptures ═══════════════════════
// A lengthwise cut through an artery. Blood flows left to right.
function initPlaque() {
  const svg = $('st-plq-svg'), stat = $('st-plq-status'), stepsBox = $('st-plq-steps');
  const play = $('st-plq-play'), next = $('st-plq-next'), embBtn = $('st-plq-emb');
  const STEPS = ['עורק עם רובד', 'הרובד נקרע', 'טסיות נצמדות', 'קריש גדל', 'הזרימה נעצרה'];
  const CAP = [
    'בדופן העורק הצטבר <b>רובד</b>: שומן וכולסטרול מתחת לשכבה דקה (צהוב). העורק צר יותר, אבל הדם עדיין עובר, ואפילו מהר יותר במקום הצר.',
    'השכבה הדקה שמכסה את הרובד <b>נקרעת</b>. התוכן של הרובד נחשף לדם, והגוף "חושב" שיש פצע שצריך לסגור.',
    '<b>טסיות</b> (סגול) שעוברות ליד הקרע נדבקות אליו, אחת אחרי השנייה. זה בדיוק מה שהן עושות כשנחתכים באצבע.',
    'חוטים של <b>פיברין</b> נוצרים בין הטסיות ולוכדים תאי דם אדומים. הקריש גדל, והמעבר הולך ונסגר.',
    '<b>העורק נחסם.</b> שום דם לא עובר. כל מה שמאחורי החסימה (מימין) לא מקבל חמצן.',
  ];
  const W = 800, TOP = 82, BOT = 248, CX = 390, FULL = 96, HALF = 72;
  const bump = u => (Math.abs(u) >= 1 ? 0 : (Math.cos(Math.PI * u) + 1) / 2);
  const plaqueH = x => 72 * bump((x - CX) / 108);
  let clotH = 0, stage = 0, crack = 0, auto = false, stageT = 0, emb = null, embMsg = false;
  const clotAt = x => clotH * bump((x - CX - 4) / HALF);
  const floorY = x => BOT - plaqueH(x) - clotAt(x);
  const openAt = x => floorY(x) - TOP;
  const clock = neuronClock();

  // Tissue, walls and plasma
  el('rect', { x: 0, y: 14, width: W, height: 302, fill: '#fce7f3' }, svg);
  el('rect', { x: 0, y: 56, width: W, height: TOP - 56, fill: '#f9a8d4' }, svg);
  el('rect', { x: 0, y: BOT, width: W, height: 274 - BOT, fill: '#f9a8d4' }, svg);
  el('rect', { x: 0, y: TOP, width: W, height: BOT - TOP, fill: '#fff1f2' }, svg);
  el('line', { x1: 0, y1: TOP, x2: W, y2: TOP, stroke: '#ec4899', 'stroke-width': 2 }, svg);
  el('line', { x1: 0, y1: BOT, x2: W, y2: BOT, stroke: '#ec4899', 'stroke-width': 2 }, svg);
  txt(svg, 80, 40, 'דופן העורק', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 400, 300, 'רובד שומני', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 760, 40, '← כיוון הזרימה', { 'text-anchor': 'middle', class: 'st-lbl-muted' });

  // Plaque: fatty core under a thin cap
  let pd = `M${CX - 108},${BOT}`;
  for (let x = CX - 108; x <= CX + 108; x += 4) pd += ` L${x},${BOT - plaqueH(x)}`;
  pd += ` L${CX + 108},${BOT} Z`;
  el('path', { d: pd, fill: '#fde68a' }, svg);
  const core = el('ellipse', { cx: CX, cy: BOT - 30, rx: 55, ry: 20, fill: '#fbbf24', opacity: 0.55 }, svg);
  let cap = '';
  for (let x = CX - 108; x <= CX + 108; x += 4) cap += `${cap ? ' L' : 'M'}${x},${BOT - plaqueH(x)}`;
  const capPath = el('path', { d: cap, fill: 'none', stroke: '#fffbeb', 'stroke-width': 5, 'stroke-linecap': 'round' }, svg);
  capPath.setAttribute('stroke-dasharray', '9999 0');
  const crackPath = el('path', { d: `M${CX - 6},${BOT - 72} L${CX + 4},${BOT - 58} L${CX - 4},${BOT - 46} L${CX + 6},${BOT - 34}`, fill: 'none', stroke: '#92400e', 'stroke-width': 3, 'stroke-linecap': 'round' }, svg);
  crackPath.setAttribute('stroke-dasharray', '60');
  crackPath.setAttribute('stroke-dashoffset', '60');

  // The clot: a mound on the plaque, with stuck platelets, fibrin and trapped red cells
  const clotG = el('g', {}, svg);
  const clotPath = el('path', { d: '', fill: '#991b1b', stroke: '#450a0a', 'stroke-width': 1.5 }, clotG);
  const fibrinG = el('g', { stroke: '#fecaca', 'stroke-width': 1.2, opacity: 0.75 }, clotG);
  const bitsG = el('g', {}, clotG);
  const fibrin = [], bits = [];
  const placeInClot = (u, v) => { const x = CX + 4 + u * HALF * 0.9; return { x, y: BOT - plaqueH(x) - v * clotAt(x) }; };

  // Blood: red cells and platelets
  const cellsG = el('g', {}, svg);
  const cells = Array.from({ length: 80 }, (_, i) => newCell(i < 62 ? 'rbc' : 'plt', rnd(-20, W)));
  function newCell(type, x = rnd(-60, -5)) {
    const c = { type, x, f: rnd(0.06, 0.94), node: null };
    c.node = type === 'rbc'
      ? el('ellipse', { rx: 7, ry: 3.8, fill: '#ef4444', stroke: '#b91c1c', 'stroke-width': 1 }, cellsG)
      : el('circle', { r: 2.8, fill: '#a855f7' }, cellsG);
    return c;
  }
  const embG = el('g', { display: 'none' }, svg);
  const embBlob = el('g', {}, embG);
  el('path', { d: 'M-14,0 C-12,-10 8,-12 14,-3 C18,6 4,12 -6,10 C-14,8 -16,4 -14,0 Z', fill: '#991b1b', stroke: '#450a0a', 'stroke-width': 1.5 }, embBlob);
  el('rect', { x: -44, y: -46, width: 88, height: 24, rx: 8, fill: '#fff', stroke: '#b91c1c', 'stroke-width': 1.5 }, embG);
  txt(embG, 0, -29, 'תסחיף ← למוח', { 'text-anchor': 'middle', style: 'font-size:13px;font-weight:800;fill:#b91c1c' });

  const badge = el('g', {}, svg);
  el('rect', { x: 610, y: 88, width: 180, height: 36, rx: 10, fill: '#fff', stroke: '#e2e8f0' }, badge);
  const badgeT = txt(badge, 700, 111, '', { 'text-anchor': 'middle', style: 'font-size:13px;font-weight:700' });

  stepsBox.innerHTML = STEPS.map((s, i) => `<span data-i="${i}">${i + 1}. ${s}</span>`).join('');
  function setStage(n) {
    stage = n; stageT = 0;
    stepsBox.querySelectorAll('span').forEach((sp, i) => { sp.classList.toggle('now', i === n); sp.classList.toggle('done', i < n); });
    embMsg = false;
    if (n >= 1) capPath.setAttribute('stroke-dasharray', `${CX - 8 - (CX - 108) + 40} 22 9999`);
    if (n === 4) { clotH = FULL; clock.start(); }
    next.disabled = n === 4;
    render();
  }
  function render() {
    let d = '', top = [];
    for (let x = CX + 4 - HALF; x <= CX + 4 + HALF; x += 3) { d += `${d ? ' L' : 'M'}${x},${BOT - plaqueH(x)}`; top.push(`${x},${floorY(x)}`); }
    clotPath.setAttribute('d', clotH < 1 ? '' : d + ' L' + top.reverse().join(' L') + ' Z');
    for (const b of bits) { const p = placeInClot(b.u, b.v); b.n.setAttribute(b.type === 'rbc' ? 'cx' : 'cx', p.x); b.n.setAttribute('cy', p.y); }
    for (const f of fibrin) { const a = placeInClot(f.u1, f.v1), b = placeInClot(f.u2, f.v2); f.n.setAttribute('x1', a.x); f.n.setAttribute('y1', a.y); f.n.setAttribute('x2', b.x); f.n.setAttribute('y2', b.y); }
    const blocked = clotH >= FULL - 1;
    badgeT.textContent = emb ? '⚠️ תסחיף בדרך למוח' : blocked ? '🧠 מימין: אין דם!' : '🧠 מימין: מקבל דם';
    badgeT.style.fill = emb ? '#b45309' : blocked ? '#b91c1c' : '#15803d';
    if (embMsg) return;
    const extra = stage === 4 ? `<p class="st-clock" id="st-plq-clock">${clock.text()}</p>` : '';
    if (stat.dataset.stage !== String(stage) || stage === 4) {
      status(stat, CAP[stage] + extra, stage === 4 ? 'bad' : '');
      stat.dataset.stage = stage;
    }
  }
  function stick(type, u, v) {
    const n = type === 'rbc'
      ? el('ellipse', { rx: 6, ry: 3.4, fill: '#dc2626', stroke: '#7f1d1d', 'stroke-width': 1 }, bitsG)
      : el('circle', { r: 2.8, fill: '#c084fc', stroke: '#6b21a8', 'stroke-width': 0.8 }, bitsG);
    bits.push({ type, u, v, n });
  }
  function reset() {
    clotH = 0; crack = 0; auto = false; emb = null; embMsg = false; embG.setAttribute('display', 'none');
    bits.splice(0).forEach(b => b.n.remove());
    fibrin.splice(0).forEach(f => f.n.remove());
    capPath.setAttribute('stroke-dasharray', '9999 0');
    crackPath.setAttribute('stroke-dashoffset', '60');
    core.setAttribute('fill', '#fbbf24');
    play.textContent = '▶ הפעלה';
    clock.stop();
    stat.dataset.stage = '';
    setStage(0);
  }

  play.addEventListener('click', () => {
    if (stage === 4) reset();
    embMsg = false;
    auto = !auto;
    play.textContent = auto ? '⏸ השהיה' : '▶ הפעלה';
  });
  next.addEventListener('click', () => { if (stage < 3) setStage(stage + 1); else if (stage === 3) setStage(4); });
  $('st-plq-reset').addEventListener('click', reset);
  embBtn.addEventListener('click', () => {
    if (emb) return;
    auto = false; play.textContent = '▶ הפעלה';
    if (stage === 4) { clock.stop(); setStage(3); }
    if (clotH < 40) {
      // No clot yet: fast-forward to a torn plaque with a clot on it
      if (stage < 2) { crack = 1; setStage(2); crackPath.setAttribute('stroke-dashoffset', '0'); core.setAttribute('fill', '#f59e0b'); }
      while (bits.length < 16) stick('plt', rnd(-0.75, 0.75), rnd(0.2, 1));
      clotH = 46;
    }
    clotH = Math.max(14, clotH - 28);
    emb = { x: CX + 6, y: floorY(CX + 6) - 10, a: 0 };
    embG.removeAttribute('display');
    embMsg = true;
    status(stat, '💥 <b>חתיכה מהקריש ניתקה</b> ונסחפת עם הדם (עקבו אחרי השלט). העורק הזה נשאר פתוח, אבל החתיכה, ה<b>תסחיף</b>, תמשיך עם הדם עד שתגיע לעורק צר מדי במוח ותיתקע שם. כך רובד בעורק התרדמה בצוואר גורם לשבץ.', 'warn');
  });

  let acc = 0;
  addTicker(svg, dt => {
    stageT += dt;
    if (auto) {
      if (stage === 0 && stageT > 3) setStage(1);
      else if (stage === 1 && stageT > 3) setStage(2);
      else if (stage === 2 && stageT > 6) setStage(3);
    }
    if (stage >= 1 && crack < 1) {
      crack = Math.min(1, crack + dt * 1.2);
      crackPath.setAttribute('stroke-dashoffset', String(60 * (1 - crack)));
      core.setAttribute('fill', crack > 0.5 ? '#f59e0b' : '#fbbf24');
    }
    if (stage === 3 && clotH < FULL && !embMsg) {
      clotH = Math.min(FULL, clotH + dt * 11);
      if (Math.random() < dt * 6 && fibrin.length < 40) {
        const f = { u1: rnd(-0.9, 0.9), v1: rnd(0.1, 0.95), u2: rnd(-0.9, 0.9), v2: rnd(0.1, 0.95) };
        f.n = el('line', {}, fibrinG); fibrin.push(f);
      }
      if (clotH >= FULL) setStage(4);
    }
    // Blood flow: narrower opening → faster; closed → stuck
    const blocked = clotH >= FULL - 1;
    let pileX = Infinity;
    if (blocked) { for (let x = 0; x < W; x += 2) if (openAt(x) < 9) { pileX = x - 10; break; } }
    const order = cells.slice().sort((a, b) => b.x - a.x);
    const lane = new Map();
    for (const c of order) {
      const o = Math.max(openAt(c.x), 1);
      const prof = 0.35 + 1.4 * (1 - (2 * c.f - 1) ** 2);
      let v = 95 * prof * Math.min(2.6, (BOT - TOP) / Math.max(o, 30));
      let nx = c.x + v * dt;
      if (blocked && c.x < pileX + 40) {
        const k = Math.round(c.f * 6);
        const lim = lane.get(k) ?? pileX;
        nx = Math.min(nx, lim);
        nx = Math.max(nx, Math.min(c.x, lim));
        lane.set(k, nx - 15);
      } else if (openAt(nx) < 8) nx = c.x;
      c.x = nx;
      const y = TOP + c.f * Math.max(openAt(c.x), 4);
      // Platelets stick at the tear; red cells get caught in the growing clot
      const nearTear = Math.abs(c.x - CX) < 48 && y > floorY(c.x) - 14;
      if (stage >= 2 && c.type === 'plt' && nearTear && Math.random() < 0.5) {
        stick('plt', rnd(-0.75, 0.75), rnd(0.2, 1));
        if (stage === 2) clotH = Math.min(46, clotH + 2.4);
        Object.assign(c, { x: rnd(-60, -5), f: rnd(0.06, 0.94) });
        continue;
      }
      if (stage === 3 && c.type === 'rbc' && Math.abs(c.x - CX) < 60 && y > floorY(c.x) - 9 && Math.random() < 0.25 && bits.length < 110) {
        stick('rbc', rnd(-0.85, 0.85), rnd(0.15, 0.95));
        Object.assign(c, { x: rnd(-60, -5), f: rnd(0.06, 0.94) });
        continue;
      }
      if (c.x > W + 12) Object.assign(c, { x: rnd(-60, -5), f: rnd(0.06, 0.94) });
      c.node.setAttribute(c.type === 'rbc' ? 'cx' : 'cx', c.x.toFixed(1));
      c.node.setAttribute('cy', y.toFixed(1));
    }
    if (emb) {
      emb.x += 95 * dt; emb.a += 120 * dt;
      emb.y = lerp(emb.y, (TOP + BOT) / 2 + 10, dt * 1.5);
      embG.setAttribute('transform', `translate(${emb.x},${emb.y})`);
      embBlob.setAttribute('transform', `rotate(${emb.a})`);
      if (emb.x > W + 50) {
        emb = null; embG.setAttribute('display', 'none');
        if (embMsg) status(stat, '🧠 <b>התסחיף יצא מהתמונה, בדרך למוח.</b> שם הוא ייתקע ויחסום עורק קטן, וזה שבץ, למרות שהעורק כאן לא נחסם. אפשר לנתק עוד חתיכה, או להמשיך לשלב הבא.', 'warn');
      }
    }
    render();
    acc += dt;
    if (acc > 0.5 && clock.running) { acc = 0; const c = $('st-plq-clock'); if (c) c.innerHTML = clock.text(); }
  });
  reset();
}

// ═══════════════════════ 3. An embolus from the heart (atrial fibrillation) ═══════════════════════
function initAfib() {
  const svg = $('st-af-svg'), stat = $('st-af-status'), ecg = $('st-af-ecg');
  const ctx = ecg.getContext('2d');
  const clock = neuronClock();
  let rhythm = 'sinus', drugOn = false, t = 0, clot = 0, phase = 'idle', embS = 0, ecgX = 0, nextBeat = 0, lastBeat = -1, held = 0;

  // ── Brain (side view, facing left) with the middle cerebral artery's area ──
  img(svg, 'brain-side.webp', 40, 6, 330, 256);
  // the coloured area is masked by the drawing itself, so it follows the real outline
  const afMask = el('mask', { id: 'st-af-mask' }, el('defs', {}, svg));
  img(afMask, 'brain-side.webp', 40, 6, 330, 256);
  const zone = el('path', { d: 'M60,140 C62,76 140,40 230,44 C292,50 322,90 330,128 C330,168 300,196 250,206 C200,214 150,214 112,200 C80,186 60,168 60,140 Z', class: 'st-zone st-zone-img', style: 'fill:#c084fc', mask: 'url(#st-af-mask)' }, svg);
  txt(svg, 205, 20, 'המוח', { 'text-anchor': 'middle', class: 'st-lbl-muted' });

  // ── Heart: a real cut-away drawing; we only animate on top of it ──
  const heart = el('g', {}, svg);
  img(heart, 'heart.webp', 320, 240, 210, 317);
  txt(svg, 300, 330, 'הלב', { 'text-anchor': 'middle', class: 'st-lbl-muted', style: 'font-size:15px' });
  el('line', { x1: 540, y1: 352, x2: 494, y2: 380, stroke: '#475569', 'stroke-width': 1.2 }, svg);
  txt(svg, 596, 346, 'עלייה שמאלית', { 'text-anchor': 'start', class: 'st-lbl-muted' });

  // ── The carotid artery from the aortic arch up to the brain ──
  const CAROTID = 'M418,252 C410,226 380,268 330,276 C280,284 226,280 208,252 C198,236 196,218 190,200 C186,188 176,180 160,172';
  const ROUTE = 'M478,392 C486,420 484,445 470,458 C456,446 444,420 430,380 C420,350 410,325 408,300 C408,280 414,268 418,252 C410,226 380,268 330,276 C280,284 226,280 208,252 C198,236 196,218 190,200 C186,188 176,180 160,172';
  el('path', { d: CAROTID, fill: 'none', stroke: '#8a020c', 'stroke-width': 11, 'stroke-linecap': 'round' }, svg);
  const brainTube = el('path', { d: CAROTID, fill: 'none', stroke: '#fd1e32', 'stroke-width': 7.5, 'stroke-linecap': 'round' }, svg);
  for (const d of ['M180,184 C162,152 176,122 200,102', 'M168,176 C140,170 118,166 100,158', 'M178,182 C204,178 242,170 282,150']) {
    el('path', { d, fill: 'none', stroke: '#8a020c', 'stroke-width': 6, 'stroke-linecap': 'round', class: 'st-af-branch' }, svg);
    el('path', { d, fill: 'none', stroke: '#fd1e32', 'stroke-width': 3.5, 'stroke-linecap': 'round', class: 'st-af-branch st-af-branch-in' }, svg);
  }
  txt(svg, 300, 300, 'עורק התרדמה', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 470, 236, 'אבי העורקים', { 'text-anchor': 'start', class: 'st-lbl-muted', style: 'direction:ltr' });

  const route = track(ROUTE), routeFlow = new Flow(svg, track(CAROTID), { speed: 75, r: 2.2 });
  const descFlow = { tick() {} };
  const lodgeS = route.nearest(184, 188).s;
  const flowLodge = routeFlow.t.nearest(184, 188).s;

  // Blood swirling inside the pouch: lively in a normal beat, sluggish in fibrillation
  const pouch = el('g', {}, svg);
  const swirl = Array.from({ length: 6 }, (_, i) => ({ a: (i / 6) * Math.PI * 2, n: el('circle', { r: 2.2, fill: '#fee2e2' }, pouch) }));
  const clotG = el('g', {}, svg);
  const clotBlob = el('path', { d: '', fill: '#3f0d0d', stroke: '#1c0505', 'stroke-width': 1.2 }, clotG);
  const embG = el('g', { display: 'none' }, svg);
  el('path', { d: 'M-8,0 C-7,-6 5,-7 8,-2 C10,4 2,7 -4,6 C-8,5 -9,2 -8,0 Z', fill: '#3f0d0d', stroke: '#1c0505', 'stroke-width': 1.2 }, embG);

  // A tag on the heart while the drug is given
  const pill = el('g', { display: 'none' }, svg);
  el('rect', { x: 240, y: 344, width: 120, height: 26, rx: 13, fill: '#ecfdf5', stroke: '#059669', 'stroke-width': 1.5 }, pill);
  const pillT = txt(pill, 300, 362, '', { 'text-anchor': 'middle', style: 'font-size:13px;font-weight:800;fill:#047857' });

  function blob(r) {
    if (r < 0.5) return '';
    const cx = 478, cy = 392;
    let d = '';
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 2, rr = r * (1 + 0.18 * Math.sin(3 * a + 1));
      d += `${k ? 'L' : 'M'}${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * 0.8 * Math.sin(a)).toFixed(1)} `;
    }
    return d + 'Z';
  }

  function say() {
    let html, kind = '';
    if (phase === 'lodged') {
      html = `🧠 <b>שבץ איסכמי.</b> הקריש עלה מהלב דרך אבי העורקים ועורק התרדמה, ונתקע בעורק במוח. האזור שהעורק מספק (סגול) לא מקבל דם.<p class="st-clock" id="st-af-clock">${clock.text()}</p>`;
      if (drugOn) html += '<p>💊 התרופה מונעת קרישים <b>חדשים</b>, אבל לא ממיסה קריש שכבר יצא לדרך. לחצו "מההתחלה" ותנו את התרופה מוקדם יותר.</p>';
      kind = 'bad';
    } else if (phase === 'flying') { html = '⚠️ <b>הקריש ניתק!</b> הוא יוצא מהלב עם זרם הדם, ישר לאבי העורקים.'; kind = 'warn'; }
    else if (drugOn && rhythm === 'sinus') html = '💊 <b>התרופה ניתנת.</b> אבל בקצב תקין הדם בכיס ממילא מתחלף, ולא נוצר קריש. עברו ל"פרפור פרוזדורים" וראו מה התרופה עושה שם.';
    else if (drugOn && clot > 0.05) { html = '💊 <b>התרופה ניתנה:</b> הקריש מפסיק לגדול, והגוף מפרק אותו לאט.'; kind = 'warn'; }
    else if (drugOn) { html = '💊 <b>הלב עדיין בפרפור</b> והדם עדיין עומד בכיס, אבל <b>לא נוצר קריש</b>, ולכן גם אין תסחיף. <b>המחיר:</b> הדם נקרש פחות, ולכן כל דימום, גם במוח, יהיה גדול יותר.'; kind = 'warn'; }
    else if (rhythm === 'af') { html = clot > 0.05 ? '🩸 בכיס של העלייה השמאלית הדם כמעט עומד, ו<b>נוצר קריש</b>. הוא הולך וגדל...' : '⚡ <b>פרפור פרוזדורים:</b> העליות רק רועדות. באק״ג אין גל קטן לפני כל פעימה, והפעימות לא סדירות. הדם בכיס זורם לאט.'; kind = 'warn'; }
    else html = '❤️ <b>קצב תקין:</b> העליות מתכווצות ודוחפות את הדם לחדרים. בכיס הקטן הדם מתחלף כל הזמן, ולא נוצר קריש. עברו ל"פרפור פרוזדורים".';
    const k = phase + rhythm + drugOn + (clot > 0.05);
    if (stat.dataset.k !== k || phase === 'lodged') { status(stat, html, kind); stat.dataset.k = k; }
  }

  function reset() {
    clot = 0; phase = 'idle'; embS = 0; held = 0;
    embG.setAttribute('display', 'none');
    routeFlow.block = null;
    zone.style.fill = '#c084fc'; zone.classList.remove('lost');
    brainTube.setAttribute('stroke', '#fd1e32');
    svg.querySelectorAll('.st-af-branch-in').forEach(b => b.setAttribute('stroke', '#fd1e32'));
    clock.stop();
    stat.dataset.k = '';
    say();
  }
  seg($('st-af-rhythm'), d => { rhythm = d.r; say(); });
  seg($('st-af-drug'), d => {
    drugOn = d.d === 'on';
    if (drugOn) pill.removeAttribute('display'); else pill.setAttribute('display', 'none');
    say();
  });
  $('st-af-reset').addEventListener('click', reset);

  // ECG: a scrolling trace, P wave + QRS + T in a normal beat; wavy baseline and irregular QRS in AF
  const ecgBuf = new Float32Array(ecg.width).fill(0);
  function beatShape(tb) {
    const g = (m, s, a) => a * Math.exp(-(((tb - m) / s) ** 2));
    return g(0.0, 0.012, -0.12) + g(0.02, 0.012, 1) + g(0.045, 0.015, -0.25) + g(0.25, 0.05, 0.28);
  }
  function ecgAt(time) {
    let v = 0;
    if (rhythm === 'sinus') {
      const ph = time % 0.85;
      v = 0.13 * Math.exp(-(((ph - 0.08) / 0.03) ** 2)) + beatShape(ph - 0.2);
    } else {
      v = 0.05 * Math.sin(time * 2 * Math.PI * 6.3) + 0.035 * Math.sin(time * 2 * Math.PI * 8.9 + 1);
      if (time >= nextBeat) { lastBeat = nextBeat; nextBeat = time + rnd(0.38, 1.05); }
      if (lastBeat >= 0) v += beatShape(time - lastBeat - 0.02);
    }
    return v;
  }

  let acc = 0;
  addTicker(svg, dt => {
    t += dt;
    // Contractions
    const ph = t % 0.85;
    let sa = 1, sv = 1;
    if (rhythm === 'sinus') { sa = 1 - 0.07 * Math.exp(-(((ph - 0.1) / 0.06) ** 2)); sv = 1 - 0.08 * Math.exp(-(((ph - 0.33) / 0.1) ** 2)); }
    else { sa = 1 + 0.012 * Math.sin(t * 50) + 0.008 * Math.sin(t * 73); sv = 1 - 0.08 * Math.exp(-(((t - lastBeat - 0.15) / 0.1) ** 2)); }
    heart.setAttribute('transform', `translate(425,420) scale(${(sa * sv).toFixed(4)}) translate(-425,-420)`);
    // Pouch swirl and clot growth
    const sp = rhythm === 'sinus' ? 3.2 : 0.5;
    for (const q of swirl) {
      q.a += dt * sp;
      q.n.setAttribute('cx', (478 + 9 * Math.cos(q.a)).toFixed(1));
      q.n.setAttribute('cy', (392 + 7 * Math.sin(q.a)).toFixed(1));
    }
    if (phase === 'idle' && rhythm === 'af' && !drugOn) clot = Math.min(1, clot + dt / 7);
    if (phase === 'idle' && drugOn) clot = Math.max(0, clot - dt / 10);
    if (phase === 'idle') clotBlob.setAttribute('d', blob(clot * 9));
    if (drugOn) pillT.textContent = rhythm !== 'af' ? '💊 תרופה ניתנת' : clot > 0.05 ? '💊 הקריש מתפרק' : '💊 אין קריש בכיס';
    if (phase === 'idle' && clot >= 1) { held += dt; if (held > 1.2) { phase = 'flying'; embS = 0; clotBlob.setAttribute('d', ''); embG.removeAttribute('display'); } }
    if (phase === 'flying') {
      embS += dt * 95;
      const p = route.at(Math.min(embS, lodgeS));
      embG.setAttribute('transform', `translate(${p.x},${p.y}) rotate(${(p.ang * 180) / Math.PI})`);
      if (embS >= lodgeS) {
        phase = 'lodged';
        routeFlow.block = flowLodge;
        zone.style.fill = 'url(#st-hatch-af)'; zone.classList.add('lost');
        svg.querySelectorAll('.st-af-branch-in').forEach(b => b.setAttribute('stroke', '#64748b'));
        clock.start();
      }
    }
    routeFlow.tick(dt);
    descFlow.tick(dt);
    // ECG
    const px = Math.max(1, Math.round(dt * 150));
    for (let i = 0; i < px; i++) { ecgX = (ecgX + 1) % ecg.width; ecgBuf[ecgX] = ecgAt(t + (i / px) * dt); }
    ctx.fillStyle = '#0b1120'; ctx.fillRect(0, 0, ecg.width, ecg.height);
    ctx.strokeStyle = 'rgba(34,197,94,0.15)'; ctx.lineWidth = 1;
    for (let x = 0; x < ecg.width; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ecg.height); ctx.stroke(); }
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2.5; ctx.beginPath();
    for (let i = 0; i < ecg.width; i++) {
      const k = (ecgX + 1 + i) % ecg.width, y = ecg.height * 0.62 - ecgBuf[k] * ecg.height * 0.55;
      i ? ctx.lineTo(i, y) : ctx.moveTo(i, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#86efac'; ctx.font = 'bold 22px Heebo, sans-serif'; ctx.direction = 'rtl'; ctx.textAlign = 'right';
    ctx.fillText(rhythm === 'sinus' ? 'אק״ג: קצב סדיר' : 'אק״ג: פרפור, לא סדיר', ecg.width - 12, 28);
    say();
    acc += dt;
    if (acc > 0.5 && clock.running) { acc = 0; const c = $('st-af-clock'); if (c) c.innerHTML = clock.text(); }
  });
  const defs = el('defs', {}, svg);
  const hatch = el('pattern', { id: 'st-hatch-af', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
  el('rect', { width: 8, height: 8, fill: '#94a3b8' }, hatch);
  el('rect', { width: 3, height: 8, fill: '#334155' }, hatch);
  reset();
}

// ═══════════════════════ 4. A paradoxical embolus through a PFO ═══════════════════════
function initPfo() {
  const svg = $('st-pfo-svg'), stat = $('st-pfo-status'), go = $('st-pfo-go');
  const clock = neuronClock();
  let hole = false, phase = 'idle', s = 0, flap = 0;
  const VEN = '#7c8db5';

  // ── Real drawings: lungs, legs, heart and brain ──
  img(svg, 'lungs.webp', 14, 60, 230, 210);
  const legFade = el('linearGradient', { id: 'st-leg-fade', x1: 0, y1: 0, x2: 0, y2: 1 }, el('defs', {}, svg));
  el('stop', { offset: 0, 'stop-color': '#fff', 'stop-opacity': 0 }, legFade);
  el('stop', { offset: 0.12, 'stop-color': '#fff', 'stop-opacity': 1 }, legFade);
  const legMask = el('mask', { id: 'st-leg-mask', maskContentUnits: 'objectBoundingBox' }, svg.querySelector('defs') || el('defs', {}, svg));
  el('rect', { width: 1, height: 1, fill: 'url(#st-leg-fade)' }, legMask);
  img(svg, 'legs.webp', 206, 500, 190, 243, { mask: 'url(#st-leg-mask)' });
  // the deep vein goes on from the knee up to the heart (the thigh is left out)
  el('path', { d: 'M290,520 C290,470 302,450 302,400', fill: 'none', stroke: '#1e3a8a', 'stroke-width': 12, 'stroke-linecap': 'round' }, svg);
  el('path', { d: 'M290,520 C290,470 302,450 302,400', fill: 'none', stroke: '#3b82f6', 'stroke-width': 8, 'stroke-linecap': 'round' }, svg);
  txt(svg, 312, 470, 'הווריד ממשיך עד הלב', { 'text-anchor': 'end', class: 'st-lbl-muted' });
  img(svg, 'heart.webp', 250, 150, 190, 287);
  img(svg, 'brain-side.webp', 390, 4, 240, 186);
  const pfoMask = el('mask', { id: 'st-pfo-mask' }, el('defs', {}, svg));
  img(pfoMask, 'brain-side.webp', 390, 4, 240, 186);
  const zoneG = el('g', { mask: 'url(#st-pfo-mask)' }, svg);
  const zone = el('path', { d: 'M60,140 C62,76 140,40 230,44 C292,50 322,90 330,128 C330,168 300,196 250,206 C200,214 150,214 112,200 C80,186 60,168 60,140 Z', class: 'st-zone st-zone-img', style: 'fill:#c084fc', transform: 'translate(390,4) scale(0.7273) translate(-40,-6)' }, zoneG);
  txt(svg, 510, 18, 'המוח', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 130, 52, 'ריאות', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 246, 300, 'עלייה ימנית', { 'text-anchor': 'start', class: 'st-lbl-muted' });
  txt(svg, 446, 262, 'עלייה שמאלית', { 'text-anchor': 'end', class: 'st-lbl-muted' });
  txt(svg, 244, 664, 'קריש בווריד עמוק בשוק', { 'text-anchor': 'start', class: 'st-lbl-muted' });

  // The septum between the atria, drawn over the heart: closed wall, or a tunnel with a flap
  const septG = el('g', {}, svg);
  const tunnel = el('path', { d: 'M300,300 Q346,262 392,282', fill: 'none', stroke: 'rgba(255,255,255,0.75)', 'stroke-width': 13, 'stroke-linecap': 'round', 'stroke-dasharray': '2 5' }, septG);
  const septum = el('path', { d: 'M346,262 L346,300', fill: 'none', stroke: '#334155', 'stroke-width': 7, 'stroke-linecap': 'round' }, septG);
  const holeE = el('ellipse', { cx: 346, cy: 281, rx: 4, ry: 5, fill: '#0f172a', stroke: '#fde68a', 'stroke-width': 2 }, septG);
  const holeLine = el('line', { x1: 250, y1: 318, x2: 338, y2: 286, stroke: '#b45309', 'stroke-width': 1.5 }, septG);
  const holeLbl = txt(svg, 248, 324, '', { 'text-anchor': 'start', style: 'font-size:13px;font-weight:800;fill:#b45309;paint-order:stroke;stroke:#fff;stroke-width:3px' });

  // ── Vessels we add: to the lungs and up to the brain ──
  const VEIN = 'M288,682 C289,640 290,600 290,560 C290,540 290,528 290,520 C290,470 302,450 302,405 C301,380 299,340 297,305';
  const TO_LUNG = 'M297,305 C306,330 318,352 330,352 C346,350 352,320 354,292 C356,262 340,240 300,234 C280,232 266,232 252,232 C214,230 180,214 150,196 C128,184 112,178 96,186 C84,194 78,206 74,218';
  const TO_BRAIN = 'M297,305 C312,290 330,278 346,280 C362,282 378,280 392,282 C404,300 410,324 404,346 C394,360 378,340 360,318 C340,296 318,268 318,240 C318,214 326,192 340,184 C346,176 346,166 345,160 C350,120 420,178 480,166 C498,160 500,138 490,116 C486,106 482,100 480,96';
  const PULM = 'M252,232 C214,230 180,214 150,196 C128,184 112,178 96,186';
  const CAROTID = 'M345,160 C350,120 420,178 480,166 C498,160 500,138 490,116 C486,106 482,100 480,96';
  const tube = (d, w, col, dark) => {
    el('path', { d, fill: 'none', stroke: dark, 'stroke-width': w + 4, 'stroke-linecap': 'round' }, svg);
    return el('path', { d, fill: 'none', stroke: col, 'stroke-width': w, 'stroke-linecap': 'round' }, svg);
  };
  tube(PULM, 8, '#3b82f6', '#1e3a8a');
  tube(CAROTID, 7, '#fd1e32', '#8a020c');
  txt(svg, 180, 238, 'עורק הריאה', { class: 'st-lbl-muted', 'text-anchor': 'middle' });
  txt(svg, 420, 196, 'עורק התרדמה', { class: 'st-lbl-muted', 'text-anchor': 'middle' });

  const flows = [
    new Flow(svg, track(VEIN), { color: '#e0f2fe', speed: 55, r: 2.2 }),
    new Flow(svg, track(PULM), { color: '#e0f2fe', speed: 55, r: 2.2 }),
  ];
  const aortaFlow = new Flow(svg, track(CAROTID), { speed: 60, r: 2.2 });
  flows.push(aortaFlow);
  const routes = { lung: track(VEIN + ' ' + TO_LUNG.replace(/^M[\d.,]+/, '')), brain: track(VEIN + ' ' + TO_BRAIN.replace(/^M[\d.,]+/, '')) };
  const lodge = { lung: routes.lung.L, brain: routes.brain.L };
  const aortaLodge = aortaFlow.t.L - 2;

  // The clot in the leg vein
  const clotG = el('g', {}, svg);
  el('path', { d: 'M-10,0 C-8,-7 7,-8 10,-2 C12,4 3,8 -4,7 C-9,5 -11,3 -10,0 Z', fill: '#1c0a0a', stroke: '#fff', 'stroke-width': 1.2 }, clotG);
  const lungMark = el('g', { display: 'none' }, svg);
  el('circle', { cx: 74, cy: 218, r: 15, fill: 'none', stroke: '#b91c1c', 'stroke-width': 3, 'stroke-dasharray': '4 3' }, lungMark);

  function drawSeptum() {
    if (!hole) {
      tunnel.setAttribute('display', 'none'); holeE.setAttribute('display', 'none');
      septum.removeAttribute('display');
      holeLbl.textContent = 'המחיצה סגורה';
      holeLine.setAttribute('x2', 342); holeLine.setAttribute('y2', 284);
    } else {
      tunnel.removeAttribute('display'); holeE.removeAttribute('display');
      septum.setAttribute('display', 'none');
      holeE.setAttribute('rx', (4 + flap * 6).toFixed(1)); holeE.setAttribute('ry', (5 + flap * 7).toFixed(1));
      holeLbl.textContent = 'חור בין העליות';
    }
  }
  function place(p) { clotG.setAttribute('transform', `translate(${p.x},${p.y}) rotate(${(p.ang * 180) / Math.PI})`); }
  function reset() {
    phase = 'idle'; s = 0; flap = 0;
    aortaFlow.block = null;
    zone.style.fill = '#c084fc'; zone.classList.remove('lost');
    lungMark.setAttribute('display', 'none');
    clock.stop();
    place(routes.lung.at(14));
    go.disabled = false;
    drawSeptum();
    status(stat, hole
      ? '🕳️ במחיצה בין העליות יש <b>חור</b> (PFO). בערך לאחד מכל 4 אנשים יש חור כזה, ורובם לא יודעים. לחצו "הקריש משתחרר".'
      : 'בוורידים העמוקים של הרגל נוצר <b>קריש</b> (למשל אחרי ישיבה ארוכה בטיסה). לחצו "הקריש משתחרר".');
  }
  seg($('st-pfo-hole'), d => { hole = d.h === '1'; reset(); });
  $('st-pfo-reset').addEventListener('click', reset);
  go.addEventListener('click', () => { if (phase !== 'idle') return; phase = hole ? 'brain' : 'lung'; s = 14; go.disabled = true; status(stat, '⬆️ הקריש משתחרר ועולה עם הדם הוורידי אל הלב...', 'warn'); });

  let acc = 0;
  addTicker(svg, dt => {
    flows.forEach(f => f.tick(dt));
    if (phase === 'lung' || phase === 'brain') {
      const r = routes[phase];
      s += dt * 115;
      place(r.at(Math.min(s, lodge[phase])));
      // The flap opens as the clot goes through
      if (phase === 'brain') { const p = r.at(s); const near = Math.hypot(p.x - 346, p.y - 280) < 34; flap = clamp(flap + (near ? 3 : -2) * dt, 0, 1); drawSeptum(); }
      if (s >= lodge[phase]) {
        if (phase === 'lung') {
          lungMark.removeAttribute('display');
          status(stat, '🫁 <b>בלי חור:</b> הקריש עבר לצד הימני של הלב, ומשם לריאות. בכלי הדם הדקים של הריאות הוא נתקע, כמו במסננת. זה מסוכן בפני עצמו (תסחיף ריאתי), אבל <b>לא מגיע למוח</b>.', 'warn');
          phase = 'done';
        } else {
          aortaFlow.block = aortaLodge;
          zone.style.fill = 'url(#st-hatch-pfo)'; zone.classList.add('lost');
          clock.start();
          phase = 'stroke';
        }
      }
    }
    if (phase === 'stroke') status(stat, `🧠 <b>עם חור:</b> הקריש עבר מהעלייה הימנית לשמאלית דרך החור, "דילג" על הריאות, ויצא עם הדם העורקי עד המוח: <b>שבץ</b>. זה המנגנון שהרופאים חשדו בו אצל אריאל שרון, ולכן תוכנן צנתור לסגירת החור.<p class="st-clock">${clock.text()}</p>`, 'bad');
    acc += dt;
  });
  const defs = el('defs', {}, svg);
  const hatch = el('pattern', { id: 'st-hatch-pfo', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
  el('rect', { width: 8, height: 8, fill: '#94a3b8' }, hatch);
  el('rect', { width: 3, height: 8, fill: '#334155' }, hatch);
  reset();
}

// ═══════════════════════ 5. A bleed inside the rigid skull ═══════════════════════
function initBleed() {
  const svg = $('st-bl-svg'), gauge = $('st-bl-gauge'), curve = $('st-bl-curve'), stat = $('st-bl-status');
  const go = $('st-bl-go'), stopB = $('st-bl-stop'), surg = $('st-bl-surg');
  const C = { x: 300, y: 240 }, H = { x: 210, y: 205 }, RMAX = 84;
  let r = 0, bleeding = false, removing = false, t = 0;

  // Skull and the fluid space around the brain
  const defs = el('defs', {}, svg);
  const bone = el('radialGradient', { id: 'st-bone', cx: 0.5, cy: 0.45, r: 0.55 }, defs);
  el('stop', { offset: 0.86, 'stop-color': '#efe6d3' }, bone);
  el('stop', { offset: 1, 'stop-color': '#cdbb98' }, bone);
  el('ellipse', { cx: C.x, cy: C.y, rx: 252, ry: 218, fill: 'url(#st-bone)', stroke: '#9c8763', 'stroke-width': 2.5 }, svg);
  el('ellipse', { cx: C.x, cy: C.y, rx: 228, ry: 196, fill: 'none', stroke: '#b8a47e', 'stroke-width': 1.5 }, svg);
  el('ellipse', { cx: C.x, cy: C.y, rx: 226, ry: 194, fill: '#cfe3f7' }, svg);
  txt(svg, C.x, 16, 'גולגולת (עצם קשיחה)', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  const brainL = el('path', { id: 'st-bl-brainL', fill: '#f0e1df', stroke: '#7c4a3c', 'stroke-width': 2 }, svg);
  const brainR = el('path', { id: 'st-bl-brainR', fill: '#f0e1df', stroke: '#7c4a3c', 'stroke-width': 2 }, svg);
  // folds, clipped to each moving half of the brain
  const fd = foldsPath(60, 50, 540, 430, 23);
  for (const side of ['L', 'R']) {
    const cp = el('clipPath', { id: `st-bl-clip${side}` }, defs);
    el('use', { href: `#st-bl-brain${side}` }, cp);
    el('path', { d: fd, fill: 'none', stroke: '#8b5e4f', 'stroke-width': 1.5, 'stroke-linecap': 'round', opacity: 0.6, 'clip-path': `url(#st-bl-clip${side})` }, svg);
  }
  const midline = el('path', { fill: 'none', stroke: '#7c4a3c', 'stroke-width': 2, 'stroke-dasharray': '6 5' }, svg);
  const ventL = el('path', { fill: '#60a5fa', stroke: '#1d4ed8', 'stroke-width': 1.5 }, svg);
  const ventR = el('path', { fill: '#60a5fa', stroke: '#1d4ed8', 'stroke-width': 1.5 }, svg);
  const injury = el('circle', { cx: H.x, cy: H.y, r: 0, fill: '#a16207', opacity: 0.25 }, svg);
  const artery = el('path', { d: `M110,300 C140,270 170,240 ${H.x - 8},${H.y + 6}`, fill: 'none', stroke: '#dc2626', 'stroke-width': 5, 'stroke-linecap': 'round' }, svg);
  const hema = el('path', { fill: '#7f1d1d', stroke: '#450a0a', 'stroke-width': 2 }, svg);
  const hemaIn = el('path', { fill: '#b91c1c', opacity: 0.8 }, svg);
  const arrows = el('g', { opacity: 0 }, svg);
  for (const a of [-0.9, -0.2, 0.5, 1.3, 2.4, 3.6]) {
    const x1 = H.x + 70 * Math.cos(a), y1 = H.y + 70 * Math.sin(a), x2 = H.x + 108 * Math.cos(a), y2 = H.y + 108 * Math.sin(a);
    el('line', { x1, y1, x2, y2, stroke: '#7f1d1d', 'stroke-width': 4, 'stroke-linecap': 'round', 'marker-end': 'url(#st-arrow)' }, arrows);
  }
  const mk = el('marker', { id: 'st-arrow', viewBox: '0 0 10 10', refX: 5, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto' }, defs);
  el('path', { d: 'M0,0 L10,5 L0,10 z', fill: '#7f1d1d' }, mk);
  const tag = txt(svg, C.x, 462, '', { 'text-anchor': 'middle', style: 'font-size:15px;font-weight:800;fill:#b91c1c' });
  const drops = Array.from({ length: 10 }, () => ({ a: 0, d: 0, n: el('circle', { r: 2.5, fill: '#ef4444' }, svg) }));

  // Brain outline: a wavy hemisphere, pushed against the skull as pressure rises
  function hemisphere(side, shift, fill) {
    const pts = [];
    const amp = 6 * (1 - fill);
    for (let k = 0; k <= 60; k++) {
      const a = -Math.PI / 2 + (k / 60) * Math.PI;
      const rx = 205 + 16 * fill, ry = 176 + 14 * fill;
      const wob = amp * Math.sin(a * 22);
      pts.push([C.x + side * ((rx + wob) * Math.cos(a)) + (side > 0 ? 4 : -4), C.y + (ry + wob) * Math.sin(a)]);
    }
    let d = `M${C.x + shift},${C.y - 176} `;
    for (const [x, y] of pts) d += `L${x.toFixed(1)},${y.toFixed(1)} `;
    return d + `L${C.x + shift},${C.y + 176} C${C.x + shift * 1.6},${C.y + 60} ${C.x + shift * 1.6},${C.y - 60} ${C.x + shift},${C.y - 176} Z`;
  }
  function ventricle(cx, cy, sx, side) {
    return `M${cx},${cy - 22} C${cx + side * 30 * sx},${cy - 25} ${cx + side * 36 * sx},${cy + 10} ${cx + side * 10 * sx},${cy + 28} C${cx},${cy + 30} ${cx - side * 4},${cy + 10} ${cx},${cy - 22} Z`;
  }
  function blob(rr) {
    if (rr < 1) return '';
    let d = '';
    for (let k = 0; k <= 16; k++) {
      const a = (k / 16) * Math.PI * 2, q = rr * (1 + 0.1 * Math.sin(5 * a + 0.7) + 0.06 * Math.sin(3 * a));
      d += `${k ? 'L' : 'M'}${(H.x + q * Math.cos(a)).toFixed(1)},${(H.y + q * 0.86 * Math.sin(a)).toFixed(1)} `;
    }
    return d + 'Z';
  }
  // Pressure: flat at first (fluid is pushed out of the skull), then it shoots up
  const vol = () => (r / RMAX) ** 2;
  const pressure = v => 10 + 52 * (Math.exp(3.3 * v) - 1) / (Math.exp(3.3) - 1);

  // Gauge
  const GC = { x: 150, y: 150 }, GR = 110;
  const arcPt = (p, rr) => { const a = Math.PI + (clamp(p, 0, 70) / 70) * Math.PI; return [GC.x + rr * Math.cos(a), GC.y + rr * Math.sin(a)]; };
  for (const [a, b, col] of [[0, 20, '#16a34a'], [20, 40, '#f59e0b'], [40, 70, '#dc2626']]) {
    const [x1, y1] = arcPt(a, GR), [x2, y2] = arcPt(b, GR);
    el('path', { d: `M${x1},${y1} A${GR},${GR} 0 0 1 ${x2},${y2}`, fill: 'none', stroke: col, 'stroke-width': 16 }, gauge);
  }
  for (const v of [0, 20, 40, 70]) { const [x, y] = arcPt(v, GR + 20); txt(gauge, x, y + 4, v, { 'text-anchor': 'middle', class: 'small' }); }
  const needle = el('line', { x1: GC.x, y1: GC.y, stroke: 'var(--text)', 'stroke-width': 4, 'stroke-linecap': 'round' }, gauge);
  el('circle', { cx: GC.x, cy: GC.y, r: 7, fill: 'var(--text)' }, gauge);
  const gTxt = txt(gauge, GC.x, GC.y - 30, '', { 'text-anchor': 'middle', style: 'font-size:20px;font-weight:800' });
  txt(gauge, GC.x, GC.y + 22, 'מילימטר כספית', { 'text-anchor': 'middle', class: 'small' });

  // Volume–pressure curve
  const X0 = 40, X1 = 285, Y0 = 140, Y1 = 14;
  const cx = v => X0 + v * (X1 - X0), cy = p => Y0 - ((p - 0) / 70) * (Y0 - Y1);
  el('line', { x1: X0, y1: Y0, x2: X1, y2: Y0, stroke: 'var(--border-strong)' }, curve);
  el('line', { x1: X0, y1: Y0, x2: X0, y2: Y1, stroke: 'var(--border-strong)' }, curve);
  let cd = '';
  for (let v = 0; v <= 1.0001; v += 0.02) cd += `${cd ? 'L' : 'M'}${cx(v).toFixed(1)},${cy(pressure(v)).toFixed(1)} `;
  el('path', { d: cd, fill: 'none', stroke: '#0e7490', 'stroke-width': 3 }, curve);
  txt(curve, (X0 + X1) / 2, 162, 'כמות הדם בתוך הגולגולת ←', { 'text-anchor': 'middle', class: 'small' });
  txt(curve, X0 + 4, Y1 + 4, 'לחץ', { class: 'small', 'text-anchor': 'end', style: 'direction:ltr' });
  txt(curve, cx(0.28), cy(14) - 8, 'המוח מפנה מקום', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(curve, cx(0.78), cy(48), 'אין יותר מקום!', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  const dot = el('circle', { r: 7, fill: '#dc2626', stroke: '#fff', 'stroke-width': 2 }, curve);

  function draw() {
    const v = vol(), P = pressure(v), fill = clamp(v * 1.6, 0, 1);
    const shift = 34 * v;
    brainL.setAttribute('d', hemisphere(-1, shift, fill));
    brainR.setAttribute('d', hemisphere(1, shift, fill));
    midline.setAttribute('d', `M${C.x},${C.y - 176} C${C.x + shift * 1.6},${C.y - 60} ${C.x + shift * 1.6},${C.y + 60} ${C.x},${C.y + 176}`);
    ventL.setAttribute('d', ventricle(C.x - 6 + shift * 1.2, C.y + 6, 1 - 0.65 * v, -1));
    ventR.setAttribute('d', ventricle(C.x + 6 + shift * 1.2, C.y + 6, 1 + 0.15 * v, 1));
    hema.setAttribute('d', blob(r));
    hemaIn.setAttribute('d', blob(r * 0.62));
    injury.setAttribute('r', (r * 1.3).toFixed(1));
    arrows.setAttribute('opacity', clamp((P - 18) / 25, 0, 1).toFixed(2));
    const [nx, ny] = arcPt(P, GR - 18);
    needle.setAttribute('x2', nx.toFixed(1)); needle.setAttribute('y2', ny.toFixed(1));
    gTxt.textContent = Math.round(P);
    gTxt.style.fill = P < 20 ? '#16a34a' : P < 40 ? '#d97706' : '#dc2626';
    dot.setAttribute('cx', cx(v).toFixed(1)); dot.setAttribute('cy', cy(P).toFixed(1));
    tag.textContent = P > 40 ? 'הגולגולת לא מתרחבת: המוח נמחץ!' : '';
    let html, kind = '';
    if (r < 1) html = 'עורק קטן בעומק המוח, שנחלש במשך שנים של <b>לחץ דם גבוה</b>. לחצו "העורק נקרע".';
    else if (P < 20) { html = '🩸 הדם נשפך לתוך המוח. בהתחלה המוח מפנה לו מקום: <b>נוזל המוח (כחול)</b> נדחק החוצה מהגולגולת, והלחץ כמעט לא עולה.'; kind = 'warn'; }
    else if (P < 40) { html = '⚠️ נוזל המוח כמעט נגמר, ו<b>הלחץ עולה מהר</b>. המוח נדחק לצד השני: קו האמצע זז, והחלל הכחול בצד הדימום נמחץ.'; kind = 'warn'; }
    else { html = '🚨 <b>לחץ מסוכן.</b> הגולגולת קשיחה, והדם לוחץ על כל המוח. גם האזורים שלא נפגעו מהדימום מתקשים לקבל דם.'; kind = 'bad'; }
    if (r >= 1) html += '<p>💊 תרופה שממיסה קרישים הייתה <b>מגדילה</b> את הדימום. לכן קודם עושים CT, ורק אז מחליטים על טיפול.</p>';
    if (stat.dataset.k !== html) { status(stat, html, kind); stat.dataset.k = html; }
  }
  function reset() {
    r = 0; bleeding = false; removing = false;
    go.disabled = false; stopB.disabled = true; surg.disabled = true;
    artery.setAttribute('stroke', '#dc2626');
    drops.forEach(q => q.n.setAttribute('display', 'none'));
    draw();
  }
  go.addEventListener('click', () => { bleeding = true; removing = false; go.disabled = true; stopB.disabled = false; surg.disabled = false; if (r < 3) r = 3; });
  stopB.addEventListener('click', () => { bleeding = false; stopB.disabled = true; });
  surg.addEventListener('click', () => { bleeding = false; removing = true; stopB.disabled = true; surg.disabled = true; });
  $('st-bl-reset').addEventListener('click', reset);

  addTicker(svg, dt => {
    t += dt;
    if (bleeding) { r = Math.min(RMAX, r + dt * (r < 40 ? 9 : 6)); if (r >= RMAX) { bleeding = false; stopB.disabled = true; } }
    if (removing) { r = Math.max(10, r - dt * 28); if (r <= 10) removing = false; }
    // Spurts from the torn artery while it bleeds
    for (const q of drops) {
      if (!bleeding) { q.n.setAttribute('display', 'none'); continue; }
      q.d += dt * 70;
      if (q.d > r * 0.9 || q.a === 0) { q.a = rnd(-1.2, 1.2) - 0.8; q.d = rnd(0, 10); }
      q.n.removeAttribute('display');
      q.n.setAttribute('cx', (H.x - 8 + q.d * Math.cos(q.a)).toFixed(1));
      q.n.setAttribute('cy', (H.y + 6 + q.d * Math.sin(q.a)).toFixed(1));
    }
    draw();
  });
  reset();
}

export function initStroke() {
  initPages();
  initMap();
  initPlaque();
  initAfib();
  initPfo();
  initBleed();
  requestAnimationFrame(loop);
}
