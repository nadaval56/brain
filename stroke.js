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

// ─────────────────────── Sub-pages ───────────────────────
const PAGES = ['map', 'plaque', 'afib', 'pfo', 'bleed', 'cath'];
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
  el('rect', { width: 8, height: 8, fill: '#1e293b' }, hatch);
  el('rect', { width: 3, height: 8, fill: '#334155' }, hatch);
  const clipL = el('clipPath', { id: 'st-hemiL' }, defs);
  el('path', { d: 'M178,18 C90,18 28,95 28,210 C28,320 90,402 178,402 Z' }, clipL);
  const clipR = el('clipPath', { id: 'st-hemiR' }, defs);
  el('path', { d: 'M182,18 C270,18 332,95 332,210 C332,320 270,402 182,402 Z' }, clipR);
  const zones = {};
  function zone(id, d, clip) {
    const g = el('g', { 'clip-path': `url(#${clip})` }, bsvg);
    zones[id] = el('path', { d, class: 'st-zone' }, g);
  }
  zone('tMCA_L', 'M0,0 H180 V420 H0 Z', 'st-hemiL');
  zone('tACA_L', 'M180,10 C150,26 140,80 142,150 C144,220 158,268 180,292 Z', 'st-hemiL');
  zone('tPCA_L', 'M180,292 C140,300 80,300 10,252 L10,420 L180,420 Z', 'st-hemiL');
  zone('tMCA_R', 'M180,0 H360 V420 H180 Z', 'st-hemiR');
  zone('tACA_R', 'M180,10 C210,26 220,80 218,150 C216,220 202,268 180,292 Z', 'st-hemiR');
  zone('tPCA_R', 'M180,292 C220,300 280,300 350,252 L350,420 L180,420 Z', 'st-hemiR');
  el('path', { d: 'M178,18 C90,18 28,95 28,210 C28,320 90,402 178,402 Z M182,18 C270,18 332,95 332,210 C332,320 270,402 182,402 Z', fill: 'none', stroke: '#475569', 'stroke-width': 2.5 }, bsvg);
  // gyri hints
  for (const d of ['M60,120 C90,110 110,130 140,120', 'M50,200 C80,190 110,215 140,200', 'M60,290 C90,280 110,300 140,292', 'M300,120 C270,110 250,130 220,120', 'M310,200 C280,190 250,215 220,200', 'M300,290 C270,280 250,300 220,292']) {
    el('path', { d, fill: 'none', stroke: 'rgba(15,23,42,0.18)', 'stroke-width': 2 }, bsvg);
  }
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
  let clotH = 0, stage = 0, crack = 0, auto = false, stageT = 0, emb = null;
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
  el('path', { d: 'M-14,0 C-12,-10 8,-12 14,-3 C18,6 4,12 -6,10 C-14,8 -16,4 -14,0 Z', fill: '#991b1b', stroke: '#450a0a', 'stroke-width': 1.5 }, embG);

  const badge = el('g', {}, svg);
  el('rect', { x: 610, y: 88, width: 180, height: 36, rx: 10, fill: '#fff', stroke: '#e2e8f0' }, badge);
  const badgeT = txt(badge, 700, 111, '', { 'text-anchor': 'middle', style: 'font-size:13px;font-weight:700' });

  stepsBox.innerHTML = STEPS.map((s, i) => `<span data-i="${i}">${i + 1}. ${s}</span>`).join('');
  function setStage(n) {
    stage = n; stageT = 0;
    stepsBox.querySelectorAll('span').forEach((sp, i) => { sp.classList.toggle('now', i === n); sp.classList.toggle('done', i < n); });
    embBtn.disabled = !(n === 2 || n === 3) || clotH < 25;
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
    badgeT.textContent = blocked ? '🧠 מימין: אין דם!' : '🧠 מימין: מקבל דם';
    badgeT.style.fill = blocked ? '#b91c1c' : '#15803d';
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
    clotH = 0; crack = 0; auto = false; emb = null; embG.setAttribute('display', 'none');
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
    auto = !auto;
    play.textContent = auto ? '⏸ השהיה' : '▶ הפעלה';
  });
  next.addEventListener('click', () => { if (stage < 3) setStage(stage + 1); else if (stage === 3) setStage(4); });
  $('st-plq-reset').addEventListener('click', reset);
  embBtn.addEventListener('click', () => {
    if (emb || clotH < 25) return;
    clotH = Math.max(12, clotH - 26);
    emb = { x: CX + 6, y: floorY(CX + 6) - 10 };
    embG.removeAttribute('display');
    embBtn.disabled = true;
    status(stat, '💥 <b>חתיכה מהקריש ניתקה</b> ונסחפת עם הדם. כך קריש מעורק התרדמה בצוואר יכול להגיע למוח: הוא יעבור עד שיגיע לעורק צר מדי, ושם ייתקע.', 'warn');
    stat.dataset.stage = 'emb';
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
    if (stage === 3 && clotH < FULL) {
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
      emb.x += 150 * dt;
      emb.y = lerp(emb.y, (TOP + BOT) / 2 - 10, dt * 1.5);
      embG.setAttribute('transform', `translate(${emb.x},${emb.y}) rotate(${emb.x})`);
      if (emb.x > W + 30) { emb = null; embG.setAttribute('display', 'none'); }
    }
    render();
    acc += dt;
    if (acc > 0.5 && clock.running) { acc = 0; const c = $('st-plq-clock'); if (c) c.innerHTML = clock.text(); }
  });
  reset();
}

