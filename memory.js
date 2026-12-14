// Memory section: a false-memory word list (DRM), working-memory span and chunking,
// memory systems and the case of H.M., classroom experiments (serial position, mirror
// drawing, memory palace), the forgetting curve and a myth-or-fact quiz.
// Loaded the first time the tab opens.

const $ = id => document.getElementById(id);
const SVG_NS = 'http://www.w3.org/2000/svg';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

function seg(box, onPick) {
  box.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    box.querySelectorAll('button').forEach(x => x.classList.toggle('active', x === b));
    onPick(b.dataset);
  }));
}

function say(box, text, kind = '') {
  box.textContent = text;
  box.className = 'rx-msg' + (kind ? ' ' + kind : '');
}

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) { /* storage blocked */ }
  return null;
}

const shuffle = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Hebrew final letters count as their regular form when checking answers
const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const norm = s => s.trim().replace(/[ךםןףץ]/g, c => FINALS[c]).replace(/^[הו](?=..)/, '');
// The words typed in a recall box, matched against a list; returns the matched indexes
function recalled(text, list) {
  const typed = new Set(text.split(/[\s,.;،]+/).filter(Boolean).map(norm));
  return list.map((w, i) => (typed.has(norm(w)) ? i : -1)).filter(i => i >= 0);
}

function bars(box, rows, max, unit = '') {
  box.innerHTML = rows.map(([name, v, cls]) => `
    <div class="rt-bar ${cls || 'you'}"><span>${name}</span><div class="track"><div class="fill" style="width:${max ? clamp((v / max) * 100, 0, 100) : 0}%"></div></div><span class="val">${v == null ? '–' : v + unit}</span></div>`).join('');
}

// "Get ready" before a test, drawn small and in a ring so it is never mistaken for test content.
// Resolves false if the run was cancelled meanwhile.
async function countdown(flash, alive) {
  for (const n of [3, 2, 1]) {
    flash.innerHTML = `<span class="mm-count"><small>מתחילים בעוד</small><b>${n}</b></span>`;
    await sleep(800);
    if (!alive()) return false;
  }
  flash.textContent = '';
  await sleep(300);
  return alive();
}

const isVisible = () => !$('section-memory').hidden;
const onScreen = node => isVisible() && !node.closest('.rx-page').hidden;

// ─────────────────────── Sub-pages ───────────────────────
const PAGES = ['trick', 'work', 'brain', 'lab', 'study', 'quiz'];
function initPages() {
  const tabs = $('mm-tabs'), pager = $('mm-pager');
  const pages = [...$('section-memory').querySelectorAll('.rx-page')];
  const label = p => tabs.querySelector(`[data-page="${p}"]`).textContent;
  const fromHash = () => (PAGES.includes(location.hash.split('/')[1]) ? location.hash.split('/')[1] : 'trick');

  function show(p, scroll) {
    pages.forEach(pg => { pg.hidden = pg.dataset.page !== p; });
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.page === p));
    tabs.querySelector('.active').scrollIntoView({ inline: 'nearest', block: 'nearest' });
    const i = PAGES.indexOf(p), prev = PAGES[i - 1], next = PAGES[i + 1];
    pager.innerHTML =
      (prev ? `<button class="small-btn" data-page="${prev}">→ ${label(prev)}</button>` : '<span></span>') +
      (next ? `<button class="small-btn" data-page="${next}">${label(next)} ←</button>` : '<span></span>');
    if (location.hash !== '#memory/' + p) history.replaceState(null, '', '#memory/' + p);
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  tabs.addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (b) show(b.dataset.page, true); });
  pager.addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (b) show(b.dataset.page, true); });
  window.addEventListener('hashchange', () => { if (location.hash.startsWith('#memory')) show(fromHash(), true); });
  show(fromHash());
}

// ─────────────────────── Flip cards ───────────────────────
function flipCards(box, items, render) {
  box.innerHTML = items.map(render).join('');
  box.addEventListener('click', e => {
    const card = e.target.closest('.flip');
    if (card) card.classList.toggle('flipped');
  });
}

