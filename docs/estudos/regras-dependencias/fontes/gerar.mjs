import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'E:/Projetos/cronograma';
const OUT = path.join(ROOT, 'docs/estudos/regras-dependencias');
const SRC = path.join(OUT, 'fontes');
fs.mkdirSync(SRC, { recursive: true });

const FONT = fs.readFileSync(path.join(ROOT, 'node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2')).toString('base64');

const C = {
  page: '#091827',
  pageGlow: '#0f2a45',
  board: '#143550',
  boardDeep: '#102c46',
  sideHead: '#1e4a7d',
  grid: '#1d5d8e',
  gridSoft: 'rgba(29,93,142,.38)',
  rowLine: '#1b537e',
  text: '#eaf1f8',
  muted: '#8ea8bf',
  dim: '#6f8aa3',
  orange: '#f2a33c',
  green: '#3ec98a',
  white: '#f2f6fb',
  blue: '#4d7ea8',
  red: '#ff6b78',
  redFill: '#f5636d',
  neutralBar: '#45698b',
  card: '#0c2238',
  cardBorder: '#28506f',
};

// Layout
const W = 1600, H = 1000;
const BX = 32, BY = 128, BW = 1536, BH = 742;
const SIDE = 430;
const X0 = BX + SIDE; // 462
const TW = BW - SIDE; // 1106
const HEADER_H = 66;
const GROUP_TOP = BY + HEADER_H; // 194
const GROUP_H = 52;
const ROWS_TOP = GROUP_TOP + GROUP_H; // 246
const ROW_H = 62;
const ROWS_BOTTOM = ROWS_TOP + 8 * ROW_H; // 742
const BAR_H = 22;
const TASK = 20; // elbow gap
const TX = (x) => X0 + x;

const ROWS = [
  { n: 1, name: 'Avaliar - automação UPJ IX', x: 366, w: 20, color: C.orange, after: null },
  { n: 2, name: 'Definir - responsáveis do projeto', x: 470, w: 112, color: C.orange, after: 1 },
  { n: 3, name: 'Criar - plano do projeto', x: 420, w: 96, color: C.orange, after: 2 },
  { n: 4, name: 'Avaliar - volume de MLE no portal d...', x: 570, w: 172, color: C.white, after: 3, selected: true },
  { n: 5, name: 'Prototipar - formulário', x: 570, w: 124, color: C.green, after: 4 },
  { n: 6, name: 'Avaliar - regras de negócio', x: 701, w: 107, color: C.green, after: 4 },
  { n: 7, name: 'Criar - chamado de desenvolvimento', x: 800, w: 22, color: C.green, after: 5 },
  { n: 8, name: 'Apresentar - projeto', x: 832, w: 12, color: C.neutralBar, after: null },
];
for (const r of ROWS) {
  r.top = ROWS_TOP + (r.n - 1) * ROW_H;
  r.yc = r.top + ROW_H / 2;
  r.bottom = r.top + ROW_H;
}
const B = Object.fromEntries(ROWS.map((r) => [r.n, r]));

// Geometry in timeline-relative coords
const PT = (n, side) => {
  const r = B[n];
  if (side === 'L') return [r.x, r.yc];
  if (side === 'R') return [r.x + r.w, r.yc];
  if (side === 'T') return [r.x + r.w / 2, r.yc - BAR_H / 2];
  if (side === 'B') return [r.x + r.w / 2, r.yc + BAR_H / 2];
  throw new Error('side');
};
const R = {
  e12: [[386, 277], [406, 277], [406, 339], [470, 339]],
  e23: [[582, 339], [602, 339], [602, 370], [400, 370], [400, 401], [420, 401]],
  e34: [[516, 401], [536, 401], [536, 463], [570, 463]],
};
const CURRENT = {
  e45: [[742, 463], [762, 463], [762, 494], [550, 494], [550, 525], [570, 525]],
  e46: [[742, 463], [762, 463], [762, 525], [681, 525], [681, 587], [701, 587]],
  e57: [[694, 525], [714, 525], [714, 649], [800, 649]],
};
const RULE_A = {
  e45: [[636, 474], [636, 514]],
  e46: [[730, 474], [730, 576]],
  e57: [[666, 536], [666, 649], [800, 649]],
};
const RULE_B = {
  trunk: [[584, 474], [584, 490], [544, 490], [544, 587]],
  branch5: [[544, 525], [570, 525]],
  branch6: [[544, 587], [701, 587]],
  e57: [[694, 525], [830, 525], [830, 618], [811, 618], [811, 638]],
};
const RULE_C = {
  e45: [[742, 463], [760, 463], [760, 494], [550, 494], [550, 525], [570, 525]],
  e46: [[742, 463], [760, 463], [776, 463], [776, 556], [681, 556], [681, 587], [701, 587]],
  e57: [[666, 536], [666, 649], [800, 649]],
};

// ---------- geometry validation ----------
const chipRects = ROWS.map((r) => ({ id: r.n, x: r.x, y: r.yc - BAR_H / 2, w: r.w, h: BAR_H }));
function insideLength(p, q, rect, eps = 0.35) {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  let t0 = 0, t1 = 1;
  const axes = [
    [p[0], dx, rect.x + eps, rect.x + rect.w - eps],
    [p[1], dy, rect.y + eps, rect.y + rect.h - eps],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o <= lo || o >= hi) return 0;
      continue;
    }
    let a = (lo - o) / d, b = (hi - o) / d;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 >= t1) return 0;
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}
function simplify(points) {
  const out = [];
  for (const pt of points) {
    while (out.length >= 2) {
      const a = out[out.length - 2], b = out[out.length - 1];
      const cross = (b[0] - a[0]) * (pt[1] - b[1]) - (b[1] - a[1]) * (pt[0] - b[0]);
      if (Math.abs(cross) < 1e-7) out.pop(); else break;
    }
    out.push(pt);
  }
  return out;
}
function segInt(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]];
  const s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  const qp = [c[0] - a[0], c[1] - a[1]];
  if (Math.abs(den) < 1e-9) {
    const cross = qp[0] * r[1] - qp[1] * r[0];
    if (Math.abs(cross) > 1e-6) return null;
    const rr = r[0] * r[0] + r[1] * r[1];
    if (rr < 1e-9) return null;
    const t0 = (qp[0] * r[0] + qp[1] * r[1]) / rr;
    const t1 = t0 + (s[0] * r[0] + s[1] * r[1]) / rr;
    const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
    if (hi - lo < 1e-6) return null;
    const p0 = [a[0] + r[0] * lo, a[1] + r[1] * lo];
    const p1 = [a[0] + r[0] * hi, a[1] + r[1] * hi];
    return { collinear: true, len: Math.hypot((p1[0] - p0[0]), (p1[1] - p0[1])), p0, p1 };
  }
  const t = (qp[0] * s[1] - qp[1] * s[0]) / den;
  const u = (qp[0] * r[1] - qp[1] * r[0]) / den;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return { collinear: false, p0: [a[0] + r[0] * t, a[1] + r[1] * t] };
}
function validate(label, routes, opts = {}) {
  const allowOverlap = new Set(opts.allowOverlap || []);
  const events = [];
  const segs = [];
  for (const [name, raw] of Object.entries(routes)) {
    const pts = simplify(raw);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      for (const chip of chipRects) {
        const len = insideLength(a, b, chip);
        if (len > 0.5) events.push('CHIP ' + name + ' atravessa chip ' + chip.id + ' (' + len.toFixed(1) + 'px)');
      }
      segs.push({ name, a, b, idx: i });
    }
  }
  const crossEvents = [];
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const s1 = segs[i], s2 = segs[j];
    if (s1.name === s2.name) continue;
    const hit = segInt(s1.a, s1.b, s2.a, s2.b);
    if (!hit) continue;
    const pair = [s1.name, s2.name].sort().join('|');
    if (hit.collinear) {
      if (!allowOverlap.has(pair)) events.push('SOBREPOSIÇÃO ' + s1.name + ' × ' + s2.name + ' (' + hit.len.toFixed(1) + 'px)');
      else if (!opts.allowedOverlapsReportOnly) crossEvents.push('ok sobreposição intencional ' + s1.name + ' × ' + s2.name + ' (' + hit.len.toFixed(1) + 'px)');
      continue;
    }
    // A point touch (junction / port) is intentional when it is an endpoint of at least one of the two segments.
    const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01;
    const ends1 = near(hit.p0, s1.a) || near(hit.p0, s1.b);
    const ends2 = near(hit.p0, s2.a) || near(hit.p0, s2.b);
    const allowedTouch = opts.allowTouches && opts.allowTouches.has(pair) && (ends1 || ends2);
    if (ends1 || ends2 || allowedTouch) continue;
    events.push('CRUZAMENTO ' + s1.name + ' × ' + s2.name + ' em (' + hit.p0.map((v) => v.toFixed(0)).join(',') + ')');
  }
  console.log('\n[' + label + ']');
  if (crossEvents.length) crossEvents.forEach((e) => console.log('  ' + e));
  if (!events.length) console.log('  OK: 0 travessias em chips, 0 cruzamentos, 0 sobreposições indevidas.');
  else events.forEach((e) => console.log('  ' + e));
  return events;
}
validate('ATUAL', { e12: R.e12, e23: R.e23, e34: R.e34, ...CURRENT });
validate('REGRA A — portas curtas', { e12: R.e12, e23: R.e23, e34: R.e34, ...RULE_A });
validate('REGRA B — feixe (tronco + ramos)', { e12: R.e12, e23: R.e23, e34: R.e34, trunk: RULE_B.trunk, branch5: RULE_B.branch5, branch6: RULE_B.branch6, e57: RULE_B.e57 }, { allowTouches: new Set(['branch5|trunk', 'branch6|trunk']) });
validate('REGRA C — trilhos livres', { e12: R.e12, e23: R.e23, e34: R.e34, ...RULE_C }, { allowOverlap: new Set(['e45|e46']) });