// ═══════════════════════ 3. An embolus from the heart (atrial fibrillation) ═══════════════════════
function initAfib() {
  const svg = $('st-af-svg'), stat = $('st-af-status'), ecg = $('st-af-ecg'), drug = $('st-af-drug');
  const ctx = ecg.getContext('2d');
  const clock = neuronClock();
  let rhythm = 'sinus', t = 0, clot = 0, phase = 'idle', embS = 0, ecgX = 0, nextBeat = 0, lastBeat = -1, held = 0;

  // ── Brain (side view, facing left) with the middle cerebral artery's area ──
  el('path', { d: 'M150,120 C140,60 210,25 300,25 C390,25 460,55 462,110 C464,150 430,175 380,178 L330,180 C300,190 260,188 230,175 C180,170 152,152 150,120 Z', fill: '#fbcfe8', stroke: '#9d174d', 'stroke-width': 2.5 }, svg);
  const zone = el('path', { d: 'M178,118 C185,70 240,52 290,62 C320,70 330,100 318,128 C300,150 250,158 215,150 C192,145 176,135 178,118 Z', class: 'st-zone', style: 'fill:#c084fc' }, svg);
  for (const d of ['M190,80 C220,70 250,90 280,78', 'M200,165 C240,155 270,172 300,160', 'M340,60 C370,70 400,60 430,80', 'M360,120 C390,110 420,128 450,118']) el('path', { d, fill: 'none', stroke: 'rgba(157,23,77,0.3)', 'stroke-width': 2 }, svg);
  txt(svg, 300, 18, 'המוח', { 'text-anchor': 'middle', class: 'st-lbl-muted' });

  // ── Heart: right side bluish, left side red; the left atrial appendage is the small pouch ──
  el('path', { d: 'M300,556 C200,520 168,450 176,392 C184,346 232,336 268,350 C286,356 296,364 300,372 C306,362 318,352 338,348 C390,336 440,352 446,396 C452,452 400,522 300,556 Z', fill: '#fee2e2', stroke: '#fca5a5', 'stroke-width': 2 }, svg);
  const atria = el('g', {}, svg), ventr = el('g', {}, svg);
  el('ellipse', { cx: 235, cy: 400, rx: 52, ry: 40, fill: '#93c5fd', stroke: '#1e3a8a', 'stroke-width': 2 }, atria);
  const la = el('g', {}, atria);
  el('ellipse', { cx: 368, cy: 392, rx: 55, ry: 40, fill: '#fca5a5', stroke: '#7f1d1d', 'stroke-width': 2 }, la);
  el('path', { d: 'M405,368 C420,345 452,345 452,362 C452,378 432,380 418,384 Z', fill: '#fca5a5', stroke: '#7f1d1d', 'stroke-width': 2 }, la);
  el('path', { d: 'M195,440 C190,470 215,520 265,535 C285,525 295,500 296,445 Z', fill: '#60a5fa', stroke: '#1e3a8a', 'stroke-width': 2 }, ventr);
  el('path', { d: 'M300,440 C300,500 300,540 300,548 C340,545 410,500 420,440 Z', fill: '#f87171', stroke: '#7f1d1d', 'stroke-width': 2 }, ventr);
  txt(svg, 235, 404, 'עלייה ימנית', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 388, 390, 'עלייה שמאלית', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 470, 340, 'הכיס', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 248, 492, 'חדר ימני', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 358, 492, 'חדר שמאלי', { 'text-anchor': 'middle', class: 'st-lbl-muted' });

  // ── Arteries: aorta from the left ventricle, the arch, the carotid up to the brain ──
  const AORTA = 'M330,445 C325,400 318,350 312,318 C306,290 330,270 362,272 C392,274 410,296 412,330 L414,380';
  const ROUTE = 'M430,366 C418,372 392,388 368,398 C352,412 345,430 345,460 C340,470 334,462 330,445 C325,400 318,350 312,318 C306,290 300,280 300,262 C300,230 300,205 300,182 C300,168 296,150 282,138 C262,124 238,112 214,104';
  const DESC = 'M412,330 C414,360 414,380 414,550';
  const aortaG = el('g', {}, svg);
  for (const [d, w] of [[AORTA, 22], ['M311,300 C305,270 300,240 300,182', 12]]) {
    el('path', { d, fill: 'none', stroke: '#7f1d1d', 'stroke-width': w + 4, 'stroke-linecap': 'round' }, aortaG);
    el('path', { d, fill: 'none', stroke: '#dc2626', 'stroke-width': w, 'stroke-linecap': 'round' }, aortaG);
  }
  el('path', { d: DESC, fill: 'none', stroke: '#7f1d1d', 'stroke-width': 26 }, aortaG);
  el('path', { d: DESC, fill: 'none', stroke: '#dc2626', 'stroke-width': 22 }, aortaG);
  const brainArt = 'M300,182 C300,168 296,150 282,138 C262,124 238,112 214,104';
  el('path', { d: brainArt, fill: 'none', stroke: '#7f1d1d', 'stroke-width': 9, 'stroke-linecap': 'round' }, svg);
  const brainTube = el('path', { d: brainArt, fill: 'none', stroke: '#dc2626', 'stroke-width': 6, 'stroke-linecap': 'round' }, svg);
  for (const d of ['M240,114 C225,95 205,86 190,84', 'M255,124 C240,135 220,142 200,140']) {
    el('path', { d, fill: 'none', stroke: '#7f1d1d', 'stroke-width': 6, 'stroke-linecap': 'round', class: 'st-af-branch' }, svg);
    el('path', { d, fill: 'none', stroke: '#dc2626', 'stroke-width': 3.5, 'stroke-linecap': 'round', class: 'st-af-branch st-af-branch-in' }, svg);
  }
  txt(svg, 330, 230, 'עורק התרדמה', { class: 'st-lbl-muted', 'text-anchor': 'start', style: 'direction:ltr' });
  txt(svg, 470, 300, 'אבי העורקים', { 'text-anchor': 'middle', class: 'st-lbl-muted' });

  const route = track(ROUTE), routeFlow = new Flow(svg, track('M368,398 C352,412 345,430 345,460 C340,470 334,462 330,445 C325,400 318,350 312,318 C306,290 300,280 300,262 C300,230 300,205 300,182 C300,168 296,150 282,138 C262,124 238,112 214,104'), { speed: 75 });
  const descFlow = new Flow(svg, track(DESC), { speed: 75 });
  const lodgeS = route.nearest(268, 128).s;
  const flowLodge = routeFlow.t.nearest(268, 128).s;

  // Blood swirling inside the pouch: lively in a normal beat, sluggish in fibrillation
  const pouch = el('g', {}, svg);
  const swirl = Array.from({ length: 6 }, (_, i) => ({ a: (i / 6) * Math.PI * 2, n: el('circle', { r: 2.2, fill: '#fee2e2' }, pouch) }));
  const clotG = el('g', {}, svg);
  const clotBlob = el('path', { d: '', fill: '#3f0d0d', stroke: '#1c0505', 'stroke-width': 1.2 }, clotG);
  const embG = el('g', { display: 'none' }, svg);
  el('path', { d: 'M-8,0 C-7,-6 5,-7 8,-2 C10,4 2,7 -4,6 C-8,5 -9,2 -8,0 Z', fill: '#3f0d0d', stroke: '#1c0505', 'stroke-width': 1.2 }, embG);

  function blob(r) {
    if (r < 0.5) return '';
    const cx = 432, cy = 365;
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
      kind = 'bad';
    } else if (phase === 'flying') { html = '⚠️ <b>הקריש ניתק!</b> הוא יוצא מהלב עם זרם הדם, ישר לאבי העורקים.'; kind = 'warn'; }
    else if (rhythm === 'af' && drug.checked) { html = '💊 התרופה נוגדת הקרישה מונעת מהקריש להיווצר, למרות שהדם עומד בכיס. <b>המחיר:</b> כל דימום, למשל במוח, יהיה גדול יותר (כמו אצל שרון).'; kind = 'warn'; }
    else if (rhythm === 'af') { html = clot > 0.05 ? '🩸 בכיס של העלייה השמאלית הדם כמעט עומד, ו<b>נוצר קריש</b>. הוא הולך וגדל...' : '⚡ <b>פרפור פרוזדורים:</b> העליות רק רועדות. באק״ג אין גל קטן לפני כל פעימה, והפעימות לא סדירות. הדם בכיס זורם לאט.'; kind = 'warn'; }
    else html = '❤️ <b>קצב תקין:</b> העליות מתכווצות ודוחפות את הדם לחדרים. בכיס הקטן הדם מתחלף כל הזמן, ולא נוצר קריש. עברו ל"פרפור פרוזדורים".';
    if (stat.dataset.k !== phase + rhythm + drug.checked + (clot > 0.05) || phase === 'lodged') { status(stat, html, kind); stat.dataset.k = phase + rhythm + drug.checked + (clot > 0.05); }
  }

  function reset() {
    clot = 0; phase = 'idle'; embS = 0; held = 0;
    embG.setAttribute('display', 'none');
    routeFlow.block = null;
    zone.style.fill = '#c084fc'; zone.classList.remove('lost');
    brainTube.setAttribute('stroke', '#dc2626');
    svg.querySelectorAll('.st-af-branch-in').forEach(b => b.setAttribute('stroke', '#dc2626'));
    clock.stop();
    stat.dataset.k = '';
    say();
  }
  seg($('st-af-rhythm'), d => { rhythm = d.r; say(); });
  drug.addEventListener('change', say);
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
    atria.setAttribute('transform', `translate(300,392) scale(${sa}) translate(-300,-392)`);
    ventr.setAttribute('transform', `translate(300,490) scale(${sv}) translate(-300,-490)`);
    // Pouch swirl and clot growth
    const sp = rhythm === 'sinus' ? 3.2 : 0.5;
    for (const q of swirl) {
      q.a += dt * sp;
      q.n.setAttribute('cx', (432 + 13 * Math.cos(q.a)).toFixed(1));
      q.n.setAttribute('cy', (365 + 8 * Math.sin(q.a)).toFixed(1));
    }
    if (phase === 'idle' && rhythm === 'af' && !drug.checked) clot = Math.min(1, clot + dt / 7);
    if (phase === 'idle' && drug.checked) clot = Math.max(0, clot - dt / 10);
    if (phase === 'idle') clotBlob.setAttribute('d', blob(clot * 9));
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
  el('rect', { width: 8, height: 8, fill: '#1e293b' }, hatch);
  el('rect', { width: 3, height: 8, fill: '#334155' }, hatch);
  reset();
}