const HM = [
  ['🧒', 'לזכור את הילדות שלו?', 'כן, ברובה. זיכרונות ישנים כבר היו שמורים בקליפת המוח. נפגעו בעיקר הזיכרונות מהשנים שלפני הניתוח.'],
  ['💬', 'לנהל שיחה רגילה?', 'כן! זיכרון העבודה שלו היה תקין. אבל אם השיחה נקטעה לכמה דקות, הוא שכח שהיא בכלל התקיימה.'],
  ['👩‍⚕️', 'לזכור את הרופאה שפגש כמעט כל יום?', 'לא. בלי ההיפוקמפוס אי אפשר ליצור זיכרון חדש של אירוע או של אדם. כל מפגש היה בשבילו המפגש הראשון.'],
  ['✍️', 'להשתפר בציור במראה?', 'כן! הוא השתפר מיום ליום, ובכל פעם אמר שהוא לא זוכר שתרגל. מיומנויות נשמרות במקום אחר במוח. נסו בעצמכם בעמוד הניסויים.'],
  ['🔢', 'לזכור מספר טלפון חצי דקה?', 'כן, אם חזר עליו בלי הפסקה. זה זיכרון עבודה. ברגע שמשהו הסיח את דעתו, המספר נעלם.'],
  ['🏠', 'לצייר את תוכנית הבית שעבר אליו אחרי הניתוח?', 'באופן מפתיע, אחרי שנים רבות בבית הוא הצליח לצייר תוכנית די נכונה. כנראה שלמידה איטית מאוד, בכמויות קטנות, עדיין התאפשרה.'],
];

const QUIZ = [
  ['🐟', 'לדג זהב יש זיכרון של 3 שניות.', 0, 'דגי זהב לומדים מסלולים ושעות האכלה וזוכרים אותם חודשים. אפשר אפילו לאמן אותם ללחוץ על מנוף.'],
  ['📼', 'הזיכרון שומר את מה שקרה כמו הקלטת וידאו.', 0, 'בכל פעם שנזכרים, המוח משחזר את הזיכרון מחדש וממלא חסרים. כך נוצרים "זיכרונות" של דברים שלא קרו, כמו בניסוי המילים.'],
  ['😴', 'מי שישן מעט לומד פחות טוב.', 1, 'בזמן השינה המוח מקבע את מה שלמדנו ביום. בלי שינה, חלק גדול מהלמידה הולך לאיבוד.'],
  ['🎧', 'אפשר ללמוד שפה חדשה משמיעת הקלטות בזמן השינה.', 0, 'בשינה עמוקה כמעט לא נכנס מידע חדש מורכב. מה שכן עוזר: ללמוד לפני השינה, ולתת למוח לקבע.'],
  ['😱', 'דברים מרגשים או מפחידים נזכרים טוב יותר.', 1, 'האמיגדלה "מסמנת" רגעים רגשיים כחשובים, והם נשמרים חזק. אבל חזק לא אומר מדויק: גם זיכרונות כאלה משתנים עם הזמן.'],
  ['📸', 'להרבה אנשים יש זיכרון צילומי.', 0, 'זיכרון "צילומי" אמיתי נדיר מאוד, אם בכלל קיים. אלופי זיכרון משתמשים בשיטות, כמו ארמון הזיכרון, לא במצלמה בראש.'],
  ['🖍️', 'לקרוא שוב ולסמן במרקר זו הדרך הכי טובה ללמוד.', 0, 'זה נותן תחושה של "אני יודע", אבל השפעה קטנה. לשלוף מהזיכרון (לפתור שאלות, לכתוב בלי להסתכל) עובד הרבה יותר טוב.'],
  ['📱', 'אפשר ללמוד וגם לענות להודעות, בלי שזה יפריע.', 0, 'המוח לא באמת עושה שני דברים בבת אחת, אלא קופץ ביניהם. כל קפיצה תופסת מקום בזיכרון העבודה וגורמת לשכוח חלק ממה שלמדנו.'],
];