// ---------- SVG helpers ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n = (v) => (Math.round(v * 100) / 100).toString();
function T(x, y, str, o = {}) {
  const { size = 14, weight = 500, fill = C.text, anchor = 'start', ls = 0, opacity = 1, family = 'Figtree', style = '' } = o;
  return '<text x="' + n(x) + '" y="' + n(y) + '" font-family="' + family + '" font-size="' + size + '" font-weight="' + weight + '" fill="' + fill + '" text-anchor="' + anchor + '" letter-spacing="' + ls + '" opacity="' + opacity + '"' + (style ? ' style="' + style + '"' : '') + '>' + esc(str) + '</text>';
}
function RECT(x, y, w, h, o = {}) {
  const { fill = 'none', rx = 0, stroke = 'none', sw = 1, opacity = 1, dash = '', extra = '' } = o;
  return '<rect x="' + n(x) + '" y="' + n(y) + '" width="' + n(w) + '" height="' + n(h) + '" rx="' + rx + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '" opacity="' + opacity + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + (extra ? ' ' + extra : '') + '/>';
}
function LINE(x1, y1, x2, y2, o = {}) {
  const { stroke = C.grid, sw = 1, opacity = 1, dash = '', cap = 'butt' } = o;
  return '<line x1="' + n(x1) + '" y1="' + n(y1) + '" x2="' + n(x2) + '" y2="' + n(y2) + '" stroke="' + stroke + '" stroke-width="' + sw + '" opacity="' + opacity + '" stroke-linecap="' + cap + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
}
function CIRC(cx, cy, r, o = {}) {
  const { fill = 'none', stroke = 'none', sw = 1, opacity = 1, dash = '' } = o;
  return '<circle cx="' + n(cx) + '" cy="' + n(cy) + '" r="' + n(r) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '" opacity="' + opacity + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
}
function trimEnd(points, amount) {
  const pts = points.map((p) => [p[0], p[1]]);
  let remain = amount;
  while (pts.length > 1 && remain > 1e-6) {
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len <= remain + 1e-9) { remain -= len; pts.pop(); }
    else { const t = (len - remain) / len; pts[pts.length - 1] = [a[0] + dx * t, a[1] + dy * t]; remain = 0; }
  }
  return pts;
}
function dOf(points) {
  return 'M ' + points.map((p) => n(p[0]) + ' ' + n(p[1])).join(' L ');
}
function arrowSvg(tip, prev, color, scale = 1) {
  const dx = tip[0] - prev[0], dy = tip[1] - prev[1];
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, px = -uy, py = ux;
  const len = 12 * scale, half = 5.8 * scale;
  const bx = tip[0] - ux * len, by = tip[1] - uy * len;
  const p1 = [bx + px * half, by + py * half], p2 = [bx - px * half, by - py * half];
  return '<polygon points="' + [tip, p1, p2].map((p) => n(p[0]) + ',' + n(p[1])).join(' ') + '" fill="' + color + '"/>';
}
function edgeSvg(points, o = {}) {
  const { color = C.green, dashed = false, width = 3.2, arrow = true, arrowScale = 1, opacity = 1, trim = 7 } = o;
  const pts = points.map((p) => [TX(p[0]), p[1]]);
  let out = '';
  const linePts = arrow ? trimEnd(pts, trim * arrowScale) : pts;
  out += '<path d="' + dOf(linePts) + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round" opacity="' + opacity + '"' + (dashed ? ' stroke-dasharray="8 6"' : '') + '/>';
  if (arrow) {
    let k = pts.length - 1;
    while (k > 0 && Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) < 1e-6) k--;
    out += arrowSvg(pts[pts.length - 1], pts[k - 1], color, arrowScale);
  }
  return out;
}
function tag(cx, cy, num, color = C.redFill, r = 10.5) {
  return CIRC(cx, cy, r, { fill: color, stroke: '#0a1b2c', sw: 2 }) + T(cx, cy + 4.6, String(num), { size: 12, weight: 800, fill: '#ffffff', anchor: 'middle' });
}
function ring(cx, cy, r, color = C.red) {
  return CIRC(cx, cy, r, { stroke: color, sw: 2.2, dash: '4 3', opacity: 0.95 }) + CIRC(cx, cy, r, { stroke: color, sw: 5, opacity: 0.12 });
}
function warnTriangle(cx, cy) {
  return '<g transform="translate(' + n(cx) + ' ' + n(cy) + ')">' +
    '<polygon points="0,-12 13,10 -13,10" fill="#f5636d" stroke="#0b1c2e" stroke-width="2" stroke-linejoin="round"/>' +
    '<rect x="-1.3" y="-4.5" width="2.6" height="7.5" rx="1.3" fill="#fff"/>' +
    '<circle cx="0" cy="6" r="1.6" fill="#fff"/></g>';
}

// ---------- board furniture ----------
function headerBar(cfg) {
  let s = '';
  // brand mark
  s += '<g transform="translate(32 27)">' + RECT(0, 0, 30, 30, { fill: '#143855', rx: 8, stroke: '#2a5f86', sw: 1 }) +
    RECT(6, 8, 18, 4, { fill: C.green, rx: 2 }) + RECT(6, 14, 12, 4, { fill: C.orange, rx: 2 }) + RECT(10, 20, 14, 4, { fill: C.white, rx: 2, opacity: 0.9 }) + '</g>';
  s += T(72, 47, 'CRONOGRAMA · MLE', { size: 12.5, weight: 800, fill: '#d9e8f5', ls: 1.5 });
  s += CIRC(233, 43, 2.2, { fill: '#537b9e' });
  s += T(246, 47, cfg.eyebrow, { size: 11.5, weight: 700, fill: cfg.accent, ls: 1.35 });
  // category pill
  if (cfg.badge) {
    const bw = cfg.badgeWidth || 190;
    const bx = 1458 - 12 - bw;
    s += RECT(bx, 26, bw, 30, { fill: cfg.badgeFill || 'rgba(62,201,138,.12)', rx: 15, stroke: cfg.badgeStroke || 'rgba(62,201,138,.45)', sw: 1 });
    s += T(bx + bw / 2, 45.5, cfg.badge, { size: 10.5, weight: 800, fill: cfg.badgeText || '#63dca3', anchor: 'middle', ls: 1.2 });
  }
  s += RECT(1458, 26, 110, 30, { fill: '#102b45', rx: 15, stroke: '#2a536f', sw: 1 });
  s += T(1513, 45.5, cfg.page, { size: 11.5, weight: 700, fill: '#a9c5dc', anchor: 'middle', ls: 1.2 });
  // title + subtitle
  s += T(32, 89, cfg.title, { size: 32, weight: 750, fill: '#f4f8fc', ls: -0.45 });
  s += T(32, 115, cfg.subtitle, { size: 14.6, weight: 450, fill: '#9bb6ce' });
  return s;
}