// ═══════════════════════ 4. A paradoxical embolus through a PFO ═══════════════════════
function initPfo() {
  const svg = $('st-pfo-svg'), stat = $('st-pfo-status'), go = $('st-pfo-go');
  const clock = neuronClock();
  let hole = false, phase = 'idle', s = 0, flap = 0;
  const VEN = '#7c8db5';

  // ── Leg with a clot in a deep vein ──
  el('path', { d: 'M60,600 C62,560 70,520 88,480 C100,455 125,440 150,438 C170,437 182,450 180,470 C176,500 140,540 132,600 Z', fill: '#f2c6a0', stroke: '#b97f5b', 'stroke-width': 2 }, svg);
  txt(svg, 70, 470, 'רגל', { class: 'st-lbl-muted', 'text-anchor': 'middle' });
  // ── Lungs ──
  const lungG = el('g', {}, svg);
  el('path', { d: 'M70,250 C40,180 60,90 120,70 C160,58 190,85 196,130 C202,180 200,240 180,268 C150,300 92,295 70,250 Z', fill: '#fecdd3', stroke: '#be123c', 'stroke-width': 2 }, lungG);
  txt(svg, 130, 300, 'ריאות', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  for (const d of ['M190,215 C160,200 140,180 120,150', 'M120,150 C110,130 100,120 88,110', 'M120,150 C112,160 100,165 86,170', 'M150,190 C135,205 115,220 95,228', 'M160,200 C150,170 150,140 140,110']) {
    el('path', { d, fill: 'none', stroke: '#6366f1', 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.7 }, lungG);
  }
  // ── Brain ──
  el('path', { d: 'M400,95 C392,45 450,18 520,20 C590,22 626,55 624,100 C622,140 590,160 545,160 C500,168 460,160 430,148 C410,138 402,118 400,95 Z', fill: '#fbcfe8', stroke: '#9d174d', 'stroke-width': 2.5 }, svg);
  const zone = el('path', { d: 'M425,95 C430,62 470,48 505,55 C530,62 535,90 525,112 C510,130 470,135 448,128 C432,122 423,110 425,95 Z', class: 'st-zone', style: 'fill:#c084fc' }, svg);
  txt(svg, 520, 14, 'המוח', { 'text-anchor': 'middle', class: 'st-lbl-muted' });

  // ── Heart: four chambers; the septum between the atria may have a hole ──
  el('ellipse', { cx: 262, cy: 330, rx: 58, ry: 46, fill: '#93c5fd', stroke: '#1e3a8a', 'stroke-width': 2 }, svg);
  el('ellipse', { cx: 382, cy: 322, rx: 58, ry: 44, fill: '#fca5a5', stroke: '#7f1d1d', 'stroke-width': 2 }, svg);
  el('path', { d: 'M215,372 C210,410 240,470 290,488 C312,478 318,450 318,375 Z', fill: '#60a5fa', stroke: '#1e3a8a', 'stroke-width': 2 }, svg);
  el('path', { d: 'M324,375 C324,450 324,486 326,494 C370,488 432,440 440,372 Z', fill: '#f87171', stroke: '#7f1d1d', 'stroke-width': 2 }, svg);
  txt(svg, 262, 300, 'עלייה ימנית', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  txt(svg, 400, 300, 'עלייה שמאלית', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  const septum = el('path', { d: '', fill: 'none', stroke: '#334155', 'stroke-width': 6, 'stroke-linecap': 'round' }, svg);
  const flapLine = el('line', { stroke: '#334155', 'stroke-width': 5, 'stroke-linecap': 'round' }, svg);
  const holeLbl = txt(svg, 322, 392, '', { 'text-anchor': 'middle', class: 'st-lbl-muted', style: 'font-size:13px;font-weight:800;fill:#b45309' });

  // ── Vessels ──
  const VEIN = 'M120,585 C128,540 140,505 165,478 C190,452 215,440 230,420 C242,404 248,390 252,370';
  const TO_LUNG = 'M252,370 C258,400 266,430 268,455 C262,420 248,380 236,330 C226,290 214,250 196,224 C182,206 166,196 150,190 C136,176 124,160 118,148';
  const TO_BRAIN = 'M252,370 C268,352 290,334 312,326 C335,318 360,318 380,322 C390,350 388,400 380,440 C372,470 360,470 352,450 C346,410 348,350 352,300 C356,260 380,240 410,232 C440,226 460,200 470,170 C478,140 470,118 460,102';
  const PV = 'M190,180 C240,190 290,230 340,290 C352,302 366,312 380,318';
  const AORTA = 'M352,450 C346,410 348,350 352,300 C356,260 380,240 410,232 C440,226 460,200 470,170 C478,140 470,118 460,102';
  const DESC = 'M410,232 C430,236 445,250 448,290 L452,600';
  const tube = (d, w, col, dark) => {
    el('path', { d, fill: 'none', stroke: dark, 'stroke-width': w + 4, 'stroke-linecap': 'round' }, svg);
    return el('path', { d, fill: 'none', stroke: col, 'stroke-width': w, 'stroke-linecap': 'round' }, svg);
  };
  tube(VEIN, 14, VEN, '#334155');
  tube('M268,455 C262,420 248,380 236,330 C226,290 214,250 196,224 C182,206 166,196 150,190', 12, VEN, '#334155');
  tube(PV, 9, '#ef4444', '#7f1d1d');
  tube(DESC, 16, '#ef4444', '#7f1d1d');
  tube(AORTA, 14, '#ef4444', '#7f1d1d');
  txt(svg, 210, 560, 'וריד עמוק ברגל', { class: 'st-lbl-muted', 'text-anchor': 'middle' });
  txt(svg, 520, 250, 'אבי העורקים', { class: 'st-lbl-muted', 'text-anchor': 'middle' });
  txt(svg, 520, 200, 'עורק התרדמה', { class: 'st-lbl-muted', 'text-anchor': 'middle' });

  const flows = [
    new Flow(svg, track(VEIN), { color: '#e2e8f0', speed: 60 }),
    new Flow(svg, track('M268,455 C262,420 248,380 236,330 C226,290 214,250 196,224 C182,206 166,196 150,190'), { color: '#e2e8f0', speed: 60 }),
    new Flow(svg, track(PV), { speed: 60 }),
    new Flow(svg, track(DESC), { speed: 60 }),
  ];
  const aortaFlow = new Flow(svg, track(AORTA), { speed: 60 });
  flows.push(aortaFlow);
  const routes = { lung: track(VEIN + ' ' + TO_LUNG.replace(/^M[\d.,]+/, '')), brain: track(VEIN + ' ' + TO_BRAIN.replace(/^M[\d.,]+/, '')) };
  const lodge = { lung: routes.lung.L, brain: routes.brain.L };
  const aortaLodge = aortaFlow.t.L - 2;

  // The clot in the leg vein
  const clotG = el('g', {}, svg);
  el('path', { d: 'M-12,0 C-10,-8 8,-9 12,-2 C14,5 4,9 -5,8 C-11,6 -13,3 -12,0 Z', fill: '#1c0a0a', stroke: '#000', 'stroke-width': 1 }, clotG);
  const lungMark = el('g', { display: 'none' }, svg);
  el('circle', { cx: 118, cy: 148, r: 15, fill: 'none', stroke: '#b91c1c', 'stroke-width': 3, 'stroke-dasharray': '4 3' }, lungMark);

  function drawSeptum() {
    if (!hole) {
      septum.setAttribute('d', 'M322,286 L322,370');
      flapLine.setAttribute('display', 'none');
      holeLbl.textContent = '';
    } else {
      septum.setAttribute('d', 'M322,286 L322,312 M322,338 L322,370');
      flapLine.removeAttribute('display');
      const a = flap * 0.9;
      flapLine.setAttribute('x1', 322); flapLine.setAttribute('y1', 338);
      flapLine.setAttribute('x2', (322 + Math.sin(a) * 26).toFixed(1)); flapLine.setAttribute('y2', (338 - Math.cos(a) * 26).toFixed(1));
      holeLbl.textContent = 'חור (PFO)';
    }
  }
  function place(p) { clotG.setAttribute('transform', `translate(${p.x},${p.y}) rotate(${(p.ang * 180) / Math.PI})`); }
  function reset() {
    phase = 'idle'; s = 0; flap = 0;
    aortaFlow.block = null;
    zone.style.fill = '#c084fc'; zone.classList.remove('lost');
    lungMark.setAttribute('display', 'none');
    clock.stop();
    place(routes.lung.at(70));
    go.disabled = false;
    drawSeptum();
    status(stat, hole
      ? '🕳️ במחיצה בין העליות יש <b>חור</b> (PFO). בערך לאחד מכל 4 אנשים יש חור כזה, ורובם לא יודעים. לחצו "הקריש משתחרר".'
      : 'בוורידים העמוקים של הרגל נוצר <b>קריש</b> (למשל אחרי ישיבה ארוכה בטיסה). לחצו "הקריש משתחרר".');
  }
  seg($('st-pfo-hole'), d => { hole = d.h === '1'; reset(); });
  $('st-pfo-reset').addEventListener('click', reset);
  go.addEventListener('click', () => { if (phase !== 'idle') return; phase = hole ? 'brain' : 'lung'; s = 70; go.disabled = true; status(stat, '⬆️ הקריש משתחרר ועולה עם הדם הוורידי אל הלב...', 'warn'); });

  let acc = 0;
  addTicker(svg, dt => {
    flows.forEach(f => f.tick(dt));
    if (phase === 'lung' || phase === 'brain') {
      const r = routes[phase];
      s += dt * 80;
      place(r.at(Math.min(s, lodge[phase])));
      // The flap opens as the clot goes through
      if (phase === 'brain') { const p = r.at(s); const near = Math.hypot(p.x - 322, p.y - 325) < 40; flap = clamp(flap + (near ? 3 : -2) * dt, 0, 1); drawSeptum(); }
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
  el('rect', { width: 8, height: 8, fill: '#1e293b' }, hatch);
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
  el('ellipse', { cx: C.x, cy: C.y, rx: 252, ry: 218, fill: '#e7dcc6', stroke: '#a8977a', 'stroke-width': 3 }, svg);
  el('ellipse', { cx: C.x, cy: C.y, rx: 226, ry: 194, fill: '#bfdbfe' }, svg);
  txt(svg, C.x, 16, 'גולגולת (עצם קשיחה)', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  const brainL = el('path', { fill: '#fbcfe8', stroke: '#9d174d', 'stroke-width': 2 }, svg);
  const brainR = el('path', { fill: '#fbcfe8', stroke: '#9d174d', 'stroke-width': 2 }, svg);
  const midline = el('path', { fill: 'none', stroke: '#9d174d', 'stroke-width': 2, 'stroke-dasharray': '6 5' }, svg);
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
  const defs = el('defs', {}, svg);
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

// ═══════════════════════ 6. Thrombectomy vs. a coronary stent ═══════════════════════
function initCath() {
  const body = $('st-cath-body'), svg = $('st-cath-svg'), stat = $('st-cath-status'), stepsBox = $('st-cath-steps'), nextB = $('st-cath-next');
  const clock = neuronClock();
  let mode = 'brain', step = 0, st = 0; // st: seconds into the current step
  const STEPS = {
    brain: ['קריש חוסם עורק במוח', 'הצנתר עולה מהמפשעה', 'חוצים את הקריש', 'סטנט הרשת נפתח בתוך הקריש', 'שולפים את הסטנט עם הקריש'],
    heart: ['היצרות בעורק של הלב', 'הצנתר עולה אל הלב', 'הבלונית מתנפחת', 'הבלונית יוצאת, הסטנט נשאר', 'העורק פתוח'],
  };
  const CAP = {
    brain: [
      'קריש חוסם עורק במוח. מאחוריו (מימין) אין דם, והשעון רץ.',
      'צנתר דק נכנס לעורק במפשעה ועולה דרך אבי העורקים ועורק התרדמה, עד המוח.',
      'צנתר דק עוד יותר עובר <b>דרך</b> הקריש, עד הצד השני שלו.',
      'הצנתר הדק נסוג, ו<b>סטנט רשת</b> נפתח בתוך הקריש. הרשת ננעצת בקריש ו"תופסת" אותו. כבר עכשיו קצת דם עובר.',
      'מושכים את הסטנט, והקריש נשלף יחד איתו לתוך הצנתר. <b>הזרימה חזרה, ושום דבר לא נשאר בעורק.</b>',
    ],
    heart: [
      'בעורק של הלב יש <b>רובד</b> שמצר את המעבר. בהתקף לב הוא נסגר כמעט לגמרי.',
      'צנתר עולה מהמפשעה (או מפרק כף היד) עד העורקים של הלב, ועליו בלונית מקופלת בתוך סטנט.',
      '<b>הבלונית מתנפחת</b> ודוחפת את הרובד לדפנות. הסטנט נפתח יחד איתה.',
      'הבלונית מתרוקנת ויוצאת עם הצנתר, אבל <b>הסטנט נשאר</b> כפיגום שמחזיק את העורק פתוח.',
      '<b>בלב: הסטנט נשאר. במוח: שולפים את הקריש ושום דבר לא נשאר.</b> מתי בכל זאת שמים סטנט בדרך למוח? בהיצרות של עורק התרדמה בצוואר.',
    ],
  };

  // ── Body with the catheter route ──
  el('circle', { cx: 120, cy: 50, r: 34, fill: '#f2c6a0', stroke: '#b97f5b', 'stroke-width': 2 }, body);
  el('path', { d: 'M108,82 L132,82 L134,98 L106,98 Z', fill: '#f2c6a0' }, body);
  el('path', { d: 'M62,100 C90,92 150,92 178,100 L182,300 C170,310 70,310 58,300 Z', fill: '#f2c6a0', stroke: '#b97f5b', 'stroke-width': 2 }, body);
  el('path', { d: 'M62,300 L58,470 L104,470 L118,318 L132,470 L178,470 L178,300 Z', fill: '#f2c6a0', stroke: '#b97f5b', 'stroke-width': 2 }, body);
  const headZone = el('circle', { cx: 108, cy: 40, r: 14, class: 'st-zone', style: 'fill:#c084fc' }, body);
  const heartIcon = el('path', { d: 'M135,158 c-8,-10 -24,-2 -16,10 l16,16 l16,-16 c8,-12 -8,-20 -16,-10 z', fill: '#f87171', stroke: '#7f1d1d', 'stroke-width': 1.5, display: 'none' }, body);
  const ROUTES = {
    brain: 'M140,330 C138,310 128,296 122,284 L120,150 C120,128 114,116 112,104 C110,88 110,70 108,50 L104,42',
    heart: 'M140,330 C138,310 128,296 122,284 L120,150 C120,138 124,130 128,140 C132,150 134,158 134,166',
  };
  const artBody = el('path', { fill: 'none', stroke: '#dc2626', 'stroke-width': 4, 'stroke-linecap': 'round' }, body);
  const cathBody = el('path', { fill: 'none', stroke: '#334155', 'stroke-width': 4, 'stroke-linecap': 'round' }, body);
  txt(body, 160, 346, 'מפשעה', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  let bodyTrack = null;

  // ── Close-up of the artery ──
  const TOP = 88, BOT = 242, MID = (TOP + BOT) / 2, W = 720;
  el('rect', { x: 0, y: 40, width: W, height: 250, fill: '#fce7f3' }, svg);
  el('rect', { x: 0, y: TOP - 18, width: W, height: 18, fill: '#f9a8d4' }, svg);
  el('rect', { x: 0, y: BOT, width: W, height: 18, fill: '#f9a8d4' }, svg);
  el('rect', { x: 0, y: TOP, width: W, height: BOT - TOP, fill: '#fff1f2' }, svg);
  txt(svg, 650, 30, '← כיוון הזרימה', { 'text-anchor': 'middle', class: 'st-lbl-muted' });
  const scene = el('g', {}, svg);
  const cellsG = el('g', {}, svg);
  const top = el('g', {}, svg); // catheter above the cells

  // Brain mode pieces
  const CL0 = 400, CL1 = 520;
  const clotTop = el('path', { fill: '#7f1d1d', stroke: '#450a0a', 'stroke-width': 2 }, scene);
  const clotBot = el('path', { fill: '#7f1d1d', stroke: '#450a0a', 'stroke-width': 2 }, scene);
  const stentG = el('g', {}, scene);
  // Heart mode pieces
  const plaqueTop = el('path', { fill: '#fde68a', stroke: '#f59e0b', 'stroke-width': 2 }, scene);
  const plaqueBot = el('path', { fill: '#fde68a', stroke: '#f59e0b', 'stroke-width': 2 }, scene);
  const balloon = el('ellipse', { cx: 460, cy: MID, rx: 0, ry: 0, fill: '#93c5fd', stroke: '#1d4ed8', 'stroke-width': 2, opacity: 0.85 }, scene);
  const guide = el('rect', { x: -20, y: MID - 22, height: 44, rx: 8, fill: '#94a3b8', stroke: '#334155', 'stroke-width': 2 }, top);
  const micro = el('rect', { y: MID - 4, height: 8, rx: 4, fill: '#475569' }, top);
  const tagT = txt(svg, 360, 312, '', { 'text-anchor': 'middle', style: 'font-size:15px;font-weight:800' });

  const cells = Array.from({ length: 70 }, () => ({ x: rnd(-40, W), y: rnd(TOP + 8, BOT - 8), n: el('ellipse', { rx: 7, ry: 3.8, fill: '#ef4444', stroke: '#b91c1c', 'stroke-width': 1 }, cellsG) }));

  // State of the moving parts
  let guideX = -20, microX = 0, stentR = 0, pull = 0, clotSquash = 0, cathP = 0, plaqueT = 0, balloonR = 0, balloonX = 0;

  function stentMesh(x0, x1, rr, dx = 0) {
    stentG.innerHTML = '';
    if (rr < 2) return;
    const n = 9, top0 = MID - rr, bot0 = MID + rr;
    let d = '';
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n + dx;
      const xm = x0 + ((x1 - x0) * (k + 0.5)) / n + dx;
      if (k < n) d += `M${x},${top0} L${xm},${bot0} M${x},${bot0} L${xm},${top0} M${xm},${top0} L${x + (x1 - x0) / n},${bot0} M${xm},${bot0} L${x + (x1 - x0) / n},${top0} `;
    }
    el('path', { d, fill: 'none', stroke: '#e2e8f0', 'stroke-width': 3, opacity: 0.95 }, stentG);
    el('path', { d, fill: 'none', stroke: '#475569', 'stroke-width': 1.2 }, stentG);
    el('rect', { x: x0 + dx, y: top0, width: x1 - x0, height: rr * 2, fill: 'none', stroke: '#64748b', 'stroke-width': 1.5, 'stroke-dasharray': '3 3' }, stentG);
  }
  function clotPath(sideTop, squash, dx) {
    // A clot filling the lumen; as the stent opens it is pressed to the walls (but stays in the mesh)
    const th = lerp((BOT - TOP) / 2 + 2, 30, squash);
    const y0 = sideTop ? TOP : BOT, s = sideTop ? 1 : -1;
    let d = `M${CL0 + dx},${y0}`;
    for (let x = CL0; x <= CL1; x += 6) {
      const u = (x - CL0) / (CL1 - CL0), bulge = Math.sin(Math.PI * u) ** 0.4;
      d += ` L${x + dx},${y0 + s * th * bulge + s * 3 * Math.sin(x * 0.3)}`;
    }
    return d + ` L${CL1 + dx},${y0} Z`;
  }
  function plaquePath(sideTop, thick) {
    const y0 = sideTop ? TOP : BOT, s = sideTop ? 1 : -1;
    let d = `M380,${y0}`;
    for (let x = 380; x <= 540; x += 5) { const u = (x - 380) / 160; d += ` L${x},${y0 + s * thick * Math.sin(Math.PI * u) ** 0.7}`; }
    return d + ` L540,${y0} Z`;
  }
  // Can a cell be at (x, y)?
  function free(x, y) {
    if (mode === 'brain') {
      const inClot = x > CL0 + pull - 6 && x < CL1 + pull + 6;
      if (!inClot) return true;
      if (step < 3 || (step === 3 && stentR < 40)) return false;
      if (step >= 4 && pull < -260) return true;
      return Math.abs(y - MID) < stentR * 0.55;
    }
    const inPl = x > 380 && x < 540;
    if (!inPl) return true;
    const u = (x - 380) / 160, th = plaqueT * Math.sin(Math.PI * u) ** 0.7;
    return Math.abs(y - MID) < (BOT - TOP) / 2 - th - 4;
  }

  function setMode(m) {
    mode = m;
    bodyTrack = track(ROUTES[m]);
    artBody.setAttribute('d', ROUTES[m]);
    headZone.setAttribute('display', m === 'brain' ? '' : 'none');
    heartIcon.setAttribute('display', m === 'heart' ? '' : 'none');
    stepsBox.innerHTML = STEPS[m].map((s, i) => `<span>${i + 1}. ${s}</span>`).join('');
    reset();
  }
  function reset() {
    step = 0; st = 0; guideX = -20; microX = 0; stentR = 0; pull = 0; clotSquash = 0; cathP = 0; balloonR = 0; balloonX = 0;
    plaqueT = 58;
    nextB.disabled = false; nextB.textContent = '▶ השלב הבא';
    cells.forEach(c => { c.x = rnd(-40, W); c.y = rnd(TOP + 8, BOT - 8); });
    if (mode === 'brain') { clock.start(); headZone.style.fill = 'url(#st-hatch-cath)'; headZone.classList.add('lost'); }
    else { clock.stop(); headZone.style.fill = '#c084fc'; headZone.classList.remove('lost'); }
    draw(0);
  }
  function setStep(n) {
    step = n; st = 0;
    if (n === 4) { nextB.disabled = true; }
    draw(0);
  }
  nextB.addEventListener('click', () => { if (step < 4) setStep(step + 1); });
  $('st-cath-reset').addEventListener('click', reset);
  seg($('st-cath-mode'), d => setMode(d.m));

  function draw(dt) {
    st += dt;
    const k = clamp(st / 2.2, 0, 1), e = ease(k);
    // Targets per step
    if (step === 0) { cathP = 0; guideX = -20; }
    if (step === 1) { cathP = e; guideX = lerp(-20, 300, e); }
    if (mode === 'brain') {
      if (step === 2) microX = lerp(300, 560, e);
      if (step === 3) { microX = lerp(560, 370, e); stentR = lerp(4, 70, e); clotSquash = e; }
      if (step === 4) { pull = lerp(0, -330, e); if (k >= 1) cathP = Math.max(0, 1 - clamp((st - 2.2) / 1.8, 0, 1)); }
      plaqueTop.setAttribute('d', ''); plaqueBot.setAttribute('d', ''); balloon.setAttribute('rx', 0);
      clotTop.setAttribute('d', clotPath(true, clotSquash, pull));
      clotBot.setAttribute('d', clotPath(false, clotSquash, pull));
      // the clot shrinks into the catheter as it is pulled in
      const inCath = pull < -(CL1 - 300);
      clotTop.setAttribute('display', inCath ? 'none' : ''); clotBot.setAttribute('display', inCath ? 'none' : '');
      stentMesh(372, 548, step >= 3 && !inCath ? stentR : 0, pull);
    } else {
      clotTop.setAttribute('d', ''); clotBot.setAttribute('d', '');
      if (step === 2) { balloonR = lerp(6, 64, e); plaqueT = lerp(58, 12, e); stentR = balloonR; balloonX = 0; }
      if (step === 3) { balloonR = lerp(64, 6, e); balloonX = lerp(0, -260, clamp((st - 1.2) / 2, 0, 1)); }
      if (step === 4 && k >= 1) cathP = Math.max(0, 1 - clamp((st - 2.2) / 1.8, 0, 1));
      if (step === 3 && st > 2.4) cathP = Math.max(0, 1 - clamp((st - 2.4) / 2, 0, 1));
      plaqueTop.setAttribute('d', plaquePath(true, plaqueT));
      plaqueBot.setAttribute('d', plaquePath(false, plaqueT));
      balloon.setAttribute('cx', 460 + balloonX); balloon.setAttribute('rx', step >= 2 ? (90 * Math.min(1, balloonR / 20)).toFixed(1) : 0); balloon.setAttribute('ry', step >= 2 ? balloonR.toFixed(1) : 0);
      stentMesh(385, 535, step >= 2 ? Math.max(stentR, 0) : 0, 0);
      microX = step >= 1 ? lerp(300, 560, e) : 0;
      if (step >= 2) microX = 300 + 260 + balloonX;
    }
    if ((mode === 'brain' && step === 4 && st > 2.2) || (mode === 'heart' && step >= 3 && st > 2.4)) guideX = lerp(300, -60, clamp((st - (mode === 'brain' ? 2.2 : 2.4)) / 1.6, 0, 1));
    guide.setAttribute('width', Math.max(0, guideX + 20));
    micro.setAttribute('x', guideX); micro.setAttribute('width', Math.max(0, microX - guideX));
    micro.setAttribute('display', microX > guideX + 2 ? '' : 'none');
    // body view
    const L = bodyTrack.L;
    cathBody.setAttribute('d', ROUTES[mode]);
    cathBody.setAttribute('stroke-dasharray', `${(cathP * L).toFixed(1)} ${L + 10}`);
    // restored flow
    const open = mode === 'brain' ? step === 4 && pull < -(CL1 - 300) : step >= 2 && st > 1.5;
    if (mode === 'brain') {
      if (open && clock.running) { clock.stop(); headZone.style.fill = '#c084fc'; headZone.classList.remove('lost'); }
      tagT.textContent = open ? '✅ הזרימה חזרה' : step >= 3 ? 'דם מתחיל לעבור דרך הרשת' : '';
      tagT.style.fill = open ? '#15803d' : '#d97706';
    } else {
      tagT.textContent = step === 0 ? 'מעבר צר' : step >= 3 ? '✅ הסטנט נשאר, העורק פתוח' : '';
      tagT.style.fill = step >= 3 ? '#15803d' : '#d97706';
    }
    stepsBox.querySelectorAll('span').forEach((sp, i) => { sp.classList.toggle('now', i === step); sp.classList.toggle('done', i < step); });
    const html = CAP[mode][step] + (mode === 'brain' && clock.running ? `<p class="st-clock" id="st-cath-clock">${clock.text()}</p>` : '');
    if (stat.dataset.k !== mode + step + clock.running) { status(stat, html, mode === 'brain' && clock.running ? 'bad' : step === 4 ? 'good' : ''); stat.dataset.k = mode + step + clock.running; }
  }

  let acc = 0;
  addTicker(svg, dt => {
    draw(dt);
    for (const c of cells) {
      let nx = c.x + 120 * dt * (0.6 + 0.8 * (1 - ((c.y - MID) / ((BOT - TOP) / 2)) ** 2));
      if (!free(nx, c.y)) {
        // try to slip toward the middle, else wait
        const ny = c.y + Math.sign(MID - c.y) * 40 * dt;
        if (free(nx, ny)) c.y = ny; else nx = c.x;
      }
      c.x = nx;
      if (c.x > W + 10) { c.x = rnd(-40, -8); c.y = rnd(TOP + 8, BOT - 8); }
      c.n.setAttribute('cx', c.x.toFixed(1)); c.n.setAttribute('cy', c.y.toFixed(1));
    }
    acc += dt;
    if (acc > 0.5 && clock.running) { acc = 0; const c = $('st-cath-clock'); if (c) c.innerHTML = clock.text(); }
  });
  const defs = el('defs', {}, body);
  const hatch = el('pattern', { id: 'st-hatch-cath', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
  el('rect', { width: 6, height: 6, fill: '#1e293b' }, hatch);
  el('rect', { width: 2, height: 6, fill: '#334155' }, hatch);
  setMode('brain');
}

// ─────────────────────── Init ───────────────────────
export function initStroke() {
  initPages();
  initMap();
  initPlaque();
  initAfib();
  initPfo();
  initBleed();
  initCath();
  requestAnimationFrame(loop);
}