function initCards() {
  flipCards($('mm-hm-cards'), HM, ([emoji, q, a]) => `
    <div class="flip"><div class="flip-inner">
      <div class="face front"><div class="emoji">${emoji}</div><div class="q">${q}</div><div class="tap">לחצו לתשובה</div></div>
      <div class="face back mm-back"><div class="why">${a}</div></div>
    </div></div>`);
  flipCards($('mm-quiz'), QUIZ, ([emoji, q, truth, why]) => `
    <div class="flip"><div class="flip-inner">
      <div class="face front"><div class="emoji">${emoji}</div><div class="q">${q}</div><div class="tap">מיתוס או אמת?</div></div>
      <div class="face back mm-back ${truth ? 'yes' : 'no'}"><div class="verdict">${truth ? '✅ אמת' : '❌ מיתוס'}</div><div class="why">${why}</div></div>
    </div></div>`);
}

// ─────────────────────── False memory (DRM) ───────────────────────
const DRM = [
  {
    words: ['מיטה', 'מנוחה', 'ער', 'עייף', 'חלום', 'להתעורר', 'נמנום', 'שמיכה', 'תנומה', 'נחירה', 'כרית', 'פיהוק', 'לילה', 'ישנוני', 'שקט'],
    old: ['מיטה', 'חלום', 'כרית', 'לילה'], fresh: ['שולחן', 'עגבנייה', 'רכבת'], lure: 'שינה',
  },
  {
    words: ['סוכר', 'חמוץ', 'ממתק', 'דבש', 'טעים', 'עוגה', 'שוקולד', 'ריבה', 'מר', 'סוכרייה', 'עוגייה', 'גלידה', 'טעם', 'שן', 'מלוח'],
    old: ['סוכר', 'דבש', 'עוגה', 'גלידה'], fresh: ['מחברת', 'חלון', 'נהר'], lure: 'מתוק',
  },
];
function initDRM() {
  const flash = $('mm-drm-flash'), go = $('mm-drm-go'), msg = $('mm-drm-msg'), answers = $('mm-drm-answers');
  const why = $('mm-drm-why');
  let list = 0, run = 0;
  seg($('mm-drm-list'), d => { list = +d.l; run++; reset(); });

  function reset() {
    flash.textContent = 'מוכנים?';
    answers.innerHTML = '';
    go.disabled = false;
    say(msg, 'לחצו "התחלה" כשכולם מסתכלים על המסך.');
  }

  function ask(word) {
    return new Promise(resolve => {
      flash.textContent = word;
      answers.innerHTML = '<button class="small-btn" data-a="1">✅ הופיעה</button><button class="small-btn" data-a="0">❌ לא הופיעה</button>';
      answers.onclick = e => { const b = e.target.closest('button'); if (b) { answers.onclick = null; resolve(b.dataset.a === '1'); } };
    });
  }

  go.addEventListener('click', async () => {
    const my = ++run, L = DRM[list];
    go.disabled = true;
    why.hidden = true;
    answers.innerHTML = '';
    say(msg, 'הסתכלו ונסו לזכור...');
    if (!(await countdown(flash, () => my === run))) return;
    for (const w of L.words) {
      flash.textContent = w; await sleep(1500);
      flash.textContent = ''; await sleep(250);
      if (my !== run) return;
    }
    // A short distraction, so the list leaves working memory
    say(msg, 'עכשיו ספרו בקול לאחור מ־100, בקפיצות של 3: 100, 97, 94...');
    for (let s = 15; s > 0; s--) { flash.textContent = `⏳ ${s}`; await sleep(1000); if (my !== run) return; }
    // The test: the lure never comes first
    const items = shuffle([...L.old, ...L.fresh]);
    items.splice(3 + Math.floor(Math.random() * 3), 0, L.lure);
    say(msg, 'האם המילה הופיעה ברשימה?');
    const res = [];
    for (const w of items) { const yes = await ask(w); if (my !== run) return; res.push([w, yes]); }
    answers.innerHTML = '';
    const lureYes = res.find(r => r[0] === L.lure)[1];
    flash.innerHTML = `<span class="mm-lure">${L.lure}</span>`;
    $('mm-drm-lure-name').textContent = `"${L.lure}"`;
    why.hidden = false;
    why.open = true;
    const right = res.filter(([w, yes]) => yes === L.old.includes(w)).length;
    say(msg, lureYes
      ? `אמרתם ש"${L.lure}" הופיעה... אבל היא לא הייתה ברשימה! (שאר התשובות: ${right} מתוך ${res.length - 1} נכונות)`
      : `"${L.lure}" באמת לא הופיעה, כל הכבוד! רוב האנשים בטוחים שכן. (${right} מתוך ${res.length} נכונות)`, lureYes ? 'bad' : 'good');
    go.disabled = false;
    go.textContent = '↺ שוב';
  });
}