function footerCards(cards) {
  let s = '';
  cards.forEach((card, i) => {
    const x = 32 + i * 388, y = 884, w = 372, h = 88;
    s += RECT(x, y, w, h, { fill: '#0f2740', rx: 12, stroke: '#23496b', sw: 1 });
    s += RECT(x + 18, y + 16, 26, 3, { fill: card.accent || C.green, rx: 1.5 });
    s += T(x + 54, y + 21, card.label, { size: 10.5, weight: 800, fill: '#84a7c4', ls: 1.25 });
    s += T(x + 18, y + 48, card.l1, { size: 13.6, weight: 600, fill: '#eaf2fa' });
    s += T(x + 18, y + 69, card.l2, { size: 12.2, weight: 450, fill: '#91aec5' });
  });
  return s;
}

function legend(variant, big, sub, accent) {
  let s = '';
  s += RECT(BX, ROWS_BOTTOM, BW, BY + BH - ROWS_BOTTOM, { fill: '#112e48' });
  s += LINE(BX, ROWS_BOTTOM, BX + BW, ROWS_BOTTOM, { stroke: C.grid, sw: 1, opacity: 0.6 });
  // legend row
  s += T(56, 766, 'LEGENDA', { size: 10.5, weight: 800, fill: '#7697b3', ls: 1.3 });
  let x = 56, y = 792;
  s += LINE(x, y, x + 28, y, { stroke: C.orange, sw: 3.2, cap: 'round' });
  s += T(x + 38, y + 4.5, 'antes de 4', { size: 12.2, fill: '#b9cfe1' });
  x = 190;
  s += RECT(x, y - 6, 28, 12, { fill: C.white, rx: 6 });
  s += T(x + 38, y + 4.5, '4 (selecionada)', { size: 12.2, fill: '#b9cfe1' });
  x = 360;
  s += LINE(x, y, x + 28, y, { stroke: C.green, sw: 3.2, cap: 'round' });
  s += T(x + 38, y + 4.5, 'depois de 4', { size: 12.2, fill: '#b9cfe1' });
  x = 524;
  s += LINE(x, y, x + 26, y, { stroke: C.orange, sw: 3, cap: 'round', dash: '6 5' });
  s += '<g transform="translate(' + (x + 36) + ' ' + (y - 1) + ') scale(.62)">' + warnTriangle(0, 0) + '</g>';
  s += T(x + 55, y + 4.5, 'conflito de datas (2→3)', { size: 12.2, fill: '#b9cfe1' });
  // big + sub
  s += CIRC(65, 826, 4.5, { fill: accent });
  s += T(80, 832, big, { size: 16.2, weight: 650, fill: '#eef5fb' });
  s += T(56, 856, sub, { size: 12.2, weight: 450, fill: '#8faac1' });
  return s;
}

function sideColumn(mode) {
  let s = '';
  // header
  s += RECT(BX, BY, SIDE, HEADER_H, { fill: C.sideHead });
  s += T(56, BY + 39, 'Tarefas/Subtarefas', { size: 14.5, weight: 650, fill: '#f2f6fb' });
  s += T(428, BY + 39, 'APÓS', { size: 10.8, weight: 750, fill: '#9cb5cb', anchor: 'middle', ls: 1.4 });
  // selected background
  s += RECT(BX, B[4].top, SIDE, ROW_H, { fill: 'rgba(32,106,161,.38)' });
  // group
  s += '<path d="M 76 216 L 82 222 L 88 216" fill="none" stroke="#8ea8bf" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  s += T(98, 224, 'Requisitos', { size: 16.5, weight: 600, fill: '#93aec5' });
  // rows
  for (const r of ROWS) {
    s += T(72, r.yc + 4.8, String(r.n), { size: 12.8, weight: 650, fill: r.selected ? '#dce9f5' : '#7f9cb5', anchor: 'end' });
    s += T(86, r.yc + 5.2, r.name, { size: 14.6, weight: r.selected ? 650 : 500, fill: r.selected ? '#ffffff' : '#e6eff8' });
    if (r.after) {
      const col = r.n === 2 || r.n === 3 || r.n === 4 ? C.orange : C.green;
      s += CIRC(428, r.yc, 13.2, { fill: col });
      s += T(428, r.yc + 4.8, String(r.after), { size: 12.8, weight: 800, fill: '#102233', anchor: 'middle' });
    }
  }
  // separators
  for (let i = 0; i <= 8; i++) {
    const y = ROWS_TOP + i * ROW_H;
    s += LINE(BX, y, BX + SIDE, y, { stroke: C.grid, sw: 1, opacity: i === 0 ? 0.7 : 0.28 });
  }
  s += LINE(BX + SIDE, BY, BX + SIDE, ROWS_BOTTOM, { stroke: C.grid, sw: 1.4, opacity: 0.95 });
  s += LINE(BX, GROUP_TOP, BX + SIDE, GROUP_TOP, { stroke: C.grid, sw: 1, opacity: 0.7 });
  return s;
}

function timelineGrid() {
  let s = '';
  // header
  s += RECT(X0, BY, TW, HEADER_H, { fill: '#14344f' });
  const months = [{ label: 'Setembro', x: 0, w: TW / 2 }, { label: 'Outubro', x: TW / 2, w: TW / 2 }];
  for (const m of months) {
    s += T(X0 + m.x + m.w / 2, BY + 20, m.label, { size: 14.2, weight: 600, fill: '#f2f6fb', anchor: 'middle' });
  }
  for (let mi = 0; mi < 2; mi++) {
    const mx = X0 + mi * TW / 2;
    for (let wi = 0; wi < 4; wi++) {
      const wx = mx + wi * (TW / 8);
      s += T(wx + TW / 16, BY + 50, 'W' + (wi + 1), { size: 11.4, weight: 550, fill: '#8fa9bf', anchor: 'middle' });
      if (!(mi === 0 && wi === 0)) {
        s += LINE(wx, BY + 30, wx, BY + HEADER_H, { stroke: C.grid, sw: 1, opacity: wi === 0 ? 0.65 : 0.35 });
      }
      s += LINE(wx, BY + HEADER_H, wx, ROWS_BOTTOM, { stroke: C.grid, sw: 1, opacity: wi === 0 ? 0.7 : 0.3 });
    }
  }
  s += LINE(X0, BY + HEADER_H, X0 + TW, BY + HEADER_H, { stroke: C.grid, sw: 1.2, opacity: 0.85 });
  s += LINE(X0 + TW / 2, BY, X0 + TW / 2, ROWS_BOTTOM, { stroke: C.grid, sw: 1.2, opacity: 0.8 });
  // selected row bg + horizontal row guides
  s += RECT(X0, B[4].top, TW, ROW_H, { fill: 'rgba(32,106,161,.30)' });
  for (const r of ROWS) {
    if (r.selected) continue;
    s += LINE(X0, r.yc, X0 + TW, r.yc, { stroke: C.rowLine, sw: 1.15, opacity: 0.62 });
  }
  for (let i = 0; i <= 8; i++) {
    const y = ROWS_TOP + i * ROW_H;
    s += LINE(X0, y, X0 + TW, y, { stroke: C.grid, sw: 1, opacity: i === 0 ? 0.65 : 0.28 });
  }
  // white selected center line, broken under the chip
  s += LINE(X0, B[4].yc, TX(B[4].x), B[4].yc, { stroke: C.white, sw: 2.3, opacity: 0.95 });
  s += LINE(TX(B[4].x + B[4].w), B[4].yc, X0 + TW, B[4].yc, { stroke: C.white, sw: 2.3, opacity: 0.95 });
  return s;
}

function groupBar() {
  let s = '';
  s += T(TX(390) + 2, 205, 'SGS, SPI, STI 1, Presidência', { size: 12.2, weight: 600, fill: '#c8dcee' });
  s += RECT(TX(390), 212, 470, 21, { fill: '#2563eb', rx: 10.5, opacity: 0.82 });
  return s;
}

function barsSvg() {
  let s = '';
  for (const r of ROWS) {
    const x = TX(r.x), y = r.yc - BAR_H / 2;
    if (r.selected) {
      s += RECT(x - 1.5, y - 1.5, r.w + 3, BAR_H + 3, { fill: C.white, rx: 12.5, stroke: '#ffffff', sw: 1.2 });
    } else {
      s += RECT(x, y, r.w, BAR_H, { fill: r.color, rx: BAR_H / 2 });
    }
  }
  return s;
}

function conflictWarning() {
  // 2->3 marker at leftX=400, y between mid 370 and target 401 => 385.5
  return warnTriangle(TX(400), 385.5) + T(TX(400) - 22, 389, 'conflito', { size: 10.5, weight: 650, fill: '#ff9aa3', anchor: 'end' });
}

function baseEdges() {
  return edgeSvg(R.e12, { color: C.orange }) + edgeSvg(R.e23, { color: C.orange, dashed: true }) + edgeSvg(R.e34, { color: C.orange });
}

function cardPanel(x, y, w, h, num, title, lines, accent = C.red, numColor = C.redFill) {
  let s = '';
  s += RECT(x, y, w, h, { fill: 'rgba(10,29,48,.93)', rx: 12, stroke: C.cardBorder, sw: 1 });
  s += RECT(x, y + 12, 3, h - 24, { fill: accent, rx: 1.5 });
  if (num !== null) {
    s += CIRC(x + 25, y + 25, 11, { fill: numColor });
    s += T(x + 25, y + 29.6, String(num), { size: 12.5, weight: 800, fill: '#fff', anchor: 'middle' });
    s += T(x + 44, y + 30, title, { size: 13.1, weight: 700, fill: '#f2f7fc' });
  } else {
    s += T(x + 18, y + 28, title, { size: 13.1, weight: 700, fill: '#f2f7fc' });
  }
  lines.forEach((ln, i) => {
    s += T(x + 18, y + 53 + i * 17.5, ln, { size: 11.7, weight: 450, fill: '#a9c1d5' });
  });
  return s;
}

// ---------- board renderers ----------
function boardCurrent() {
  let s = '';
  s += timelineGrid() + groupBar();
  // bars first, then edges on top so defects are visible
  s += barsSvg();
  s += baseEdges();
  s += edgeSvg(CURRENT.e45, { color: C.green });
  s += edgeSvg(CURRENT.e46, { color: C.green });
  s += edgeSvg(CURRENT.e57, { color: C.green });
  s += conflictWarning();
  // defect overlays
  // 1: through chip 5 (horizontal at y=525, x 681..694 and vertical x=681)
  s += '<path d="' + dOf([[TX(690), 525], [TX(682), 525], [TX(682), 583]]) + '" fill="none" stroke="' + C.red + '" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity="0.45" stroke-dasharray="3 5"/>';
  s += ring(TX(687), 525, 16);
  s += tag(TX(706), 506, 1);
  // 2: through chip 6 (vertical x=714 between 576..598)
  s += '<path d="' + dOf([[TX(714), 566], [TX(714), 606]]) + '" fill="none" stroke="' + C.red + '" stroke-width="5" stroke-linecap="round" opacity="0.45" stroke-dasharray="3 5"/>';
  s += ring(TX(714), 587, 17);
  s += tag(TX(733), 568, 2);
  // 3: hub overlap + horizontal overlap
  s += RECT(TX(756), 463 - 4, 8, 37, { fill: 'rgba(245,99,109,.25)', rx: 4, stroke: C.red, sw: 1.4, dash: '3 3' });
  s += tag(TX(762), 444, 3);
  s += RECT(TX(692), 525 - 7, 26, 14, { fill: 'rgba(245,99,109,.25)', rx: 7, stroke: C.red, sw: 1.4, dash: '3 3' });
  s += tag(TX(703), 508, 3);
  // 4: big detour loop
  s += ring(TX(550), 494, 15);
  s += tag(TX(550), 466, 4);
  // right cards
  const cx = 1336, cw = 212;
  s += cardPanel(cx, 286, cw, 96, 1, 'Atravessa o chip 5', ['4→6 desce em x=681,', 'dentro da barra da linha 5.']);
  s += cardPanel(cx, 392, cw, 96, 2, 'Fura o chip 6', ['5→7 usa o trilho x=714,', 'bem no meio da barra 6.']);
  s += cardPanel(cx, 498, cw, 96, 3, 'Elos colidem', ['4→5 e 4→6 dividem o', 'cotovelo; 4→6 e 5→7 se', 'sobrepõem.'], C.red, C.redFill);
  s += cardPanel(cx, 106 + 498, cw, 96, 4, 'Volta desnecessária', ['4→5 recua 192 px para', 'contornar a linha 5.']);
  // note: card 3 has 3 lines, custom y adjust? fine (3 lines at 53,70.5,88 -> bottom 525? fits 96)
  return s;
}

function rulesHighlights(mode) {
  let s = '';
  if (mode === 'A') {
    // port halos
    for (const [x, y] of [[TX(636), 510], [TX(730), 570], [TX(800), 649]]) {
      s += CIRC(x, y, 15, { stroke: '#8ff0c4', sw: 1.8, dash: '3 4', opacity: 0.7 });
    }
  }
  if (mode === 'B') {
    // left trunk lane
    s += RECT(TX(544) - 8, 482, 16, 116, { fill: 'rgba(62,201,138,.10)', rx: 8, stroke: 'rgba(143,240,196,.45)', sw: 1, dash: '4 4' });
    // right outer lane
    s += RECT(TX(830) - 8, 518, 16, 110, { fill: 'rgba(62,201,138,.10)', rx: 8, stroke: 'rgba(143,240,196,.45)', sw: 1, dash: '4 4' });
  }
  if (mode === 'C') {
    // corridors
    s += RECT(TX(550), 494 - 8, TX(760) - TX(550), 16, { fill: 'rgba(62,201,138,.10)', rx: 8, stroke: 'rgba(143,240,196,.38)', sw: 1, dash: '4 4' });
    s += RECT(TX(681), 556 - 8, TX(776) - TX(681), 16, { fill: 'rgba(62,201,138,.10)', rx: 8, stroke: 'rgba(143,240,196,.38)', sw: 1, dash: '4 4' });
    // lane ticks
    for (const [x, y1, y2] of [[550, 494, 525], [681, 556, 587]]) {
      s += LINE(TX(x), y1, TX(x), y2, { stroke: '#8ff0c4', sw: 1.2, opacity: 0.6, dash: '2 4' });
    }
  }
  return s;
}

function boardRule(mode) {
  let s = '';
  s += timelineGrid() + groupBar();
  s += rulesHighlights(mode);
  // clean: edges under bars
  s += baseEdges();
  if (mode === 'A') {
    s += edgeSvg(RULE_A.e45, { color: C.green });
    s += edgeSvg(RULE_A.e46, { color: C.green });
    s += edgeSvg(RULE_A.e57, { color: C.green });
  } else if (mode === 'B') {
    // trunk without arrow + branches with arrows + junction dot
    s += edgeSvg(RULE_B.trunk, { color: C.green, arrow: false });
    s += edgeSvg(RULE_B.branch5, { color: C.green });
    s += edgeSvg(RULE_B.branch6, { color: C.green });
    s += edgeSvg(RULE_B.e57, { color: C.green });
    // junction dot
    s += CIRC(TX(544), 525, 4.8, { fill: '#dff9ec', stroke: C.green, sw: 2 });
  } else if (mode === 'C') {
    s += edgeSvg(RULE_C.e45, { color: C.green });
    s += edgeSvg(RULE_C.e46, { color: C.green });
    s += edgeSvg(RULE_C.e57, { color: C.green });
    s += CIRC(TX(760), 463, 4.8, { fill: '#dff9ec', stroke: C.green, sw: 2 });
  }
  s += barsSvg();
  s += conflictWarning();
  // right cards
  const cx = 1336, cw = 212, h = 96;
  if (mode === 'A') {
    s += cardPanel(cx, 286, cw, h, null, 'Porta de topo · 4→5', ['Sobreposição total: sai da', 'base de 4 e entra no topo de 5.', '40 px, zero dobra.'], C.green);
    s += cardPanel(cx, 394, cw, h, null, 'Porta de topo · 4→6', ['Sobreposição parcial: x=730', 'fica fora do chip 5 e dentro', 'de 6. 102 px, zero dobra.'], C.green);
    s += cardPanel(cx, 502, cw, h, null, 'Trilho livre · 5→7', ['x=666 fica à esquerda do', 'chip 6; desce até a linha 7 e', 'entra pela esquerda. 1 dobra.'], C.green);
    s += cardPanel(cx, 630, cw, 88, null, 'Por que funciona', ['A sobreposição horizontal é', 'uma porta livre: nenhum outro', 'chip fica entre 4 e 5/6.'], C.blue);
  } else if (mode === 'B') {
    s += cardPanel(cx, 286, cw, h, null, 'Tronco único · 4→{5,6}', ['4 sai pela base, desce 16 px', 'e vira espinha em x=544 (26 px', 'antes dos chips) até a linha 6.'], C.green);
    s += cardPanel(cx, 394, cw, h, null, 'Derivação marcada', ['O ramo de 5 sai em (544, 525)', 'com ponto de junção; o tronco', 'segue até 587 e entra em 6.'], C.green);
    s += cardPanel(cx, 502, cw, h, null, 'Contorno exterior · 5→7', ['Sai à direita de 5, desce em', 'x=830 (22 px após o chip 6) e', 'entra pelo topo de 7.'], C.green);
    s += cardPanel(cx, 630, cw, 88, null, 'Quando compensa', ['Leques com 3+ destinos na', 'mesma faixa vertical: um tronco', 'substitui N saídas paralelas.'], C.blue);
  } else {
    s += cardPanel(cx, 286, cw, h, null, 'Corredores entre linhas', ['Horizontais só nos vãos y=494', 'e y=556, com 20 px de folga', 'para cada chip.'], C.green);
    s += cardPanel(cx, 394, cw, h, null, 'Trilhos livres', ['Verticais só em x sem chip no', 'caminho: 550, 681, 760 e 776;', 'todos com 20 px de halo.'], C.green);
    s += cardPanel(cx, 502, cw, h, null, 'Convenção FS intacta', ['Todas as setas entram pela', 'esquerda da sucessora; 5→7', 'sai pela base de 5.'], C.green);
    s += cardPanel(cx, 630, cw, 88, null, 'Rede de segurança', ['Sem trilho livre? Aumente o', 'halo ou use porta topo/base.', 'Nunca corte o chip.'], C.blue);
  }
  return s;
}