// ─────────────────────── Digit span ───────────────────────
function initSpan() {
  const flash = $('mm-span-flash'), input = $('mm-span-in'), ok = $('mm-span-ok'), go = $('mm-span-go'), msg = $('mm-span-msg');
  let len = 3, fails = 0, digits = '', best = 0, run = 0;

  async function round() {
    const my = ++run;
    input.value = ''; input.disabled = true; ok.disabled = true; go.disabled = true;
    digits = '';
    for (let i = 0; i < len; i++) {
      let d;
      do { d = String(Math.floor(Math.random() * 10)); } while (d === digits.slice(-1));
      digits += d;
    }
    say(msg, `${len} ספרות. הסתכלו...`);
    if (!(await countdown(flash, () => my === run))) return;
    for (const d of digits) {
      flash.textContent = d; await sleep(900);
      flash.textContent = ''; await sleep(200);
      if (my !== run) return;
    }
    flash.textContent = '?';
    input.disabled = false; ok.disabled = false; input.focus();
    say(msg, 'הקלידו את הספרות לפי הסדר.');
  }

  function check() {
    if (input.disabled) return;
    input.disabled = true; ok.disabled = true;
    const typed = input.value.replace(/\D/g, '');
    if (typed === digits) {
      best = len; len++; fails = 0;
      say(msg, `✓ נכון! עכשיו ${len} ספרות.`, 'good');
      setTimeout(round, 1200);
    } else if (++fails < 2) {
      say(msg, `✗ היה: ${digits}. עוד ניסיון באותו אורך.`, 'bad');
      setTimeout(round, 1800);
    } else {
      flash.textContent = best || '–';
      say(msg, `הטווח שלכם: ${best} ספרות (היה: ${digits}). רוב האנשים מגיעים ל־5 עד 9.`, 'good');
      go.disabled = false; go.textContent = '↺ שוב';
      len = 3; fails = 0; best = 0;
    }
  }
  go.addEventListener('click', () => { len = 3; fails = 0; best = 0; round(); });
  ok.addEventListener('click', check);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
}

// ─────────────────────── Chunking ───────────────────────
const ROWS = [
  { letters: 'כזרקתנפגשטעמ', name: 'שורה 1: אותיות בודדות' },
  { letters: 'ביתספרמדעחלב', name: 'שורה 2: אותן 12, במילים' },
];
function initChunk() {
  const flash = $('mm-chunk-flash'), input = $('mm-chunk-in'), ok = $('mm-chunk-ok'), go = $('mm-chunk-go');
  const msg = $('mm-chunk-msg'), barBox = $('mm-chunk-bars');
  let row = 0, scores = [null, null];
  const draw = () => bars(barBox, ROWS.map((r, i) => [r.name, scores[i]]), 12, '/12');

  go.addEventListener('click', async () => {
    go.disabled = true; input.value = ''; input.disabled = true; ok.disabled = true;
    const r = ROWS[row];
    for (let s = 5; s > 0; s--) { flash.textContent = r.letters.split('').join(' '); say(msg, `זכרו! עוד ${s} שניות`); await sleep(1000); }
    flash.textContent = '?';
    input.disabled = false; ok.disabled = false; input.focus();
    say(msg, 'כתבו את האותיות שזכרתם, לפי הסדר.');
  });
  function check() {
    if (input.disabled) return;
    input.disabled = true; ok.disabled = true;
    const typed = norm(input.value).replace(/[^א-ת]/g, ''), want = norm(ROWS[row].letters);
    let n = 0;
    for (let i = 0; i < want.length; i++) if (typed[i] === want[i]) n++;
    scores[row] = n;
    draw();
    flash.textContent = ROWS[row].letters.split('').join(' ');
    if (row === 0) {
      row = 1; go.textContent = '▶ שורה 2'; go.disabled = false;
      say(msg, `${n} מתוך 12 במקום הנכון. עכשיו שורה 2.`);
    } else {
      row = 0; go.textContent = '↺ מההתחלה'; go.disabled = false;
      say(msg, scores[1] > scores[0] ? 'בשורה 2 הצלחתם הרבה יותר. אותן 12 אותיות, אבל רק 4 מילים לזכור!' : 'נסו שוב, ושימו לב אם בשורה 2 יש מילים מוכרות.', 'good');
    }
  }
  ok.addEventListener('click', check);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
  draw();
}