// ---------- pages ----------
function pageSvg(content) {
  let s = '';
  s += '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">';
  s += '<defs><style>@font-face{font-family:"Figtree";src:url(data:font/woff2;base64,' + FONT + ') format("woff2");font-weight:300 900;}</style>';
  s += '<radialGradient id="glow1" cx="18%" cy="0%" r="80%"><stop offset="0%" stop-color="#1b4a70" stop-opacity=".55"/><stop offset="100%" stop-color="#091827" stop-opacity="0"/></radialGradient>';
  s += '<radialGradient id="glow2" cx="92%" cy="100%" r="70%"><stop offset="0%" stop-color="#13405a" stop-opacity=".5"/><stop offset="100%" stop-color="#091827" stop-opacity="0"/></radialGradient>';
  s += '<clipPath id="boardClip"><rect x="' + BX + '" y="' + BY + '" width="' + BW + '" height="' + BH + '" rx="18"/></clipPath>';
  s += '<filter id="shadow" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="12" stdDeviation="18" flood-color="#020812" flood-opacity=".55"/></filter>';
  s += '</defs>';
  s += RECT(0, 0, W, H, { fill: C.page });
  s += RECT(0, 0, W, H, { fill: 'url(#glow1)' });
  s += RECT(0, 0, W, H, { fill: 'url(#glow2)' });
  // subtle top blueprint grid
  for (let x = 0; x <= W; x += 40) s += LINE(x, 0, x, 124, { stroke: '#1c486b', sw: 1, opacity: x % 200 === 0 ? 0.16 : 0.07 });
  for (let y = 0; y <= 120; y += 40) s += LINE(0, y, W, y, { stroke: '#1c486b', sw: 1, opacity: y % 80 === 0 ? 0.13 : 0.06 });
  s += content;
  s += '</svg>';
  return s;
}
function writePage(file, svg) {
  const html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>' + esc(file) + '</title><style>html,body{margin:0;padding:0;background:#091827;overflow:hidden}svg{display:block}</style></head><body>' + svg + '</body></html>';
  fs.writeFileSync(path.join(SRC, file), html, 'utf8');
  console.log('wrote', path.join(SRC, file));
}

function pageBoard(cfg, mode) {
  let inner = '';
  inner += '<g filter="url(#shadow)">' + RECT(BX, BY, BW, BH, { fill: C.board, rx: 18 }) + '</g>';
  inner += '<g clip-path="url(#boardClip)">';
  inner += sideColumn(mode);
  inner += timelineGrid() + groupBar();
  // erase timelineGrid duplicate in board* functions: they add their own. We'll instead let board functions return only overlays? Simplify: boardX includes timelineGrid; so don't add here.
  inner += '</g>';
  return inner;
}

// Because boardX already paints board furniture, page adds bg + header + boardX + legend + footer.
function buildBoardPage(cfg, mode) {
  let content = headerBar(cfg);
  content += '<g filter="url(#shadow)">' + RECT(BX, BY, BW, BH, { fill: C.board, rx: 18 }) + '</g>';
  content += '<g clip-path="url(#boardClip)">';
  content += sideColumn(mode);
  if (mode === 'current') content += boardCurrent();
  else content += boardRule(mode);
  content += '</g>';
  content += '<g clip-path="url(#boardClip)">' + legend(mode === 'current' ? 'current' : mode, cfg.legendBig, cfg.legendSub, cfg.accent) + '</g>';
  // legend is drawn after board to cover bottom rows zone; but boardX grid ends at ROWS_BOTTOM so legend zone doesn't overlap. However boardCurrent draws cards etc. only above. Legend has opaque rect at bottom, fine; rounded corners still clipped.
  content += footerCards(cfg.cards);
  return pageSvg(content);
}

// Note: boardCurrent / boardRule call timelineGrid + groupBar; buildBoardPage adds side. Good.

// ---------- page definitions ----------
const pages = [];

pages.push({
  file: '01-diagnostico.html',
  cfg: {
    eyebrow: 'PRANCHA 01 · DIAGNÓSTICO',
    accent: '#ff8b94',
    badge: 'ROTEADOR ATUAL', badgeWidth: 160, badgeFill: 'rgba(245,99,109,.12)', badgeStroke: 'rgba(245,99,109,.45)', badgeText: '#ff9aa3',
    page: '01 / 05',
    title: 'Por que o leque 4 → 5, 6, 7 vira um nó',
    subtitle: 'Roteador atual: saída fixa à direita, cotovelo em x₁ + 12 e contorno pela esquerda quando a sucessora já começou.',
    legendBig: 'Os 4 defeitos estão no leque 4 → 5, 4 → 6 e 5 → 7; a corrente 1 → 2 → 3 → 4 já está limpa.',
    legendSub: 'Para evidenciar as travessias, as linhas foram desenhadas sobre os chips; no app elas ficam atrás das barras.',
    cards: [
      { label: 'O QUE ACONTECE', accent: C.red, l1: 'Cada elo calcula seu próprio cotovelo', l2: 'sem olhar os outros chips nem os outros elos.' },
      { label: 'TRAVESSIAS', accent: C.red, l1: '2 chips atravessados: 5 e 6', l2: '4→6 corta a linha 5; 5→7 corta a linha 6.' },
      { label: 'COLISÕES', accent: C.red, l1: '3 trechos colidem ou se sobrepõem', l2: '4→5 e 4→6 dividem o cotovelo; 4→6 e 5→7 se fundem.' },
      { label: 'EFEITO NA LEITURA', accent: C.orange, l1: 'Parece que 6 é uma junção de 5→7', l2: 'e que 4→6 passa por dentro de 5.' },
    ],
  },
  mode: 'current',
});
pages.push({
  file: '02-regra-portas-curtas.html',
  cfg: {
    eyebrow: 'PRANCHA 02 · REGRA A — PORTAS CURTAS',
    accent: C.green,
    badge: '★ RECOMENDADA PARA O MLE', badgeWidth: 218, badgeFill: 'rgba(62,201,138,.14)', badgeStroke: 'rgba(62,201,138,.55)', badgeText: '#6fe3ab',
    page: '02 / 05',
    title: 'Regra das portas adaptativas: entrar pelo lado mais próximo',
    subtitle: 'Se a sucessora já começou, o elo sai pela base da predecessora e entra pelo topo da sucessora — sem contornar nem voltar.',
    legendBig: 'Regra: onde há sobreposição horizontal, use a porta mais próxima — base → topo — em vez de contornar.',
    legendSub: 'A vertical de 40 px (4→5) e 102 px (4→6) substitui a volta de 192 px; 5→7 usa o trilho livre x=666 e entra pela esquerda.',
    cards: [
      { label: 'REGRA', accent: C.green, l1: 'Sobreposição horizontal = porta livre', l2: 'Saia pela base e entre pelo topo, no x mais próximo.' },
      { label: 'MÉTRICAS DO LEQUE', accent: C.green, l1: '0 chips · 0 cruzamentos · 0 sobreposições', l2: 'Só 1 dobra no leque (5→7); 4→5 e 4→6 são retas.' },
      { label: 'QUANDO USAR', accent: C.blue, l1: 'Leques curtos e tarefas empilhadas', l2: 'Quando origem e destinos se sobrepõem na horizontal.' },
      { label: 'CONVENÇÃO', accent: C.blue, l1: 'A seta e o nº em “APÓS” mantêm o fluxo', l2: 'Entrada pelo lado mais próximo, não fixa à esquerda.' },
    ],
  },
  mode: 'A',
});
pages.push({
  file: '03-regra-feixe.html',
  cfg: {
    eyebrow: 'PRANCHA 03 · REGRA B — FEIXE (ESPINHA)',
    accent: '#6fe3ab',
    badge: 'ALTERNATIVA · LEQUES LARGOS', badgeWidth: 214, badgeFill: 'rgba(77,126,168,.14)', badgeStroke: 'rgba(77,126,168,.55)', badgeText: '#9fc4e4',
    page: '03 / 05',
    title: 'Uma espinha para o leque, um contorno para quem cruza a fileira',
    subtitle: 'Elos da mesma origem compartilham um tronco livre à esquerda; o ramo que atravessa a linha 6 contorna por fora e entra por cima de 7.',
    legendBig: 'Regra: mesma origem + destinos empilhados = feixe: uma saída, um tronco livre e ramos em T com junção explícita.',
    legendSub: 'O tronco ocupa o trilho x=544 (26 px antes dos chips); 5→7 contorna a linha 6 por x=830 (22 px depois do chip 6).',
    cards: [
      { label: 'REGRA', accent: C.green, l1: 'Feixe: 1 tronco + ramos em T', l2: 'Elos da mesma origem não competem pelo mesmo cotovelo.' },
      { label: 'MÉTRICAS DO LEQUE', accent: C.green, l1: '0 chips · 0 cruzamentos · 1 tronco', l2: 'Junção explícita no tronco; 3 dobras por elo.' },
      { label: 'QUANDO USAR', accent: C.blue, l1: 'Leques com 3+ sucessoras empilhadas', l2: 'Muitas atividades dependendo da mesma atividade.' },
      { label: 'CUIDADO', accent: C.orange, l1: 'Sem ponto de junção, o tronco vira ambiguidade', l2: 'E o ramo não pode cruzar nem entrar em nenhum chip.' },
    ],
  },
  mode: 'B',
});
pages.push({
  file: '04-regra-trilhos-livres.html',
  cfg: {
    eyebrow: 'PRANCHA 04 · REGRA C — TRILHOS LIVRES',
    accent: '#79c7ff',
    badge: 'REDE GERAL · CONVENÇÃO FS', badgeWidth: 214, badgeFill: 'rgba(77,126,168,.14)', badgeStroke: 'rgba(77,126,168,.55)', badgeText: '#9fc4e4',
    page: '04 / 05',
    title: 'Trilhos livres e corredores entre linhas: tudo entra pela esquerda',
    subtitle: 'Mantém a convenção FS (saída à direita, entrada à esquerda) e troca o cotovelo fixo por trilhos livres + corredores entre linhas.',
    legendBig: 'Regra: todo segmento vive no vazio — horizontal em corredores entre linhas, vertical em trilhos livres de chips.',
    legendSub: 'A seta continua entrando pela esquerda da sucessora; o trilho x=681 contorna o chip 6 com 20 px de folga.',
    cards: [
      { label: 'REGRA', accent: C.green, l1: 'Rota ortogonal em grade livre', l2: 'Desvie de cada chip inflado por um halo de 20 px.' },
      { label: 'MÉTRICAS DO LEQUE', accent: C.green, l1: '0 chips · 0 cruzamentos · 0 sobreposições', l2: 'Todas as setas entram pela esquerda; 9 dobras no leque.' },
      { label: 'QUANDO USAR', accent: C.blue, l1: 'Quando a seta precisa entrar sempre pela esquerda', l2: 'Ou quando o leque se espalha por várias colunas.' },
      { label: 'CUSTO', accent: C.orange, l1: 'Mais dobras e trilhos paralelos', l2: 'Mais previsível e genérica: a rede de segurança.' },
    ],
  },
  mode: 'C',
});

for (const p of pages) {
  const svg = buildBoardPage(p.cfg, p.mode);
  writePage(p.file, svg);
}

// =====================================================================
// PRANCHA 05 — SÍNTESE / ÁRVORE DE DECISÃO
// =====================================================================
function flowArrow(x1, y1, x2, y2, color = '#5f89ab', sw = 2) {
  let s = LINE(x1, y1, x2, y2, { stroke: color, sw, cap: 'round' });
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, px = -uy, py = ux, len = 9, half = 5;
  const bx = x2 - ux * len, by = y2 - uy * len;
  s += '<polygon points="' + [n(x2) + ',' + n(y2), n(bx + px * half) + ',' + n(by + py * half), n(bx - px * half) + ',' + n(by - py * half)].join(' ') + '" fill="' + color + '"/>';
  return s;
}

function qBox(num, y, title, desc, accent = '#79c7ff') {
  const x = 60, w = 360, h = 72;
  let s = '';
  s += RECT(x, y, w, h, { fill: '#12314c', stroke: '#2f658f', rx: 12 });
  s += RECT(x, y + 12, 4, h - 24, { fill: accent, rx: 2 });
  s += CIRC(x + 27, y + 27, 11, { fill: '#1d5c8b' });
  s += T(x + 27, y + 31.5, String(num), { size: 12.5, weight: 800, fill: '#fff', anchor: 'middle' });
  s += T(x + 46, y + 31, title, { size: 13.5, weight: 700, fill: '#f2f7fc' });
  s += T(x + 46, y + 51, desc, { size: 11.4, weight: 450, fill: '#9db8ce' });
  return s;
}

function rBox(x, y, w, h, title, lines, color, fill, stroke) {
  let s = '';
  s += RECT(x, y, w, h, { fill, stroke, rx: 12, sw: 1.1 });
  s += T(x + 18, y + 26, title, { size: 13.4, weight: 800, fill: color, ls: 0.3 });
  lines.forEach((ln, i) => {
    s += T(x + 18, y + 47 + i * 17, ln, { size: 11.5, weight: 450, fill: '#aec6d9' });
  });
  return s;
}

function miniEdge5(X, Y, points, o = {}) {
  const { color = C.green, arrow = true, dashed = false, trim = 4.0, width = 2.15 } = o;
  const pts = points.map((p) => [X(p[0]), Y(p[1])]);
  const linePts = arrow ? trimEnd(pts, trim) : pts;
  let s = '<path d="' + dOf(linePts) + '" fill="none" stroke="' + color + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round"' + (dashed ? ' stroke-dasharray="5 4"' : '') + '/>';
  if (arrow) {
    let k = pts.length - 1;
    while (k > 0 && Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]) < 1e-6) k--;
    s += arrowSvg(pts[pts.length - 1], pts[k - 1], color, 0.5);
  }
  return s;
}