// ─────────────────────── Serial position ───────────────────────
const SERIAL = [
  ['כלב', 'מפתח', 'ענן', 'כיסא', 'תפוח', 'רכבת', 'מנורה', 'שעון', 'דג', 'גשר', 'כובע', 'עיפרון', 'הר', 'מטרייה', 'כוס'],
  ['חתול', 'דלת', 'ירח', 'שולחן', 'בננה', 'אוטובוס', 'נר', 'טלפון', 'ציפור', 'נהר', 'נעל', 'מחק', 'ים', 'מעיל', 'צלחת'],
];
function initSerial() {
  const flash = $('mm-serial-flash'), go = $('mm-serial-go'), showBtn = $('mm-serial-show');
  const input = $('mm-serial-in'), ok = $('mm-serial-ok'), tallyBox = $('mm-serial-tally');
  const svg = $('mm-serial-chart'), msg = $('mm-serial-msg');
  const saved = store('memory-serial') || {};
  let list = saved.list || 0, tally = saved.tally || Array(15).fill(0), revealed = !!saved.revealed, run = 0;
  const save = () => store('memory-serial', { list, tally, revealed });

  function renderTally() {
    tallyBox.innerHTML = SERIAL[list].map((w, i) => `
      <label><span>${i + 1}${revealed ? ' · ' + w : ''}</span><input type="number" min="0" max="99" value="${tally[i] || ''}" data-i="${i}" inputmode="numeric"></label>`).join('');
  }
  tallyBox.addEventListener('input', e => {
    const i = +e.target.dataset.i;
    tally[i] = Math.max(0, parseInt(e.target.value, 10) || 0);
    save(); chart();
  });

  function chart() {
    svg.innerHTML = '';
    const L = 40, R = 585, T = 15, B = 185, max = Math.max(1, ...tally);
    const w = (R - L) / 15;
    el('line', { x1: L, y1: B, x2: R, y2: B, stroke: 'var(--border-strong)' }, svg);
    tally.forEach((v, i) => {
      const h = ((B - T) * v) / max;
      const edge = i < 3 || i > 11;
      el('rect', { x: L + i * w + 4, y: B - h, width: w - 8, height: h, rx: 4, fill: edge ? '#0e7490' : '#94a3b8' }, svg);
      const t = el('text', { x: L + i * w + w / 2, y: B + 18, 'text-anchor': 'middle', class: 'small' }, svg);
      t.textContent = i + 1;
      if (v) { const n = el('text', { x: L + i * w + w / 2, y: B - h - 5, 'text-anchor': 'middle', class: 'small' }, svg); n.textContent = v; }
    });
    const lx = el('text', { x: (L + R) / 2, y: 215, 'text-anchor': 'middle', class: 'small' }, svg);
    lx.textContent = 'המיקום של המילה ברשימה ←';
  }

  go.addEventListener('click', async () => {
    const my = ++run;
    go.disabled = true; input.disabled = true; ok.disabled = true;
    say(msg, 'הסתכלו ונסו לזכור. בלי לכתוב עד הסוף!');
    if (!(await countdown(flash, () => my === run))) return;
    for (const w of SERIAL[list]) {
      flash.textContent = w; await sleep(1700);
      flash.textContent = ''; await sleep(300);
      if (my !== run) return;
    }
    flash.textContent = '✏️ כתבו!';
    input.disabled = false; ok.disabled = false;
    go.disabled = false; go.textContent = '▶ שוב';
    say(msg, 'כתבו על הדף את כל המילים שאתם זוכרים, בכל סדר. יש לכם דקה.');
  });
  showBtn.addEventListener('click', () => {
    revealed = true; save(); renderTally();
    flash.textContent = '📋';
    say(msg, 'הרשימה: ' + SERIAL[list].map((w, i) => `${i + 1}. ${w}`).join('  '));
  });
  ok.addEventListener('click', () => {
    const hits = recalled(input.value, SERIAL[list]);
    hits.forEach(i => { tally[i]++; });
    revealed = true; save(); renderTally(); chart();
    input.disabled = true; ok.disabled = true;
    say(msg, `זכרתם ${hits.length} מתוך 15. המילים שזכרתם נוספו לגרף.`, 'good');
  });
  $('mm-serial-clear').addEventListener('click', () => {
    // A fresh graph also gets the other list, so the class can run it again
    tally = Array(15).fill(0); revealed = false; list = (list + 1) % 2; save(); renderTally(); chart();
    flash.textContent = '15 מילים'; go.textContent = '▶ הצגת הרשימה';
    say(msg, 'הגרף נוקה, ובפעם הבאה תוצג רשימה אחרת.');
  });
  renderTally(); chart();
}