function miniBoard(x, y, mode) {
  let s = '';
  const top = y + 62;
  const X = (relX) => x + 40 + (relX - 544) * 0.58;
  const Y = (relY) => top + 16 + (relY - 463) * (28 / 62);
  // row guides + labels
  for (const num of [4, 5, 6, 7]) {
    const yy = Y(B[num].yc);
    s += LINE(x + 36, yy, x + 228, yy, { stroke: '#1b537e', sw: 1, opacity: 0.55 });
    s += T(x + 21, yy + 4.2, String(num), { size: 10.6, weight: num === 4 ? 800 : 650, fill: num === 4 ? '#eaf1f8' : '#8fa9bf' });
  }
  // highlights
  if (mode === 'A') {
    for (const [rx, ry] of [[636, 514], [730, 576], [800, 649]]) {
      s += CIRC(X(rx), Y(ry), 6.4, { stroke: '#8ff0c4', sw: 1.3, dash: '2 2.5', opacity: 0.8 });
    }
  } else if (mode === 'B') {
    s += RECT(X(544) - 4, Y(490), 8, Y(587) - Y(490), { fill: 'rgba(62,201,138,.10)', rx: 4, stroke: 'rgba(143,240,196,.5)', sw: 1, dash: '3 3' });
    s += RECT(X(830) - 4, Y(525), 8, Y(618) - Y(525), { fill: 'rgba(62,201,138,.10)', rx: 4, stroke: 'rgba(143,240,196,.5)', sw: 1, dash: '3 3' });
  } else if (mode === 'C') {
    s += RECT(X(550), Y(494) - 3.2, X(760) - X(550), 6.4, { fill: 'rgba(62,201,138,.16)', rx: 3, stroke: 'rgba(143,240,196,.42)', sw: 1, dash: '3 3' });
    s += RECT(X(681), Y(556) - 3.2, X(776) - X(681), 6.4, { fill: 'rgba(62,201,138,.16)', rx: 3, stroke: 'rgba(143,240,196,.42)', sw: 1, dash: '3 3' });
  }
  // edges under bars
  if (mode === 'A') {
    s += miniEdge5(X, Y, RULE_A.e45);
    s += miniEdge5(X, Y, RULE_A.e46);
    s += miniEdge5(X, Y, RULE_A.e57);
  } else if (mode === 'B') {
    s += miniEdge5(X, Y, RULE_B.trunk, { arrow: false });
    s += miniEdge5(X, Y, RULE_B.branch5);
    s += miniEdge5(X, Y, RULE_B.branch6);
    s += miniEdge5(X, Y, RULE_B.e57);
  } else {
    s += miniEdge5(X, Y, RULE_C.e45);
    s += miniEdge5(X, Y, RULE_C.e46);
    s += miniEdge5(X, Y, RULE_C.e57);
  }
  // bars
  for (const num of [4, 5, 6, 7]) {
    const r = B[num];
    const bw = r.w * 0.58, bh = 10, bx = X(r.x), by = Y(r.yc) - bh / 2;
    s += RECT(bx, by, bw, bh, { fill: r.color, rx: bh / 2, stroke: num === 4 ? '#ffffff' : 'none', sw: num === 4 ? 1 : 0 });
  }
  // junction dots
  if (mode === 'B') {
    s += CIRC(X(544), Y(525), 2.9, { fill: '#dff9ec', stroke: C.green, sw: 1.3 });
  } else if (mode === 'C') {
    s += CIRC(X(760), Y(463), 2.9, { fill: '#dff9ec', stroke: C.green, sw: 1.3 });
  }
  return s;
}

function ruleCard(x, y, cfg) {
  const w = 244, h = 342;
  let s = '';
  s += RECT(x, y, w, h, { fill: '#0c2238', rx: 14, stroke: cfg.stroke || '#28506f', sw: 1.2 });
  // letter badge + name
  s += RECT(x + 14, y + 14, 28, 28, { fill: cfg.tint, rx: 8, stroke: cfg.stroke || '#28506f', sw: 1 });
  s += T(x + 28, y + 33, cfg.letter, { size: 15, weight: 800, fill: cfg.accent, anchor: 'middle' });
  s += T(x + 50, y + 27, cfg.name, { size: 15.2, weight: 700, fill: '#f2f7fc' });
  s += T(x + 50, y + 45, cfg.tag, { size: 10.9, weight: 500, fill: '#8fa9bf' });
  s += miniBoard(x, y, cfg.mode);
  s += LINE(x + 16, y + 186, x + w - 16, y + 186, { stroke: '#234b6c', sw: 1 });
  s += T(x + 16, y + 208, cfg.metric, { size: 12.5, weight: 700, fill: '#dff1fb' });
  s += T(x + 16, y + 230, cfg.desc1, { size: 11.4, weight: 450, fill: '#a6bfd3' });
  s += T(x + 16, y + 247, cfg.desc2, { size: 11.4, weight: 450, fill: '#a6bfd3' });
  s += RECT(x + 14, y + 274, w - 28, 28, { fill: cfg.pillFill, rx: 14, stroke: cfg.pillStroke, sw: 1 });
  s += T(x + w / 2, y + 292.5, cfg.pill, { size: 10.1, weight: 800, fill: cfg.pillText, anchor: 'middle', ls: 0.45 });
  return s;
}

function invTile(x, y, title, l1, l2, accent) {
  const w = 371, h = 90;
  let s = '';
  s += RECT(x, y, w, h, { fill: '#0d2740', rx: 12, stroke: '#244b6d', sw: 1 });
  s += CIRC(x + 25, y + 26, 10.5, { fill: 'rgba(62,201,138,.10)', stroke: 'rgba(255,255,255,.08)', sw: 1 });
  s += '<path d="M ' + n(x + 20.5) + ' ' + n(y + 26) + ' L ' + n(x + 23.8) + ' ' + n(y + 29.4) + ' L ' + n(x + 30) + ' ' + n(y + 22.2) + '" fill="none" stroke="' + accent + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
  s += T(x + 44, y + 31, title, { size: 13.4, weight: 700, fill: '#f2f7fc' });
  s += T(x + 18, y + 55, l1, { size: 11.5, weight: 450, fill: '#a8c0d4' });
  s += T(x + 18, y + 72, l2, { size: 11.5, weight: 450, fill: '#a8c0d4' });
  return s;
}