// ─────────────────────── Mirror drawing ───────────────────────
function initMirror() {
  const cv = $('mm-mirror-canvas'), ctx = cv.getContext('2d');
  const timeOut = $('mm-mirror-time'), errOut = $('mm-mirror-err'), msg = $('mm-mirror-msg'), barBox = $('mm-mirror-bars');
  const W = cv.width, H = cv.height, C = { x: W / 2, y: H / 2 + 10 }, BAND = 15;
  const star = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 ? 80 : 190, a = (Math.PI / 5) * k - Math.PI / 2;
    star.push({ x: C.x + r * Math.cos(a), y: C.y + r * Math.sin(a) });
  }
  const START = star[0];
  let pen = [], drawing = false, done = false, t0 = 0, errors = 0, outside = false, visited = new Set(), raf = 0;
  const attempts = [];

  // Nearest segment and distance to it
  function nearest(p) {
    let best = { d: Infinity, s: 0 };
    for (let s = 0; s < 10; s++) {
      const a = star[s], b = star[(s + 1) % 10];
      const dx = b.x - a.x, dy = b.y - a.y;
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
      const d = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
      if (d < best.d) best = { d, s };
    }
    return best;
  }

  function draw() {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    ctx.lineJoin = 'round';
    ctx.beginPath(); star.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = BAND * 2; ctx.stroke();
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.arc(START.x, START.y, 12, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 3; ctx.beginPath();
    pen.forEach((p, i) => (i && !p.gap ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    const last = pen[pen.length - 1];
    if (last) { ctx.fillStyle = outside ? '#dc2626' : '#7c3aed'; ctx.beginPath(); ctx.arc(last.x, last.y, 6, 0, 2 * Math.PI); ctx.fill(); }
  }

  // The pen is the pointer reflected left–right around the middle of the canvas
  function penAt(e) {
    const r = cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
    return { x: W - x, y };
  }

  function tick() {
    if (!drawing || done) return;
    timeOut.textContent = ((performance.now() - t0) / 1000).toFixed(1) + ' ש׳';
    raf = requestAnimationFrame(tick);
  }

  function reset() {
    pen = []; drawing = false; done = false; errors = 0; outside = false; visited = new Set(); t0 = 0;
    cancelAnimationFrame(raf);
    timeOut.textContent = '0.0 ש׳'; errOut.textContent = 'יציאות: 0';
    draw();
    say(msg, 'לחצו על הנקודה הירוקה והתחילו לצייר. זוכרים: העט הפוך!');
  }

  cv.addEventListener('pointerdown', e => {
    if (done) return;
    const p = penAt(e), last = pen[pen.length - 1];
    const startHere = !pen.length && Math.hypot(p.x - START.x, p.y - START.y) < 30;
    const resume = last && Math.hypot(p.x - last.x, p.y - last.y) < 40;
    if (!startHere && !resume) { say(msg, pen.length ? 'המשיכו מהנקודה הסגולה, איפה שעצרתם.' : 'התחילו בנקודה הירוקה (זכרו: היא בצד ההפוך מהיד!).'); return; }
    cv.setPointerCapture(e.pointerId);
    drawing = true;
    if (startHere) { t0 = performance.now(); requestAnimationFrame(tick); say(msg, 'עברו על כל המסלול וחזרו לנקודה הירוקה.'); }
    else requestAnimationFrame(tick);
    pen.push({ ...p, gap: true });
  });
  cv.addEventListener('pointermove', e => {
    if (!drawing || done) return;
    const p = penAt(e), n = nearest(p);
    pen.push(p);
    const out = n.d > BAND;
    if (out && !outside) { errors++; errOut.textContent = `יציאות: ${errors}`; }
    outside = out;
    if (!out) visited.add(n.s);
    if (visited.size === 10 && Math.hypot(p.x - START.x, p.y - START.y) < 18) {
      done = true; drawing = false;
      const secs = (performance.now() - t0) / 1000;
      timeOut.textContent = secs.toFixed(1) + ' ש׳';
      attempts.push({ secs, errors });
      const first = attempts[0];
      bars(barBox, attempts.slice(-6).map((a, i) => [`ניסיון ${attempts.length - Math.min(6, attempts.length) + i + 1} · ${a.errors} יציאות`, +a.secs.toFixed(1)]), Math.max(...attempts.map(a => a.secs)), ' ש׳');
      say(msg, attempts.length > 1 && secs < first.secs
        ? `סיימתם ב־${secs.toFixed(1)} שניות, מהר יותר מהניסיון הראשון (${first.secs.toFixed(1)}). המוח לומד את המיומנות!`
        : `סיימתם ב־${secs.toFixed(1)} שניות. לחצו "ניסיון חדש" ונסו שוב.`, 'good');
    }
    draw();
  });
  const stop = () => { if (drawing && !done) { drawing = false; say(msg, 'עצרתם. לחצו שוב על הנקודה הסגולה כדי להמשיך.'); } };
  cv.addEventListener('pointerup', stop);
  cv.addEventListener('pointercancel', stop);
  $('mm-mirror-reset').addEventListener('click', reset);
  reset();
}

// ─────────────────────── Memory palace ───────────────────────
const PALACE = [
  ['חלב', 'מספריים', 'פיל', 'עוגה', 'כדור', 'מטרייה', 'גיטרה', 'נעל', 'פיצה', 'מפה'],
  ['שעון', 'בננה', 'אריה', 'כרית', 'אופניים', 'מפתח', 'תוף', 'כובע', 'המבורגר', 'ספר'],
];
function initPalace() {
  const wordsBox = $('mm-palace-words'), go = $('mm-palace-go'), timeOut = $('mm-palace-time');
  const input = $('mm-palace-in'), ok = $('mm-palace-ok'), msg = $('mm-palace-msg'), barBox = $('mm-palace-bars');
  let round = 0, timer = 0;
  const scores = [null, null];
  const draw = () => bars(barBox, [['סבב 1: בלי שיטה', scores[0]], ['סבב 2: ארמון זיכרון', scores[1]]], 10, '/10');
  const hide = () => { wordsBox.innerHTML = '<span class="mm-hidden">המילים יופיעו כאן</span>'; };

  seg($('mm-palace-round'), d => {
    round = +d.r; clearInterval(timer); hide(); timeOut.textContent = '';
    input.value = ''; input.disabled = true; ok.disabled = true; go.disabled = false;
    say(msg, round ? 'עכשיו עם השיטה: לכל מילה, תמונה מוזרה בתחנה אחרת במסלול שלכם.' : 'סתם נסו לזכור, בלי שיטה מיוחדת.');
  });
  go.addEventListener('click', () => {
    clearInterval(timer);
    wordsBox.innerHTML = PALACE[round].map(w => `<span>${w}</span>`).join('');
    input.value = ''; input.disabled = true; ok.disabled = true; go.disabled = true;
    let left = 40;
    timeOut.textContent = `⏳ ${left}`;
    timer = setInterval(() => {
      left--;
      timeOut.textContent = `⏳ ${left}`;
      if (left > 0) return;
      clearInterval(timer);
      hide(); timeOut.textContent = '';
      input.disabled = false; ok.disabled = false; input.focus();
      say(msg, 'הקלידו את כל המילים שאתם זוכרים.');
    }, 1000);
  });
  ok.addEventListener('click', () => {
    const n = recalled(input.value, PALACE[round]).length;
    scores[round] = n; draw();
    input.disabled = true; ok.disabled = true; go.disabled = false;
    say(msg, round === 0 ? `${n} מתוך 10. עכשיו עברו לסבב 2, עם ארמון הזיכרון.` : `${n} מתוך 10${scores[0] != null ? ` (בסבב 1: ${scores[0]})` : ''}. השיטה עזרה?`, 'good');
  });
  hide(); draw();
  say(msg, 'סתם נסו לזכור, בלי שיטה מיוחדת. לחצו "40 שניות".');
}

// ─────────────────────── Forgetting curve ───────────────────────
const DAYS = [1, 2, 4, 7, 14, 21];
function initCurve() {
  const svg = $('mm-curve-svg'), daysBox = $('mm-curve-days'), msg = $('mm-curve-msg');
  const reviews = new Set();
  const L = 50, R = 585, T = 20, B = 250, END = 30;
  const x = d => L + (d / END) * (R - L), y = v => B - (v / 100) * (B - T);

  // Simplified model (a power curve, like Ebbinghaus's data): each review brings memory back
  // to 100% and makes the next forgetting slower
  function curve(revs) {
    const pts = [];
    let last = 0, S = 0.15;
    const sorted = [...revs].sort((a, b) => a - b);
    for (let t = 0; t <= END + 1e-9; t += 0.1) {
      while (sorted.length && t >= sorted[0]) {
        const r = sorted.shift();
        pts.push([r, 100 * Math.pow(1 + (r - last) / S, -0.39)], [r, 100]); // the jump back up
        last = r; S *= 2.5;
      }
      pts.push([t, 100 * Math.pow(1 + (t - last) / S, -0.39)]);
    }
    return pts;
  }
  const path = pts => pts.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(v).toFixed(1)}`).join('');

  function draw() {
    svg.innerHTML = '';
    for (const v of [0, 25, 50, 75, 100]) {
      el('line', { x1: L, y1: y(v), x2: R, y2: y(v), stroke: 'var(--border)' }, svg);
      const t = el('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end', class: 'small' }, svg); t.textContent = v + '%';
    }
    for (const d of [0, 5, 10, 15, 20, 25, 30]) {
      const t = el('text', { x: x(d), y: B + 18, 'text-anchor': 'middle', class: 'small' }, svg); t.textContent = d;
    }
    const lx = el('text', { x: (L + R) / 2, y: B + 40, 'text-anchor': 'middle', class: 'small' }, svg); lx.textContent = 'ימים מהלמידה ←';
    const base = curve([]), mine = curve(reviews);
    el('path', { d: path(base), fill: 'none', stroke: '#94a3b8', 'stroke-width': 2, 'stroke-dasharray': '5 5' }, svg);
    el('path', { d: path(mine), fill: 'none', stroke: '#0e7490', 'stroke-width': 3.5 }, svg);
    for (const d of reviews) el('circle', { cx: x(d), cy: y(100), r: 5, fill: '#0e7490' }, svg);
    const endMine = Math.round(mine[mine.length - 1][1]), endBase = Math.round(base[base.length - 1][1]);
    say(msg, reviews.size
      ? `אחרי 30 יום נשאר: ${endMine}% (בלי חזרות: ${endBase}%). ${reviews.size} חזרות קצרות עשו את ההבדל.`
      : `בלי חזרות, אחרי 30 יום נשאר רק ${endBase}%. לחצו על ימים כדי להוסיף חזרות.`, reviews.size ? 'good' : '');
  }
  daysBox.innerHTML = '<span class="lbl">חזרה ביום:</span>' + DAYS.map(d => `<button class="small-btn" data-d="${d}">${d}</button>`).join('');
  daysBox.addEventListener('click', e => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    const d = +b.dataset.d;
    reviews.has(d) ? reviews.delete(d) : reviews.add(d);
    b.classList.toggle('active', reviews.has(d));
    draw();
  });
  draw();
}

// ─────────────────────── Init ───────────────────────
export function initMemory() {
  initPages();
  initCards();
  initDRM();
  initSpan();
  initChunk();
  initSerial();
  initMirror();
  initPalace();
  initCurve();
}