function buildSummaryPage() {
  let s = '';
  s += headerBar({
    eyebrow: 'PRANCHA 05 · SÍNTESE',
    accent: '#ffd166',
    badge: 'REGRA CONSOLIDADA', badgeWidth: 178, badgeFill: 'rgba(255,209,102,.10)', badgeStroke: 'rgba(255,209,102,.45)', badgeText: '#ffd166',
    page: '05 / 05',
    title: 'A regra em uma frase: ocupe o vazio, nunca o chip',
    subtitle: 'Três camadas de decisão — porta mais próxima, feixe para leques e trilhos/corredores como rede — resolvem o leque do MLE sem cruzamentos.',
  });
  // panels
  s += RECT(32, 128, 708, 742, { fill: 'rgba(15,39,64,.94)', rx: 16, stroke: '#23496b', sw: 1.2 });
  s += RECT(758, 128, 810, 742, { fill: 'rgba(15,39,64,.94)', rx: 16, stroke: '#23496b', sw: 1.2 });

  // ---- left: decision tree ----
  s += T(60, 160, 'ÁRVORE DE DECISÃO', { size: 11.8, weight: 800, fill: '#9fc4e4', ls: 1.3 });
  s += T(60, 179, 'Aplique na ordem e pare na primeira rota livre.', { size: 11.6, weight: 450, fill: '#839fb8' });

  s += qBox(1, 198, 'Há vão livre entre o fim de A e o início de B?', 'x₂ − (x₁ + 12) ≥ 2 px e nenhum chip no caminho');
  s += qBox(2, 294, 'A e B se sobrepõem na horizontal?', 'B começa antes do fim de A (pode ser conflito)');
  s += qBox(3, 390, 'A origem tem 3+ sucessoras empilhadas?', 'várias atividades dependem da mesma atividade');

  // results
  s += rBox(454, 198, 258, 72, 'ROTA EM Z', ['Sai à direita de A, entra pela esquerda de B.', 'É o caso 1→2 e 3→4, sem desvio.'], '#6fe3ab', 'rgba(62,201,138,.09)', 'rgba(62,201,138,.42)');
  s += rBox(454, 284, 258, 92, 'TRILHO LIVRE + CORREDOR', ['Sem sobreposição: contorna por fora,', 'em trilho livre e corredor entre linhas;', 'a seta entra pela esquerda de B.'], '#9bd5ff', 'rgba(77,126,168,.12)', 'rgba(121,199,255,.42)');
  s += rBox(454, 380, 258, 92, 'FEIXE + PORTA CURTA', ['1 tronco livre + ramos em T com junção;', 'o que não for leque usa porta curta.', 'Vira o “ônibus” do leque.'], '#8be8c5', 'rgba(62,201,138,.09)', 'rgba(62,201,138,.42)');
  s += rBox(60, 496, 360, 78, 'PORTAS CURTAS  ★', ['Sobreposição sem leque largo: base → topo', 'no x mais próximo, sem contornar.'], '#6fe3ab', 'rgba(62,201,138,.11)', 'rgba(62,201,138,.55)');

  // connectors + labels
  s += flowArrow(420, 234, 454, 234) + T(437, 227, 'SIM', { size: 10.2, weight: 800, fill: '#6fe3ab', anchor: 'middle', ls: 0.5 });
  s += flowArrow(420, 330, 454, 330) + T(437, 323, 'NÃO', { size: 10.2, weight: 800, fill: '#ffb26b', anchor: 'middle', ls: 0.5 });
  s += flowArrow(420, 426, 454, 426) + T(437, 419, 'SIM', { size: 10.2, weight: 800, fill: '#6fe3ab', anchor: 'middle', ls: 0.5 });
  s += flowArrow(240, 270, 240, 294) + T(248, 286, 'NÃO', { size: 10.2, weight: 800, fill: '#ff9aa3', ls: 0.5 });
  s += flowArrow(240, 366, 240, 390) + T(248, 382, 'SIM', { size: 10.2, weight: 800, fill: '#6fe3ab', ls: 0.5 });
  s += flowArrow(240, 462, 240, 496) + T(248, 484, 'NÃO', { size: 10.2, weight: 800, fill: '#ff9aa3', ls: 0.5 });
  s += flowArrow(240, 574, 240, 602, '#b77c86') + T(248, 592, 'exceção', { size: 10.2, weight: 750, fill: '#ffb3bb', ls: 0.3 });

  // fallback box
  s += RECT(60, 602, 652, 108, { fill: 'rgba(255,107,120,.065)', stroke: 'rgba(255,107,120,.42)', rx: 12, sw: 1.1 });
  s += T(80, 630, 'NENHUMA ROTA LIVRE? PONTE COMO ÚLTIMO RECURSO', { size: 13.3, weight: 800, fill: '#ffb3bb', ls: 0.3 });
  s += T(80, 653, '1. Tente outra porta (topo/base) ou aumente o halo.', { size: 11.6, weight: 450, fill: '#b8cadb' });
  s += T(80, 670, '2. Se cruzar for inevitável: ponte a 90° com gap de 6 px, longe do chip.', { size: 11.6, weight: 450, fill: '#b8cadb' });
  s += T(80, 687, '3. Nunca sobreponha dois elos em colinearidade — nem esconda atrás da barra.', { size: 11.6, weight: 450, fill: '#b8cadb' });

  // applying to MLE
  s += RECT(60, 728, 652, 122, { fill: 'rgba(62,201,138,.07)', stroke: 'rgba(62,201,138,.4)', rx: 12, sw: 1.1 });
  s += T(80, 756, 'APLICANDO AO LEQUE DO MLE', { size: 12, weight: 800, fill: '#6fe3ab', ls: 1.1 });
  s += T(80, 781, '4→5 e 4→6: sobreposição horizontal → portas curtas (base → topo).', { size: 12.2, weight: 500, fill: '#d3e3f1' });
  s += T(80, 800, '5→7: desce em x=666, à esquerda do chip 6, e entra pela esquerda de 7.', { size: 12.2, weight: 500, fill: '#d3e3f1' });
  s += T(80, 819, 'Resultado: 0 chips atravessados · 0 cruzamentos · 0 sobreposições.', { size: 12.2, weight: 650, fill: '#8ff0c4' });
  s += '<g transform="translate(686 748)">' + CIRC(0, 0, 13, { fill: 'rgba(62,201,138,.18)', stroke: 'rgba(62,201,138,.6)', sw: 1.2 }) +
    '<path d="M -5.5 0.2 L -1.6 4 L 5.8 -4.2" fill="none" stroke="#8ff0c4" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g>';

  // ---- right: scoreboard ----
  s += T(786, 160, 'PLACAR DAS REGRAS', { size: 11.8, weight: 800, fill: '#9fc4e4', ls: 1.3 });
  s += T(1540, 160, 'Métricas do mesmo leque 4→{5,6} e 5→7', { size: 11.5, weight: 450, fill: '#839fb8', anchor: 'end' });
  s += ruleCard(786, 174, {
    letter: 'A', name: 'Portas curtas', tag: 'entra pelo lado mais próximo', mode: 'A',
    accent: '#6fe3ab', tint: 'rgba(62,201,138,.14)', stroke: 'rgba(62,201,138,.65)',
    metric: '0 chips · 0 cruz. · 1 dobra',
    desc1: 'Sobreposição horizontal vira porta:', desc2: 'base → topo, no x mais próximo.',
    pill: '★ ESCOLHA PARA O LEQUE DO MLE', pillFill: 'rgba(62,201,138,.16)', pillStroke: 'rgba(62,201,138,.55)', pillText: '#7ce8b5',
  });
  s += ruleCard(1040, 174, {
    letter: 'B', name: 'Feixe (espinha)', tag: '1 tronco + ramos em T', mode: 'B',
    accent: '#8be8c5', tint: 'rgba(62,201,138,.10)', stroke: 'rgba(62,201,138,.4)',
    metric: '0 chips · 0 cruz. · 3 dobras/elo',
    desc1: 'Tronco em x=544 para 4→{5,6};', desc2: '5→7 contorna o chip 6 por fora.',
    pill: 'LEQUES COM 3+ SUCCESSORAS', pillFill: 'rgba(77,126,168,.16)', pillStroke: 'rgba(121,199,255,.4)', pillText: '#9fd0f5',
  });
  s += ruleCard(1294, 174, {
    letter: 'C', name: 'Trilhos livres', tag: 'tudo entra pela esquerda', mode: 'C',
    accent: '#79c7ff', tint: 'rgba(77,126,168,.16)', stroke: 'rgba(121,199,255,.45)',
    metric: '0 chips · 0 cruz. · 9 dobras',
    desc1: 'Convenção FS: toda seta entra pela', desc2: 'esquerda, em trilhos livres.',
    pill: 'CONVENÇÃO FS / REDE GERAL', pillFill: 'rgba(77,126,168,.16)', pillStroke: 'rgba(121,199,255,.4)', pillText: '#9fd0f5',
  });

  // invariants
  s += T(786, 546, 'INVARIANTES — SEMPRE', { size: 11.8, weight: 800, fill: '#9fc4e4', ls: 1.3 });
  s += T(1540, 546, 'Sem exceção: valem para qualquer uma das três regras.', { size: 11.5, weight: 450, fill: '#839fb8', anchor: 'end' });
  s += invTile(786, 558, 'Halo mínimo ao redor do chip', 'Nenhum segmento entra no retângulo do chip + folga.', 'No MLE usamos 20 px; o mínimo aceitável é 8 px.', C.green);
  s += invTile(1169, 558, 'Zero colinearidade entre elos', 'Dois elos nunca dividem o mesmo trecho — exceto', 'um tronco de feixe com junção marcada.', C.green);
  s += invTile(786, 660, 'Cruzamento só em ponte, a 90°', 'Se inevitável: cruze perpendicular com gap de 6 px,', 'longe do chip; nunca em T disfarçado ou atrás da barra.', '#ffd166');
  s += invTile(1169, 660, 'Porta + seta + número em “APÓS”', 'A seta aponta para a atividade certa e o número da', 'predecessora confirma a leitura sem legenda extra.', '#79c7ff');

  // preference order pills
  s += T(786, 778, 'ORDEM DE PREFERÊNCIA — PARE NA PRIMEIRA QUE SERVE', { size: 11.2, weight: 800, fill: '#9fc4e4', ls: 1.1 });
  const pills = [
    { x: 786, w: 178, txt: '1º  A · portas curtas', fill: 'rgba(62,201,138,.14)', stroke: 'rgba(62,201,138,.5)', color: '#8be8c5' },
    { x: 980, w: 202, txt: '2º  B · feixe (3+ destinos)', fill: 'rgba(77,126,168,.16)', stroke: 'rgba(121,199,255,.42)', color: '#9fd0f5' },
    { x: 1198, w: 178, txt: '3º  C · trilhos livres', fill: 'rgba(77,126,168,.16)', stroke: 'rgba(121,199,255,.42)', color: '#9fd0f5' },
    { x: 1392, w: 148, txt: 'fallback · ponte', fill: 'rgba(255,107,120,.10)', stroke: 'rgba(255,107,120,.4)', color: '#ffb3bb' },
  ];
  for (const p of pills) {
    s += RECT(p.x, 794, p.w, 38, { fill: p.fill, rx: 19, stroke: p.stroke, sw: 1 });
    s += T(p.x + p.w / 2, 817.5, p.txt, { size: 11.4, weight: 700, fill: p.color, anchor: 'middle' });
  }
  for (const ax of [972, 1190, 1384]) s += T(ax, 819, '→', { size: 12.5, weight: 700, fill: '#5f89ab', anchor: 'middle' });

  // consolidated footer
  s += RECT(32, 884, 1536, 88, { fill: '#0f2740', rx: 12, stroke: '#2a5678', sw: 1.1 });
  s += RECT(52, 900, 26, 3, { fill: '#ffd166', rx: 1.5 });
  s += T(88, 906, 'REGRA CONSOLIDADA', { size: 10.5, weight: 800, fill: '#ffd166', ls: 1.25 });
  s += T(52, 934, 'Um elo só ocupa espaço vazio: escolhe a porta mais próxima, compartilha um tronco quando é leque e contorna por trilhos livres.', { size: 16.8, weight: 650, fill: '#eef5fb' });
  s += T(52, 958, 'Se cruzar for inevitável, cruza em ponte a 90° com gap de 6 px — nunca por dentro de um chip, nunca sobrepondo outro elo.', { size: 13.3, weight: 450, fill: '#96b2c9' });
  return pageSvg(s);
}

writePage('05-regra-consolidada.html', buildSummaryPage());
