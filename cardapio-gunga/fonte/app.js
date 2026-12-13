{
'use strict';
// ====================== constantes ======================
const PW = 1190, PH = 843;                       // folha A3 paisagem, em pontos (igual ao arquivo original)
const LANGS = ['pt', 'en', 'es'];
const LANG_NAME = { pt: 'Português', en: 'English', es: 'Español' };
const ASSETS = { bg1: { f: 'bg1.jpg', w: 3306, h: 2342 }, bg2: { f: 'bg2.jpg', w: 3306, h: 2342 }, blank: { f: 'bg-blank.jpg', w: 3306, h: 2342 } };
const C = { name: '#00507C', price: '#E95D2F', desc: '#1F2A30', group: '#244060', wave: '#1F5A87', cardapio: '#00507C', tTop: '#E2550E', tBot: '#F8A51F', tLine: '#B9480C', shadow: '#7A7A7A' };
const BASE = { name: 19, price: 13.5, desc: 11.4, combo: 16, group: 16, title: 30, gapItem: 6, gapSec: 16 };
const FONT_FACE = { narrow: ['Arial Narrow', false], sans: ['Arial', false], bold: ['Arial', true], comic: ['Comic Sans MS', false] };
const DRAFT_KEY = 'cardapio-gunga-rascunho';

// ====================== estado ======================
let G = null;               // contornos das fontes
let S = null;               // dados do cardápio
let lang = 'pt', curPage = 0, tab = 'itens', query = '';
let savedJSON = '', savedAt = '';
let selCode = null;
const openItems = new Set(), openSecs = new Set();
const confirmDel = { code: null, sec: null };
const hist = [], redo = [];
const imgs = {};            // nome -> {bytes, url, img}
const cap = { artifact: null, downloads: null, sample: null, readOnly: false };
let lastLayout = [];        // info de colunas por página
let preEdit = null;

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r2 = v => Math.round(v * 100) / 100;
const tx = (o, L) => (o && (o[L] || o.pt)) || '';
const up = s => s.toLocaleUpperCase('pt-BR');
const snapItem = it => it.name.pt + '|' + it.desc.pt;
const snapSec = s => s.title.pt + '|' + (s.sub ? s.sub.pt : '');
const uid = () => Math.random().toString(36).slice(2, 9);
const fmtBRL = n => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function priceText(it, L) {
  if (typeof it.price === 'number') return fmtBRL(it.price);
  if (it.price === 'consultar') return tx(S.labels.consultar, L);
  return '';
}
function priceInput(it) {
  if (typeof it.price === 'number') return it.price.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (it.price === 'consultar') return 'A consultar';
  return '';
}
function parsePrice(v) {
  let s = String(v).trim();
  if (!s) return { ok: true, v: null };
  if (/consult/i.test(s)) return { ok: true, v: 'consultar' };
  s = s.replace(/r\$/i, '').replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false };
  return { ok: true, v: Math.round(parseFloat(s) * 100) / 100 };
}

// ====================== fontes e texto ======================
const glyphCache = {};
function glyph(font, ch) {
  const key = font + ch;
  if (glyphCache[key]) return glyphCache[key];
  const f = G[font];
  let g = f.g[ch];
  if (!g) {
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    g = f.g[base] || f.g['?'];
  }
  const cmds = [];
  const re = /([MLCZ])([^MLCZ]*)/g; let m;
  while ((m = re.exec(g[1]))) { cmds.push(m[1]); const t = m[2].trim(); if (t) for (const n of t.split(/\s+/)) cmds.push(+n); }
  return (glyphCache[key] = { adv: g[0], cmds });
}
function measure(font, size, str) {
  let w = 0; for (const ch of str) w += glyph(font, ch).adv;
  return w * size / G[font].upm;
}
function wrap(font, size, str, maxW) {
  // mantém juntos trechos curtos entre parênteses, como "(P/ 4 PESSOAS)"
  const raw = String(str).split(/\s+/).filter(Boolean), words = [];
  for (let i = 0; i < raw.length; i++) {
    let w = raw[i];
    if (w.startsWith('(') && !w.includes(')')) {
      let j = i, g = w; while (j + 1 < raw.length && !raw[j].includes(')')) { j++; g += ' ' + raw[j]; }
      if (g.includes(')') && g.length <= 22) { w = g; i = j; }
    }
    words.push(w);
  }
  const lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (!cur || measure(font, size, t) <= maxW) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}
// percorre o contorno de um texto chamando o "pincel" (SVG, PDF ou canvas)
function outline(font, size, x, y, str, pen) {
  const f = G[font], k = size / f.upm; let cx = x;
  for (const ch of str) {
    const g = glyph(font, ch), a = g.cmds;
    for (let i = 0; i < a.length;) {
      const c = a[i++];
      if (c === 'M') { pen.M(cx + a[i] * k, y - a[i + 1] * k); i += 2; }
      else if (c === 'L') { pen.L(cx + a[i] * k, y - a[i + 1] * k); i += 2; }
      else if (c === 'C') { pen.C(cx + a[i] * k, y - a[i + 1] * k, cx + a[i + 2] * k, y - a[i + 3] * k, cx + a[i + 4] * k, y - a[i + 5] * k); i += 6; }
      else pen.Z();
    }
    cx += g.adv * k;
  }
}
function svgPen() {
  const p = [];
  return { p, M: (x, y) => p.push('M' + r2(x) + ' ' + r2(y)), L: (x, y) => p.push('L' + r2(x) + ' ' + r2(y)), C: (a, b, c, d, e, f) => p.push('C' + r2(a) + ' ' + r2(b) + ' ' + r2(c) + ' ' + r2(d) + ' ' + r2(e) + ' ' + r2(f)), Z: () => p.push('Z'), d: () => p.join('') };
}
function pdfPen() {
  const p = [], Y = y => r2(PH - y);
  return { p, M: (x, y) => p.push(r2(x) + ' ' + Y(y) + ' m'), L: (x, y) => p.push(r2(x) + ' ' + Y(y) + ' l'), C: (a, b, c, d, e, f) => p.push(r2(a) + ' ' + Y(b) + ' ' + r2(c) + ' ' + Y(d) + ' ' + r2(e) + ' ' + Y(f) + ' c'), Z: () => p.push('h'), d: () => p.join('\n') };
}
// linhas de um bloco de texto já alinhadas
function lineXY(op) {
  return op.lines.map((t, i) => {
    const w = measure(op.font, op.size, t);
    let x = op.x; if (op.align === 'r') x -= w; else if (op.align === 'c') x -= w / 2;
    return { t, x, y: op.y + i * (op.lh || 0), w };
  });
}
function textPath(op, pen, dx = 0, dy = 0) {
  for (const l of lineXY(op)) outline(op.font, op.size, l.x + dx, l.y + dy, l.t, pen);
  return pen;
}
function cmdsPath(cmds, pen) {
  for (const c of cmds) { if (c[0] === 'M') pen.M(c[1], c[2]); else if (c[0] === 'L') pen.L(c[1], c[2]); else if (c[0] === 'C') pen.C(c[1], c[2], c[3], c[4], c[5], c[6]); else pen.Z(); }
  return pen;
}
function wave(cx, y, w, amp, halfLen) {
  const n = Math.max(4, Math.round(w / halfLen)); const hw = w / n; let x = cx - w / 2; const cmds = [['M', x, y]];
  for (let i = 0; i < n; i++) { const s = i % 2 ? 1 : -1, h = s * amp * 4 / 3; cmds.push(['C', x + hw / 3, y + h, x + 2 * hw / 3, y + h, x + hw, y]); x += hw; }
  return cmds;
}

// ====================== layout ======================
function frameById(id) { for (const p of S.pages) for (const f of p.frames) if (f.id === id) return f; return null; }
function pageOfFrame(id) { return S.pages.findIndex(p => p.frames.some(f => f.id === id)); }
function secItems(sec) { return S.items.filter(i => i.sec === sec.id && !i.hidden); }

function titleBlock(fr, sec, L, s) {
  const sT = Math.max(s, 0.8);
  const t = up(tx(sec.title, L) || ' '), sub = up(tx(sec.sub, L));
  let A = BASE.title * sT, B = A * 0.62;
  const a = sub ? t + ' :' : t, b = sub ? ' ' + sub : '';
  let wa = measure('bold', A, a), wb = b ? measure('bold', B, b) : 0;
  if (wa + wb > fr.w) { const k = fr.w / (wa + wb); A *= k; B *= k; wa *= k; wb *= k; }
  const cap = A * 0.72, waveGap = 8 * sT, waveH = 6 * sT, after = 9 * s;
  const h = cap + waveGap + waveH + after;
  return {
    h, draw(y0, ops) {
      const base = y0 + cap, x = fr.x + (fr.w - wa - wb) / 2;
      ops.push({ k: 'text', font: 'bold', size: A, x, y: base, lines: [a], style: 'title', sec: sec.id });
      if (b) ops.push({ k: 'text', font: 'bold', size: B, x: x + wa, y: base, lines: [b], style: 'title', sec: sec.id });
      const ww = Math.min(Math.max((wa + wb) * 0.72, 120), 255 * sT);
      ops.push({ k: 'path', cmds: wave(fr.x + fr.w / 2, base + waveGap + waveH / 2, ww, 2.1 * sT, 24 * sT), stroke: C.wave, sw: 1.5 * sT });
      ops.push({ k: 'hit', sec: sec.id, x: fr.x - 6, y: y0 - 4, w: fr.w + 12, h: h - after + 6 });
    }
  };
}
function itemBlock(fr, it, L, s) {
  const nS = BASE.name * s, pS = BASE.price * s, dS = BASE.desc * s;
  const price = priceText(it, L), pw = price ? measure('bold', pS, price) : 0;
  const label = it.code + '. ' + up(tx(it.name, L));
  const nl = wrap('narrow', nS, label, fr.w - (pw ? pw + 10 * s : 0));
  const desc = tx(it.desc, L), dl = desc ? wrap('sans', dS, desc, fr.w) : [];
  const nLH = nS * 1.06, dLH = dS * 1.25, first = nS * 0.74, lastN = first + (nl.length - 1) * nLH;
  let h, dBase = 0;
  if (dl.length) { dBase = lastN + nS * 0.24 + dS * 0.95; h = dBase + (dl.length - 1) * dLH + dS * 0.26; } else h = lastN + nS * 0.24;
  return {
    h, draw(y0, ops) {
      ops.push({ k: 'text', font: 'narrow', size: nS, x: fr.x, y: y0 + first, lh: nLH, lines: nl, color: C.name, code: it.code, role: 'name' });
      if (price) ops.push({ k: 'text', font: 'bold', size: pS, x: fr.x + fr.w, y: y0 + first, lines: [price], align: 'r', color: C.price, code: it.code, role: 'price' });
      if (dl.length) ops.push({ k: 'text', font: 'sans', size: dS, x: fr.x, y: y0 + dBase, lh: dLH, lines: dl, color: C.desc, code: it.code, role: 'desc' });
      ops.push({ k: 'hit', code: it.code, x: fr.x - 6, y: y0 - 3, w: fr.w + 12, h: h + 6 });
    }
  };
}
function comboBlock(fr, group, items, L, s, first) {
  const nS = BASE.combo * s, pS = BASE.price * s, gS = BASE.group * s, rowH = nS * 1.6, sep = first ? 0 : 14 * s;
  const gw = group ? measure('bold', gS, group) : 0;
  const colX = fr.x + (group ? Math.max(gw + 44 * s, 104 * s) : 0);
  const rows = items.map(it => {
    const price = priceText(it, L), pw = price ? measure('bold', pS, price) : 0;
    const nl = wrap('narrow', nS, it.code + '. ' + up(tx(it.name, L)), fr.x + fr.w - colX - pw - 8 * s);
    return { it, price, nl };
  });
  const rowsH = rows.reduce((a, r) => a + rowH + (r.nl.length - 1) * nS * 1.06, 0);
  return {
    h: sep + rowsH, draw(y0, ops) {
      if (!first) ops.push({ k: 'path', cmds: [['M', fr.x + fr.w * 0.1, y0 + sep / 2], ['L', fr.x + fr.w * 0.9, y0 + sep / 2]], stroke: '#F2AE84', sw: 1.3 * s });
      let y = y0 + sep;
      if (group) ops.push({ k: 'text', font: 'bold', size: gS, x: fr.x, y: y0 + sep + rowsH / 2 + gS * 0.36, lines: [group], color: C.group });
      for (const r of rows) {
        const hh = rowH + (r.nl.length - 1) * nS * 1.06, mid = y + rowH / 2, base = mid + nS * 0.36;
        if (group) {
          const x1 = fr.x + gw + 8 * s, x2 = colX - 7 * s;
          ops.push({ k: 'path', cmds: [['M', x1, mid], ['L', x2 - 4 * s, mid]], stroke: C.wave, sw: 0.9 * s });
          ops.push({ k: 'path', cmds: [['M', x2, mid], ['L', x2 - 6 * s, mid - 2.6 * s], ['L', x2 - 6 * s, mid + 2.6 * s], ['Z']], fill: C.wave });
        }
        ops.push({ k: 'text', font: 'narrow', size: nS, x: colX, y: base, lh: nS * 1.06, lines: r.nl, color: C.name, code: r.it.code, role: 'name' });
        if (r.price) ops.push({ k: 'text', font: 'bold', size: pS, x: fr.x + fr.w, y: base, lines: [r.price], align: 'r', color: C.price, code: r.it.code, role: 'price' });
        ops.push({ k: 'hit', code: r.it.code, x: colX - 4, y: y, w: fr.x + fr.w - colX + 10, h: hh });
        y += hh;
      }
    }
  };
}
function buildFrame(fr, secs, L, s) {
  const blocks = []; let nItem = 0, nSec = 0;
  secs.forEach((sec, si) => {
    const tb = titleBlock(fr, sec, L, s);
    tb.gap = si ? BASE.gapSec * s : 0; tb.kind = si ? 'sec' : ''; if (si) nSec++;
    blocks.push(tb);
    const its = secItems(sec);
    if (sec.style === 'combos') {
      const groups = []; for (const it of its) { const g = (it.group || '').trim(); let e = groups.find(x => x.g === g); if (!e) groups.push(e = { g, list: [] }); e.list.push(it); }
      groups.forEach((g, gi) => { const b = comboBlock(fr, up(g.g), g.list, L, s, gi === 0); b.gap = gi ? 0 : 0; b.kind = gi ? 'item' : 'title'; blocks.push(b); if (gi) nItem++; else nItem += 0.5; });
    } else {
      its.forEach((it, ii) => { const b = itemBlock(fr, it, L, s); b.gap = ii ? BASE.gapItem * s : 0; b.kind = ii ? 'item' : 'title'; blocks.push(b); nItem += ii ? 1 : 0.5; });
    }
  });
  const h = blocks.reduce((a, b) => a + b.h + b.gap, 0);
  return { blocks, h, nItem, nSec };
}
function decorOps(d, L, ops) {
  if (d.t === 'cardapio') {
    const t = tx(S.labels.cardapio, L); const size = Math.min(50, 300 / measure('comic', 1, t));
    ops.push({ k: 'text', font: 'comic', size, x: d.x, y: d.y, lines: [t], align: 'c', color: C.cardapio, decor: 'cardapio' });
    ops.push({ k: 'path', cmds: wave(d.x, d.y + 16, 270, 3, 22), stroke: '#E95D2F', sw: 2 });
  } else if (d.t === 'insta') {
    ops.push({ k: 'text', font: 'bold', size: 15, x: d.x, y: d.y, lines: [S.settings.instagram || ''], color: C.cardapio, decor: 'insta' });
  }
}
function layoutPage(pi, L) {
  const pg = S.pages[pi], ops = [{ k: 'img', name: pg.bg, x: 0, y: 0, w: PW, h: PH }], info = [];
  for (const d of pg.decor || []) decorOps(d, L, ops);
  for (const fr of pg.frames) {
    const secs = S.sections.filter(s => s.frame === fr.id);
    if (!secs.length) { info.push({ fr, s: 1, over: false, empty: true, free: fr.h }); continue; }
    let s = 1, b = buildFrame(fr, secs, L, 1);
    if (b.h > fr.h) {
      let lo = 0.5, hi = 1;
      for (let i = 0; i < 13; i++) { const m = (lo + hi) / 2; if (buildFrame(fr, secs, L, m).h <= fr.h) lo = m; else hi = m; }
      s = lo; b = buildFrame(fr, secs, L, s);
    }
    const over = b.h > fr.h + 0.5, extra = Math.max(0, fr.h - b.h), units = b.nItem + 2 * b.nSec;
    const add = units ? Math.min(extra / units, 20 * s) : 0;
    let y = fr.y;
    for (const bl of b.blocks) { y += bl.gap + (bl.kind === 'item' ? add : bl.kind === 'title' ? add / 2 : bl.kind === 'sec' ? 2 * add : 0); bl.draw(y, ops); y += bl.h; }
    info.push({ fr, s, over, free: Math.max(0, fr.y + fr.h - y) });
  }
  return { ops, info };
}

// ====================== desenho SVG ======================
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function svgFor(ops, o) {
  // o: {preview, imgHref(name), editable}
  const defs = [], body = [], hits = [], byColor = new Map(); let gi = 0;
  const flush = () => { for (const [col, d] of byColor) body.push(`<path fill="${col}" d="${d.join('')}"/>`); byColor.clear(); };
  for (const op of ops) {
    if (op.k === 'img') { flush(); body.push(`<image x="${op.x}" y="${op.y}" width="${op.w}" height="${op.h}" preserveAspectRatio="none" ${o.preview ? 'href' : 'xlink:href'}="${o.imgHref(op.name)}"/>`); }
    else if (op.k === 'path') {
      flush();
      const d = cmdsPath(op.cmds, svgPen()).d();
      body.push(op.fill ? `<path fill="${op.fill}" d="${d}"/>` : `<path fill="none" stroke="${op.stroke}" stroke-width="${r2(op.sw)}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`);
    } else if (op.k === 'text') {
      if (o.editable) { flush(); body.push(svgTextEl(op)); continue; }
      if (op.style === 'title') {
        flush();
        const id = 'tg' + (gi++), top = op.y - op.size * 0.74;
        defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${r2(top)}" x2="0" y2="${r2(op.y)}"><stop offset="0" stop-color="${C.tTop}"/><stop offset="1" stop-color="${C.tBot}"/></linearGradient>`);
        body.push(`<path fill="${C.shadow}" fill-opacity="0.5" d="${textPath(op, svgPen(), op.size * 0.035, op.size * 0.045).d()}"/>`);
        body.push(`<path fill="url(#${id})" stroke="${C.tLine}" stroke-width="${r2(op.size * 0.012)}" stroke-linejoin="round" d="${textPath(op, svgPen()).d()}"/>`);
      } else {
        const d = textPath(op, svgPen()).d();
        if (!byColor.has(op.color)) byColor.set(op.color, []);
        byColor.get(op.color).push(d);
      }
    } else if (op.k === 'hit' && o.preview) {
      hits.push(`<rect class="hit${(op.code != null && op.code === selCode) ? ' sel' : ''}" ${op.code != null ? `data-code="${op.code}"` : `data-sec="${esc(op.sec)}"`} x="${r2(op.x)}" y="${r2(op.y)}" width="${r2(op.w)}" height="${r2(op.h)}" rx="4"/>`);
    }
  }
  flush();
  return { defs: defs.join(''), body: body.join('\n'), hits: hits.join('') };
}
function svgTextEl(op) {
  const [fam, bold] = FONT_FACE[op.font];
  const fill = op.style === 'title' ? '#EE7A1C' : op.color;
  return lineXY(op).map(l => `<text x="${r2(l.x)}" y="${r2(l.y)}" font-family="${fam}" font-size="${r2(op.size)}"${bold ? ' font-weight="bold"' : ''} fill="${fill}" xml:space="preserve">${esc(l.t)}</text>`).join('\n');
}

// ====================== prévia ======================
let rafId = 0;
function scheduleRender() { if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; renderPreview(); }); }
function renderPreview() {
  if (!G || !S) return;
  if (curPage >= S.pages.length) curPage = S.pages.length - 1;
  lastLayout = S.pages.map((_, i) => layoutPage(i, lang).info);
  const { ops, info } = layoutPage(curPage, lang);
  const sv = svgFor(ops, { preview: true, imgHref: n => imgs[n] ? imgs[n].url : '' });
  const frames = $('#showFrames').checked || info.some(f => f.over)
    ? info.map(f => (f.over || $('#showFrames').checked) ? `<rect class="frame${f.over ? ' over' : ''}" x="${f.fr.x}" y="${f.fr.y}" width="${f.fr.w}" height="${f.fr.h}"/>${$('#showFrames').checked ? `<text class="flabel" x="${f.fr.x + 4}" y="${f.fr.y + f.fr.h - 5}">${esc(f.fr.name)}</text>` : ''}` : '').join('') : '';
  $('#sheet').innerHTML = `<svg viewBox="0 0 ${PW} ${PH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Prévia da página ${curPage + 1} do cardápio"><defs>${sv.defs}</defs>${sv.body}${frames}${sv.hits}</svg>`;
  // mensagens de encaixe
  const msgs = [];
  lastLayout.forEach((inf, pi) => inf.forEach(f => {
    if (f.over) msgs.push(`Página ${pi + 1} · ${f.fr.name}: não coube nem com letra pequena. Mova uma seção para outra coluna ou página.`);
  }));
  const small = info.filter(f => !f.over && f.s < 0.86).map(f => `${f.fr.name} (${Math.round(f.s * 100)}%)`);
  const fm = $('#fitmsg');
  fm.className = 'fitmsg' + (msgs.length ? ' bad' : '');
  fm.textContent = msgs.length ? msgs.join(' ') : small.length ? `Letras reduzidas para caber: ${small.join(', ')}.` : 'Tudo cabe no tamanho normal de letra.';
  renderPageTabs();
}
function renderPageTabs() {
  $('#pageTabs').innerHTML = S.pages.map((p, i) => {
    const over = lastLayout[i] && lastLayout[i].some(f => f.over);
    return `<button data-page="${i}" aria-pressed="${i === curPage}">Página ${i + 1}${over ? ' ⚠' : ''}</button>`;
  }).join('');
}

// ====================== lista de edição ======================
const ICON_CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
const ICON_MORE = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
function frameOptions(sel) {
  return S.pages.map((p, pi) => p.frames.map(f => `<option value="${f.id}"${f.id === sel ? ' selected' : ''}>Página ${pi + 1} · ${esc(f.name)}</option>`).join('')).join('');
}
function isPendingNew(code) { return S.log.some(l => !l.done && l.kind === 'novo' && l.code === code); }
function staleItem(it) { return LANGS.slice(1).some(L => it.tr?.[L] !== snapItem(it) || (!it.name[L] && it.name.pt)); }
function staleSec(s) { return LANGS.slice(1).some(L => s.tr?.[L] !== snapSec(s) || (!s.title[L] && s.title.pt)); }
function matches(it) {
  if (!query) return true;
  const q = query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (String(it.code) === q.replace('#', '')) return true;
  return LANGS.some(L => (it.name[L] + ' ' + it.desc[L]).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q));
}
function renderList() {
  if (!S) return;
  const html = [];
  for (const sec of S.sections) {
    const its = S.items.filter(i => i.sec === sec.id && matches(i));
    if (query && !its.length) continue;
    const open = openSecs.has(sec.id);
    html.push(`<section class="sec" data-sec="${esc(sec.id)}"><div class="sec-h">
      <input class="sec-title" data-sec="${esc(sec.id)}" data-f="title.pt" value="${esc(sec.title.pt)}" aria-label="Título da seção">
      <button class="icon" data-act="sec-more" data-sec="${esc(sec.id)}" aria-expanded="${open}" aria-label="Opções da seção">${ICON_MORE}</button></div>
      <div class="where">${esc(whereText(sec))}</div>
      ${open ? secMore(sec) : ''}
      <ul class="items">${its.map(itemRow).join('')}</ul>
      ${query ? '' : `<button class="add" data-act="add-item" data-sec="${esc(sec.id)}">+ Adicionar item em ${esc(up(sec.title.pt))}</button>`}
    </section>`);
  }
  if (!html.length) html.push('<p class="empty">Nenhum item encontrado.</p>');
  $('#list').innerHTML = html.join('');
  renderTrNotice();
}
function whereText(sec) {
  const pi = pageOfFrame(sec.frame), f = frameById(sec.frame);
  const n = S.items.filter(i => i.sec === sec.id && !i.hidden).length;
  return `Página ${pi + 1} · ${f ? f.name : '?'} · ${n} ${n === 1 ? 'item' : 'itens'}${sec.style === 'combos' ? ' · estilo combos' : ''}`;
}
function secMore(sec) {
  const id = esc(sec.id), inFrame = S.sections.filter(s => s.frame === sec.frame), idx = inFrame.indexOf(sec);
  const nItems = S.items.filter(i => i.sec === sec.id).length;
  const stale = staleSec(sec);
  return `<div class="more" style="padding-left:12px">
    <label class="fld">Onde aparece<select class="sec-frame" data-sec="${id}" data-f="frame">${frameOptions(sec.frame)}</select></label>
    <div class="trbar">Traduções do título ${stale ? '<span class="tag warn">desatualizada</span>' : '<span class="tag ok">em dia</span>'}${cap.sample ? `<button class="btn" data-act="tr-sec" data-sec="${id}">Traduzir com Claude</button>` : ''}</div>
    <div class="grid2"><label class="fld">Título em inglês<input data-sec="${id}" data-f="title.en" value="${esc(sec.title.en)}"></label><label class="fld">Título em espanhol<input data-sec="${id}" data-f="title.es" value="${esc(sec.title.es)}"></label></div>
    <label class="fld">Subtítulo (opcional, aparece ao lado do título)<input data-sec="${id}" data-f="sub.pt" value="${esc(sec.sub.pt)}" placeholder="ex.: GARRAFA + 5 RED BULL"></label>
    ${sec.sub.pt ? `<div class="grid2"><label class="fld">Subtítulo em inglês<input data-sec="${id}" data-f="sub.en" value="${esc(sec.sub.en)}"></label><label class="fld">Subtítulo em espanhol<input data-sec="${id}" data-f="sub.es" value="${esc(sec.sub.es)}"></label></div>` : ''}
    <label class="fld">Estilo<select data-sec="${id}" data-f="style"><option value="list"${sec.style !== 'combos' ? ' selected' : ''}>Lista de pratos</option><option value="combos"${sec.style === 'combos' ? ' selected' : ''}>Combos com grupos (ex.: WHISKY / VODKA)</option></select></label>
    <div class="acts"><button class="btn" data-act="sec-up" data-sec="${id}"${idx <= 0 ? ' disabled' : ''}>↑ Subir na coluna</button><button class="btn" data-act="sec-down" data-sec="${id}"${idx >= inFrame.length - 1 ? ' disabled' : ''}>↓ Descer</button>
    <button class="btn danger" data-act="sec-del" data-sec="${id}"${nItems ? ' disabled title="Mova ou exclua os itens antes"' : ''}>Excluir seção</button></div>
    ${confirmDel.sec === sec.id ? `<div class="confirm">Excluir a seção vazia “${esc(sec.title.pt)}”? <button class="btn danger" data-act="sec-del-ok" data-sec="${id}">Excluir</button><button class="btn" data-act="cancel-del">Cancelar</button></div>` : ''}
  </div>`;
}
function itemRow(it) {
  const open = openItems.has(it.code), sec = S.sections.find(s => s.id === it.sec);
  const cls = ['it', it.code === selCode ? 'sel' : '', it.hidden ? 'hidden' : '', isPendingNew(it.code) ? 'new' : ''].join(' ');
  return `<li class="${cls}" data-code="${it.code}"><div class="row">
    <span class="code" title="Código no sistema">${it.code}</span>
    <input class="nm" data-code="${it.code}" data-f="name.pt" value="${esc(it.name.pt)}" aria-label="Nome do item ${it.code}">
    <input class="pr" data-code="${it.code}" data-f="price" value="${esc(priceInput(it))}" inputmode="decimal" placeholder="R$" aria-label="Preço do item ${it.code}">
    <button class="icon" data-act="it-more" data-code="${it.code}" aria-expanded="${open}" aria-label="Detalhes do item ${it.code}">${ICON_CHEV}</button></div>
    ${open ? itemMore(it, sec) : ''}</li>`;
}
function itemMore(it, sec) {
  const c = it.code, stale = staleItem(it);
  const its = S.items.filter(i => i.sec === it.sec), idx = its.indexOf(it);
  return `<div class="more">
    <label class="fld">Descrição / observações (gramatura, acompanhamentos)<textarea data-code="${c}" data-f="desc.pt" rows="2">${esc(it.desc.pt)}</textarea></label>
    <div class="trbar">Traduções ${stale ? '<span class="tag warn">desatualizada</span>' : '<span class="tag ok">em dia</span>'}${cap.sample ? `<button class="btn" data-act="tr-item" data-code="${c}">Traduzir com Claude</button>` : ''}</div>
    <div class="grid2">
      <label class="fld">Nome em inglês<input data-code="${c}" data-f="name.en" value="${esc(it.name.en)}"></label>
      <label class="fld">Nome em espanhol<input data-code="${c}" data-f="name.es" value="${esc(it.name.es)}"></label>
      ${it.desc.pt || it.desc.en || it.desc.es ? `<label class="fld">Descrição em inglês<textarea data-code="${c}" data-f="desc.en" rows="2">${esc(it.desc.en)}</textarea></label>
      <label class="fld">Descrição em espanhol<textarea data-code="${c}" data-f="desc.es" rows="2">${esc(it.desc.es)}</textarea></label>` : ''}
    </div>
    ${sec && sec.style === 'combos' ? `<label class="fld">Grupo do combo (ex.: WHISKY)<input data-code="${c}" data-f="group" value="${esc(it.group || '')}"></label>` : ''}
    <label class="fld">Seção<select data-code="${c}" data-f="sec">${S.sections.map(s => `<option value="${esc(s.id)}"${s.id === it.sec ? ' selected' : ''}>${esc(up(s.title.pt))}</option>`).join('')}</select></label>
    <div class="acts">
      <button class="btn" data-act="it-up" data-code="${c}"${idx <= 0 ? ' disabled' : ''}>↑ Subir</button>
      <button class="btn" data-act="it-down" data-code="${c}"${idx >= its.length - 1 ? ' disabled' : ''}>↓ Descer</button>
      <button class="btn" data-act="it-hide" data-code="${c}">${it.hidden ? 'Voltar ao cardápio' : 'Ocultar do cardápio'}</button>
      <button class="btn danger" data-act="it-del" data-code="${c}">Excluir</button>
    </div>
    ${confirmDel.code === c ? `<div class="confirm">Excluir o item ${c}? O código ${c} não volta a ser usado. <button class="btn danger" data-act="it-del-ok" data-code="${c}">Excluir</button><button class="btn" data-act="cancel-del">Cancelar</button></div>` : ''}
  </div>`;
}
function renderTrNotice() {
  const n = S.items.filter(staleItem).length + S.sections.filter(staleSec).length;
  $('#trNotice').innerHTML = n ? `<div class="notice warn">${n} ${n === 1 ? 'texto está' : 'textos estão'} sem tradução atualizada para inglês/espanhol. Enquanto isso, a versão estrangeira mostra o texto em português.${cap.sample ? `<br><button class="btn pri" data-act="tr-all">Traduzir tudo com Claude</button>` : ''}</div>` : '';
}

// ====================== aba sistema ======================
const KIND = { novo: 'Item novo', preco: 'Preço alterado', nome: 'Nome alterado', oculto: 'Saiu do cardápio (oculto)', reativado: 'Voltou ao cardápio', removido: 'Excluído' };
function logLine(l) {
  const it = S.items.find(i => i.code === l.code);
  const name = it ? up(it.name.pt) : (l.name ? up(l.name) : '');
  let det = '';
  if (l.kind === 'novo') det = it ? (priceText(it, 'pt') || 'sem preço') : '';
  else if (l.from != null || l.to != null) det = `${l.from || '—'} → ${l.to || '—'}`;
  return { name, det };
}
function renderSistema() {
  const pend = S.log.filter(l => !l.done), done = S.log.filter(l => l.done).slice(-15).reverse();
  const li = l => { const { name, det } = logLine(l); return `<li class="${l.done ? 'done' : ''}"><input type="checkbox" data-act="log-toggle" data-id="${l.id}"${l.done ? ' checked' : ''} aria-label="Marcar como lançado"><span class="c">${l.code}</span><div><b>${esc(KIND[l.kind])}</b> · ${esc(name)}<small>${esc(det)} · ${new Date(l.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></div></li>`; };
  $('#pane-sistema').innerHTML = `
   <div class="card"><h3>Próximo código</h3><p>Todo item novo recebe este número. Códigos nunca se repetem, mesmo de itens excluídos.</p><div class="big">${S.nextCode}</div></div>
   <div class="card"><h3>Para lançar no sistema de gestão</h3><p>O que mudou no cardápio e ainda precisa ser cadastrado no sistema. Marque cada linha depois de lançar.</p>
     ${pend.length ? `<ul class="log">${pend.map(li).join('')}</ul><div class="acts"><button class="btn pri" data-act="log-copy">Copiar lista</button><button class="btn" data-act="log-all">Marcar tudo como lançado</button></div>` : '<p class="empty">Nada pendente. Tudo o que mudou já foi lançado.</p>'}
   </div>
   ${done.length ? `<div class="card"><h3>Lançados recentemente</h3><ul class="log">${done.map(li).join('')}</ul></div>` : ''}
   <div class="card"><h3>Códigos fora de uso</h3><p>Não são reaproveitados para evitar confusão no sistema.</p>
     ${S.retired.length ? `<ul class="log">${S.retired.map(r => `<li style="grid-template-columns:52px 1fr"><span class="c">${r.code}</span><div>${esc(up(r.name || ''))}</div></li>`).join('')}</ul>` : '<p class="empty">Nenhum.</p>'}</div>
   <div class="card"><h3>Cópia de segurança</h3><p>Guarde um arquivo com todos os dados do cardápio, ou restaure a partir dele.</p>
     <div class="acts"><button class="btn" data-act="backup">Baixar cópia (.json)</button><button class="btn" data-act="restore">Restaurar de arquivo</button></div></div>`;
  updatePendCount();
}
function updatePendCount() { const n = S.log.filter(l => !l.done).length; $('#pendCount').textContent = n ? n : ''; }

// ====================== aba páginas ======================
function renderPaginas() {
  const pages = S.pages.map((p, pi) => `<div class="card"><h3>Página ${pi + 1}${pi === 0 ? ' (frente)' : pi === 1 ? ' (verso)' : ''}</h3>
     ${p.frames.map(f => { const secs = S.sections.filter(s => s.frame === f.id); const inf = lastLayout[pi]?.find(x => x.fr.id === f.id);
       return `<div class="framebox"><b>${esc(f.name)}</b> ${inf ? (inf.over ? '<span class="tag warn">não coube</span>' : inf.empty ? '<span class="tag ok">vazia</span>' : inf.s < 0.995 ? `<span class="tag warn">letra ${Math.round(inf.s * 100)}%</span>` : '<span class="tag ok">cabe folgado</span>') : ''}
       ${secs.length ? `<ol>${secs.map(s => `<li>${esc(up(s.title.pt))}</li>`).join('')}</ol>` : '<p class="empty">Nenhuma seção aqui.</p>'}</div>`; }).join('')}
     ${pi > 1 ? `<div class="acts" style="margin-top:10px"><button class="btn danger" data-act="page-del" data-page="${pi}"${p.frames.some(f => S.sections.some(s => s.frame === f.id)) ? ' disabled title="Mova as seções antes"' : ''}>Excluir página</button></div>` : ''}
   </div>`).join('');
  $('#pane-paginas').innerHTML = `${pages}
   <button class="btn newsec" data-act="page-add">+ Nova página (fundo da praia, 3 colunas)</button>
   <div class="card" style="margin-top:12px"><h3>Textos fixos</h3><p>Aparecem na arte, fora das seções.</p>
    <label class="fld">Instagram<input data-lab="insta" value="${esc(S.settings.instagram)}"></label>
    <div class="grid2" style="margin-top:8px">${LANGS.map(L => `<label class="fld">Título “Cardápio” · ${LANG_NAME[L]}<input data-lab="cardapio.${L}" value="${esc(S.labels.cardapio[L])}"></label>`).join('')}
    ${LANGS.map(L => `<label class="fld">Preço “A consultar” · ${LANG_NAME[L]}<input data-lab="consultar.${L}" value="${esc(S.labels.consultar[L])}"></label>`).join('')}</div></div>`;
}

// ====================== mudanças, histórico, registro ======================
function snapshot() { return JSON.stringify(S); }
function pushHist(prev) { hist.push(prev || snapshot()); if (hist.length > 80) hist.shift(); redo.length = 0; updateUndo(); }
function updateUndo() { $('#undoBtn').disabled = !hist.length; $('#redoBtn').disabled = !redo.length; }
function restoreSnap(js) { S = JSON.parse(js); afterChange(true); }
function undo() { if (!hist.length) return; redo.push(snapshot()); restoreSnap(hist.pop()); updateUndo(); }
function redoFn() { if (!redo.length) return; hist.push(snapshot()); restoreSnap(redo.pop()); updateUndo(); }
let draftT = 0;
function afterChange(structural) {
  if (structural) { renderList(); if (tab === 'sistema') renderSistema(); if (tab === 'paginas') renderPaginas(); }
  updatePendCount(); scheduleRender(); updateStatus();
  clearTimeout(draftT); draftT = setTimeout(saveDraft, 600);
  if (tab === 'paginas' && !structural) setTimeout(renderPaginasIfIdle, 50);
}
function renderPaginasIfIdle() { if (tab === 'paginas' && !document.activeElement?.matches('#pane-paginas input')) renderPaginas(); }
function logChange(kind, it, from, to) {
  const now = new Date().toISOString();
  const pend = S.log.filter(l => !l.done && l.code === it.code), rm = l => S.log.splice(S.log.indexOf(l), 1);
  const nov = pend.find(l => l.kind === 'novo');
  if (kind === 'preco' || kind === 'nome') {
    if (nov) return;
    const ex = pend.find(l => l.kind === kind);
    if (ex) { ex.to = to; ex.at = now; if (ex.to === ex.from) rm(ex); return; }
  }
  if (kind === 'oculto') { const ex = pend.find(l => l.kind === 'reativado'); if (ex) { rm(ex); return; } }
  if (kind === 'reativado') { const ex = pend.find(l => l.kind === 'oculto'); if (ex) { rm(ex); return; } }
  if (kind === 'removido') { if (nov) { pend.forEach(rm); return; } pend.forEach(rm); }
  S.log.push({ id: uid(), at: now, code: it.code, kind, name: it.name.pt, from: from ?? null, to: to ?? null, done: false });
}

// ====================== eventos da lista ======================
function itemBy(code) { return S.items.find(i => i.code === +code); }
function secBy(id) { return S.sections.find(s => s.id === id); }
function setPath(obj, path, v) { const [a, b] = path.split('.'); if (b) obj[a][b] = v; else obj[a] = v; }
function getPath(obj, path) { const [a, b] = path.split('.'); return b ? obj[a][b] : obj[a]; }

document.addEventListener('focusin', e => {
  const t = e.target;
  if (t.matches('[data-f],[data-lab]')) { preEdit = { snap: snapshot(), val: t.value }; }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { query = t.value.trim(); renderList(); return; }
  if (t.matches('[data-lab]')) {
    const k = t.dataset.lab; if (k === 'insta') S.settings.instagram = t.value; else setPath(S.labels, k, t.value);
    afterChange(false); return;
  }
  if (!t.matches('[data-f]') || t.tagName === 'SELECT') return;
  const f = t.dataset.f;
  if (t.dataset.code) {
    const it = itemBy(t.dataset.code); if (!it) return;
    if (f === 'price') {
      const p = parsePrice(t.value); t.classList.toggle('bad', !p.ok); if (!p.ok) return;
      it.price = p.v;
    } else {
      setPath(it, f, t.value);
      if (/\.(en|es)$/.test(f)) it.tr[f.slice(-2)] = snapItem(it);
    }
  } else if (t.dataset.sec) {
    const s = secBy(t.dataset.sec); if (!s) return;
    setPath(s, f, t.value);
    if (/\.(en|es)$/.test(f)) s.tr[f.slice(-2)] = snapSec(s);
    if (f === 'title.pt') { const w = t.closest('.sec'); if (w) { const a = w.querySelector('.add'); if (a) a.textContent = '+ Adicionar item em ' + up(t.value); } }
  }
  afterChange(false);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.matches('[data-lab]')) { if (preEdit && preEdit.val !== t.value) pushHist(preEdit.snap); preEdit = null; return; }
  if (!t.matches('[data-f]')) return;
  const f = t.dataset.f;
  if (t.tagName === 'SELECT') {
    const prev = snapshot();
    if (t.dataset.code) {
      const it = itemBy(t.dataset.code);
      if (f === 'sec') { moveItemToSec(it, t.value); }
    } else if (t.dataset.sec) {
      const s = secBy(t.dataset.sec);
      if (f === 'frame') { s.frame = t.value; const pi = pageOfFrame(t.value); if (pi >= 0) curPage = pi; }
      if (f === 'style') s.style = t.value;
    }
    pushHist(prev); afterChange(true); return;
  }
  if (!preEdit || preEdit.val === t.value) { if (f === 'price') formatPriceField(t); return; }
  const before = JSON.parse(preEdit.snap);
  pushHist(preEdit.snap); preEdit = { snap: snapshot(), val: t.value };
  if (t.dataset.code) {
    const it = itemBy(t.dataset.code), old = before.items.find(i => i.code === it.code);
    if (f === 'price') { formatPriceField(t); const a = priceText(old, 'pt'), b = priceText(it, 'pt'); if (a !== b) logChange('preco', it, a, b); }
    if (f === 'name.pt' && old && old.name.pt !== it.name.pt) logChange('nome', it, up(old.name.pt), up(it.name.pt));
    if (f === 'name.pt' || f === 'desc.pt') { renderTrNotice(); }
  }
  afterChange(false);
  if (tab === 'sistema') renderSistema();
});
function formatPriceField(t) { const it = itemBy(t.dataset.code); if (it && parsePrice(t.value).ok) { t.value = priceInput(it); t.classList.remove('bad'); } }
function moveItemToSec(it, secId) {
  S.items.splice(S.items.indexOf(it), 1);
  let at = -1; S.items.forEach((x, i) => { if (x.sec === secId) at = i; });
  it.sec = secId; S.items.splice(at + 1, 0, it);
  const s = secBy(secId); if (s && s.style === 'combos' && !it.group) { const g = S.items.filter(x => x.sec === secId && x.group); if (g.length) it.group = g[g.length - 1].group; }
}
function swapIn(arr, a, b) { const i = arr.indexOf(a), j = arr.indexOf(b); arr[i] = b; arr[j] = a; }

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act, code = b.dataset.code != null ? +b.dataset.code : null, sid = b.dataset.sec;
  const it = code != null ? itemBy(code) : null, sec = sid ? secBy(sid) : null;
  switch (act) {
    case 'it-more': openItems.has(code) ? openItems.delete(code) : openItems.add(code); confirmDel.code = null; renderList(); break;
    case 'sec-more': openSecs.has(sid) ? openSecs.delete(sid) : openSecs.add(sid); confirmDel.sec = null; renderList(); break;
    case 'add-item': addItem(sid); break;
    case 'it-up': case 'it-down': {
      const its = S.items.filter(i => i.sec === it.sec), i = its.indexOf(it), j = act === 'it-up' ? i - 1 : i + 1;
      if (j < 0 || j >= its.length) break; pushHist(); swapIn(S.items, it, its[j]); afterChange(true); break;
    }
    case 'it-hide': pushHist(); it.hidden = !it.hidden; logChange(it.hidden ? 'oculto' : 'reativado', it); afterChange(true); toast(it.hidden ? `Item ${it.code} saiu do cardápio impresso (continua na lista).` : `Item ${it.code} voltou ao cardápio.`); break;
    case 'it-del': confirmDel.code = code; renderList(); break;
    case 'it-del-ok': {
      pushHist(); logChange('removido', it, priceText(it, 'pt'), null);
      S.retired.push({ code: it.code, name: it.name.pt, at: new Date().toISOString() });
      S.items.splice(S.items.indexOf(it), 1); openItems.delete(code); confirmDel.code = null; if (selCode === code) selCode = null;
      afterChange(true); toast(`Item ${code} excluído. O código ${code} não será reaproveitado.`); break;
    }
    case 'cancel-del': confirmDel.code = null; confirmDel.sec = null; renderList(); break;
    case 'sec-up': case 'sec-down': {
      const inF = S.sections.filter(s => s.frame === sec.frame), i = inF.indexOf(sec), j = act === 'sec-up' ? i - 1 : i + 1;
      if (j < 0 || j >= inF.length) break; pushHist(); swapIn(S.sections, sec, inF[j]); afterChange(true); break;
    }
    case 'sec-del': confirmDel.sec = sid; renderList(); break;
    case 'sec-del-ok': pushHist(); S.sections.splice(S.sections.indexOf(sec), 1); confirmDel.sec = null; afterChange(true); break;
    case 'add-sec': addSection(); break;
    case 'tr-item': translate([it], [], b); break;
    case 'tr-sec': translate([], [sec], b); break;
    case 'tr-all': translate(S.items.filter(staleItem), S.sections.filter(staleSec), b); break;
    case 'log-toggle': { const l = S.log.find(x => x.id === b.dataset.id); if (l) { pushHist(); l.done = b.checked; afterChange(false); renderSistema(); } break; }
    case 'log-all': pushHist(); S.log.forEach(l => l.done = true); afterChange(false); renderSistema(); toast('Tudo marcado como lançado no sistema.'); break;
    case 'log-copy': copyPending(); break;
    case 'backup': saveFile(`cardapio-gunga-backup-${today()}.json`, new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); break;
    case 'restore': $('#restoreFile').click(); break;
    case 'page-add': addPage(); break;
    case 'page-del': { const pi = +b.dataset.page; pushHist(); S.pages.splice(pi, 1); if (curPage >= S.pages.length) curPage = S.pages.length - 1; afterChange(true); renderPaginas(); break; }
  }
});
function addItem(sid) {
  pushHist();
  const code = S.nextCode++;
  const sec = secBy(sid);
  const it = { code, sec: sid, name: { pt: 'NOVO ITEM', en: '', es: '' }, desc: { pt: '', en: '', es: '' }, price: null, group: '', hidden: false, tr: { en: '', es: '' } };
  if (sec.style === 'combos') { const g = S.items.filter(x => x.sec === sid && x.group); if (g.length) it.group = g[g.length - 1].group; }
  let at = -1; S.items.forEach((x, i) => { if (x.sec === sid) at = i; });
  S.items.splice(at + 1, 0, it);
  logChange('novo', it);
  openItems.add(code); selCode = code; query = ''; $('#q').value = '';
  curPage = Math.max(0, pageOfFrame(sec.frame));
  afterChange(true);
  const inp = document.querySelector(`.nm[data-code="${code}"]`);
  if (inp) { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus(); inp.select(); }
  toast(`Código ${code} criado. Ele já aparece na aba Sistema para cadastrar no sistema de gestão.`, 'Copiar código', () => copyText(String(code)));
}
function addSection() {
  pushHist();
  // coloca na coluna com mais espaço livre
  let best = null;
  lastLayout.forEach((inf, pi) => inf.forEach(f => { if (!best || f.free > best.free) best = { ...f, pi }; }));
  const id = 's' + uid();
  const frame = best ? best.fr.id : S.pages[0].frames[0].id;
  S.sections.push({ id, frame, style: 'list', title: { pt: 'SOBREMESAS', en: 'DESSERTS', es: 'POSTRES' }, sub: { pt: '', en: '', es: '' }, tr: { en: 'SOBREMESAS|', es: 'SOBREMESAS|' } });
  openSecs.add(id); curPage = Math.max(0, pageOfFrame(frame));
  afterChange(true);
  const inp = document.querySelector(`.sec-title[data-sec="${id}"]`);
  if (inp) { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus(); inp.select(); }
  toast('Seção criada na coluna com mais espaço. Troque o nome e escolha onde ela aparece nas opções (⋯).');
}
function addPage() {
  pushHist();
  const n = S.pages.length + 1, id = 'p' + uid();
  S.pages.push({ id, bg: 'blank', decor: [], frames: [
    { id: id + 'a', name: 'Coluna esquerda', x: 45, y: 40, w: 345, h: 763 },
    { id: id + 'b', name: 'Coluna central', x: 422, y: 40, w: 345, h: 763 },
    { id: id + 'c', name: 'Coluna direita', x: 800, y: 40, w: 345, h: 763 }] });
  curPage = S.pages.length - 1; afterChange(true); renderPaginas();
  toast(`Página ${n} criada. Para usar, escolha “Página ${n}” em Onde aparece, nas opções de uma seção.`);
}
$('#restoreFile').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (!d.items || !d.sections || !d.pages) throw 0; pushHist(); S = d; afterChange(true); toast('Cardápio restaurado do arquivo. Clique em Salvar para manter.'); }
  catch { toast('Esse arquivo não parece ser uma cópia do cardápio.'); }
  e.target.value = '';
});
function copyPending() {
  const lines = S.log.filter(l => !l.done).map(l => { const { name, det } = logLine(l); return `${l.code} - ${name} - ${KIND[l.kind]}${det ? ' - ' + det : ''}`; });
  copyText('Alterações do cardápio para lançar no sistema:\n' + lines.join('\n'));
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Copiado.'); } catch { toast('Não consegui copiar automaticamente. Selecione o texto e copie.'); }
}

// ====================== prévia: cliques ======================
$('#sheet').addEventListener('click', e => {
  const h = e.target.closest('.hit'); if (!h) return;
  if (h.dataset.code) {
    const code = +h.dataset.code; selCode = code; openItems.add(code); query = ''; $('#q').value = '';
    setTab('itens'); renderList(); scheduleRender(); setView('editar');
    const inp = document.querySelector(`.nm[data-code="${code}"]`);
    if (inp) { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus({ preventScroll: true }); }
  } else if (h.dataset.sec) {
    openSecs.add(h.dataset.sec); setTab('itens'); renderList(); setView('editar');
    const inp = document.querySelector(`.sec-title[data-sec="${h.dataset.sec}"]`);
    if (inp) { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus({ preventScroll: true }); }
  }
});
$('#pageTabs').addEventListener('click', e => { const b = e.target.closest('[data-page]'); if (b) { curPage = +b.dataset.page; renderPreview(); } });
$('#showFrames').addEventListener('change', renderPreview);
$('#langSeg').addEventListener('click', e => { const b = e.target.closest('[data-lang]'); if (!b) return; lang = b.dataset.lang; document.querySelectorAll('#langSeg button').forEach(x => x.setAttribute('aria-pressed', x === b)); renderPreview(); });
document.querySelectorAll('.tabs [data-tab]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
function setTab(t) {
  tab = t;
  document.querySelectorAll('.tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  for (const p of ['itens', 'sistema', 'paginas']) $('#pane-' + p).hidden = p !== t;
  if (t === 'sistema') renderSistema(); if (t === 'paginas') renderPaginas();
}
document.querySelectorAll('.mtoggle [data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
function setView(v) { document.body.dataset.view = v; document.querySelectorAll('.mtoggle [data-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === v)); if (v === 'ver') scheduleRender(); }
$('#undoBtn').addEventListener('click', undo);
$('#redoBtn').addEventListener('click', redoFn);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeModal(); }
  const inField = e.target.matches('input,textarea,select');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !inField) { e.preventDefault(); e.shiftKey ? redoFn() : undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
});

// ====================== toast ======================
let toastT = 0;
function toast(msg, btnLabel, fn) {
  $('#toastMsg').textContent = msg; const b = $('#toastBtn');
  if (btnLabel) { b.hidden = false; b.textContent = btnLabel; b.onclick = fn; } else b.hidden = true;
  $('#toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('on'), btnLabel ? 7000 : 4200);
}

// ====================== tradução (Claude) ======================
async function translate(items, secs, btn) {
  if (!cap.sample) return;
  const entries = [...items.map(i => ({ id: 'i' + i.code, name: i.name.pt, desc: i.desc.pt })), ...secs.map(s => ({ id: 's' + s.id, name: s.title.pt, desc: s.sub.pt }))];
  if (!entries.length) { toast('As traduções já estão em dia.'); return; }
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Traduzindo…';
  const prompt = `You translate the menu of a Brazilian beach restaurant (Gunga, Alagoas) for foreign tourists.
Translate each entry from Brazilian Portuguese into English and into neutral Latin-American Spanish.
Rules: "name" is a dish/section name: write it in UPPERCASE. Keep brand names and proper names. Keep typical Brazilian food words that tourists will see on the plate (pirão, farofa, sururu, caipirinha, cachaça, tropeiro, coalho, requeijão) — in descriptions you may add a very short gloss in parentheses. Keep quantities, units and prices exactly. Descriptions: sentence case, concise, natural. An empty string stays empty.
Reply with only a JSON array, one object per entry, same order: [{"id":"…","en":{"name":"…","desc":"…"},"es":{"name":"…","desc":"…"}}]
Entries:
${JSON.stringify(entries)}`;
  try {
    const out = await cap.sample.json(prompt, { modelTier: 'quick' });
    if (!Array.isArray(out)) throw { code: 'invalid_json' };
    pushHist(); let n = 0;
    for (const o of out) {
      if (!o || typeof o.id !== 'string') continue;
      if (o.id[0] === 'i') {
        const it = itemBy(o.id.slice(1)); if (!it) continue;
        for (const L of ['en', 'es']) { if (o[L]) { it.name[L] = String(o[L].name || it.name[L] || ''); it.desc[L] = it.desc.pt ? String(o[L].desc || '') : ''; it.tr[L] = snapItem(it); } }
        n++;
      } else {
        const s = secBy(o.id.slice(1)); if (!s) continue;
        for (const L of ['en', 'es']) { if (o[L]) { s.title[L] = String(o[L].name || ''); s.sub[L] = s.sub.pt ? String(o[L].desc || '') : ''; s.tr[L] = snapSec(s); } }
        n++;
      }
    }
    afterChange(true); toast(`${n} ${n === 1 ? 'texto traduzido' : 'textos traduzidos'}. Confira na prévia (EN / ES).`);
  } catch (err) {
    const c = err && err.code;
    if (c === 'not_granted' || c === 'sampling_disabled' || c === 'capability_disabled' || c === 'not_declared') { cap.sample = null; renderList(); toast('Tradução automática indisponível aqui. Dá para preencher as traduções à mão.'); }
    else if (c === 'rate_limited') toast('Muitos pedidos seguidos. Tente de novo em alguns minutos.');
    else if (c !== 'cancelled') toast('A tradução falhou desta vez. Tente de novo.');
  } finally { btn.disabled = false; btn.textContent = label; }
}

// ====================== salvar ======================
function cleanJSON(o) { const c = { ...o }; delete c.savedAt; return JSON.stringify(c); }
function isDirty() { return S && cleanJSON(S) !== savedJSON; }
function updateStatus() {
  const p = $('#pill'), sb = $('#saveBtn');
  if (!S) return;
  const dirty = isDirty();
  if (cap.readOnly) { p.className = 'pill ro'; p.textContent = 'Somente leitura'; sb.hidden = true; return; }
  sb.hidden = false; sb.disabled = !dirty;
  if (dirty) { p.className = 'pill dirty'; p.textContent = 'Alterações não salvas'; }
  else { p.className = 'pill'; p.textContent = cap.artifact ? 'Tudo salvo' : 'Salvo neste aparelho'; }
}
function saveDraft() {
  try { if (isDirty()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ base: savedAt, at: new Date().toISOString(), state: S })); else localStorage.removeItem(DRAFT_KEY); } catch { }
}
let saving = false;
async function save() {
  if (!S || saving || cap.readOnly || !isDirty()) return;
  saving = true; const p = $('#pill'); p.className = 'pill'; p.textContent = 'Salvando…'; $('#saveBtn').disabled = true;
  S.savedAt = new Date().toISOString();
  const json = JSON.stringify(S);
  try {
    if (cap.artifact) {
      try { await cap.artifact.publish({ 'menu.json': { content: json, contentType: 'application/json' } }); }
      catch (err) {
        if (['capability_disabled', 'capability_removed', 'invalid_content', 'transform_error'].includes(err && err.code)) await publishHtmlFallback(json);
        else throw err;
      }
    } else {
      localStorage.setItem('cardapio-gunga-dados', json);
    }
    savedJSON = cleanJSON(S); savedAt = S.savedAt;
    try { localStorage.removeItem(DRAFT_KEY); } catch { }
    toast(cap.artifact ? 'Cardápio salvo. Quem abrir este link verá a versão nova.' : 'Salvo neste aparelho.');
  } catch (err) {
    const c = err && err.code;
    if (c === 'not_writer' || c === 'not_granted' || c === 'consent_required') { cap.readOnly = true; toast('Você pode editar e baixar, mas não tem permissão para salvar este cardápio. Peça para o dono salvar.'); }
    else if (c === 'conflict') { saveDraft(); toast('Outra pessoa salvou uma versão mais nova. A página vai recarregar; suas alterações ficam guardadas para recuperar.'); }
    else if (c === 'rate_limited') toast('Muitas gravações seguidas. Espere um pouco e salve de novo.');
    else if (c === 'too_large') toast('O cardápio ficou grande demais para salvar.');
    else toast('Não consegui salvar agora. Suas alterações continuam aqui; tente de novo.');
  } finally { saving = false; updateStatus(); }
}
async function publishHtmlFallback(json) {
  const r = await fetch('index.html', { cache: 'no-store' }); if (!r.ok) throw { code: 'upstream_error' };
  let html = await r.text();
  const tag = `<script type="application/json" id="menu-data">${json.replace(/</g, '\\u003c')}<` + `/script>`;
  if (html.includes('id="menu-data"')) html = html.replace(/<script type="application\/json" id="menu-data">[\s\S]*?<\/script>/, () => tag);
  else html = html.replace('</head>', tag + '\n</head>');
  await cap.artifact.publish(html);
}
$('#saveBtn').addEventListener('click', save);
window.addEventListener('beforeunload', e => { if (isDirty()) { saveDraft(); e.preventDefault(); e.returnValue = ''; } });

// ====================== downloads ======================
const FORMATS = [
  { id: 'pdf', t: 'PDF', d: 'O mais pedido pelas gráficas. A3, textos em curvas.', col: '#C62828', lang: 1, pages: 1 },
  { id: 'png', t: 'Imagem PNG', d: 'Alta resolução, sem perda de qualidade.', col: '#2E7D32', lang: 1, pages: 1 },
  { id: 'jpg', t: 'Imagem JPG', d: 'Arquivo menor, bom para WhatsApp e redes.', col: '#6D4C41', lang: 1, pages: 1 },
  { id: 'svg', t: 'CorelDRAW', d: 'Vetorial (SVG). Abre no CorelDRAW e Illustrator.', col: '#1B8F3A', lang: 1, pages: 1 },
  { id: 'pptx', t: 'PowerPoint', d: 'Mesmo layout, com textos editáveis.', col: '#D24726', lang: 1, pages: 1 },
  { id: 'xlsx', t: 'Excel', d: 'Lista com códigos, itens, preços e pendências.', col: '#1D6F42', lang: 0, pages: 0 },
];
const NOTES = {
  pdf: 'Tamanho A3 paisagem (42 × 29,7 cm). Os textos vão convertidos em curvas: a gráfica não precisa ter as fontes. As fotos seguem a resolução da arte original.',
  png: 'Uma imagem por página, em cerca de 300 dpi. Com várias páginas ou idiomas, vem tudo num .zip.',
  jpg: 'Uma imagem por página, em cerca de 300 dpi, mais leve que o PNG.',
  svg: 'Arquivo vetorial que o CorelDRAW abre direto (Arquivo › Abrir ou Importar). Um arquivo .cdr nativo só o próprio CorelDRAW consegue gravar: a gráfica abre este e salva como .cdr se precisar. Com várias páginas, vem um .svg por página num .zip.',
  pptx: 'Slides em tamanho A3 com a arte de fundo e os textos editáveis (fontes Arial e Arial Narrow).',
  xlsx: 'Planilha com todos os itens nos três idiomas, códigos e preços, mais uma aba com as pendências para lançar no sistema.'
};
function openDl() {
  $('#fmts').innerHTML = FORMATS.map((f, i) => `<label class="fmt"><input type="radio" name="fmt" value="${f.id}"${i === 0 ? ' checked' : ''}><span class="ic" style="background:${f.col}">${f.id.toUpperCase()}</span><b>${f.t}</b><span>${f.d}</span></label>`).join('');
  $('#dlPages').innerHTML = `<option value="all">Todas (${S.pages.length})</option>` + S.pages.map((p, i) => `<option value="${i}">Página ${i + 1}</option>`).join('');
  $('#dlLang').value = lang;
  $('#dlStatus').textContent = ''; $('#dlStatus').className = 'status';
  syncDl(); $('#dlModal').classList.add('on'); $('#dlGo').focus();
}
function syncDl() {
  const f = document.querySelector('input[name=fmt]:checked').value, F = FORMATS.find(x => x.id === f);
  $('#dlOpts').hidden = !F.lang; $('#svgTextOpt').hidden = f !== 'svg';
  $('#dlNote').textContent = NOTES[f];
}
function closeModal() { $('#dlModal').classList.remove('on'); }
$('#dlBtn').addEventListener('click', () => { if (S && G) openDl(); });
$('#fmts').addEventListener('change', syncDl);
$('#dlModal').addEventListener('click', e => { if (e.target.id === 'dlModal' || e.target.closest('[data-close]')) closeModal(); });
$('#dlGo').addEventListener('click', async () => {
  const f = document.querySelector('input[name=fmt]:checked').value, st = $('#dlStatus'), go = $('#dlGo');
  const L = $('#dlLang').value, pv = $('#dlPages').value;
  const langs = f === 'xlsx' ? ['pt'] : L === 'all' ? LANGS : [L];
  const pages = pv === 'all' ? S.pages.map((_, i) => i) : [+pv];
  go.disabled = true; st.className = 'status'; st.textContent = 'Gerando arquivo…';
  try {
    await ensureImages();
    const files = [];
    for (const l of langs) {
      const sfx = langs.length > 1 || l !== 'pt' ? '-' + l : '';
      if (f === 'pdf') files.push({ name: `cardapio-gunga${sfx}.pdf`, data: await makePdf(pages, l) });
      else if (f === 'pptx') files.push({ name: `cardapio-gunga${sfx}.pptx`, data: await makePptx(pages, l) });
      else if (f === 'xlsx') files.push({ name: `cardapio-gunga-itens-${today()}.xlsx`, data: await makeXlsx() });
      else for (const pi of pages) {
        st.textContent = `Gerando página ${pi + 1}${langs.length > 1 ? ' (' + LANG_NAME[l] + ')' : ''}…`;
        const pg = pages.length > 1 || S.pages.length > 1 ? `-pagina-${pi + 1}` : '';
        if (f === 'svg') files.push({ name: `cardapio-gunga${sfx}${pg}.svg`, data: new Blob([makeSvg(pi, l, $('#svgEditable').checked)], { type: 'image/svg+xml' }) });
        else files.push({ name: `cardapio-gunga${sfx}${pg}.${f}`, data: await makeImage(pi, l, f) });
      }
    }
    let out = files[0];
    if (files.length > 1) {
      st.textContent = 'Juntando os arquivos num .zip…';
      await loadLib();
      const z = new window.JSZip(); for (const x of files) z.file(x.name, x.data);
      out = { name: `cardapio-gunga-${f}-${today()}.zip`, data: await z.generateAsync({ type: 'blob', compression: 'STORE' }) };
    }
    st.textContent = 'Pronto. Confirme o download.';
    const ok = await saveFile(out.name, out.data);
    st.textContent = ok ? `Baixado: ${out.name}` : 'Download cancelado.';
  } catch (err) {
    console.error(err);
    st.className = 'status bad'; st.textContent = 'Não consegui gerar este arquivo. ' + (err && err.message ? err.message : '');
  } finally { go.disabled = false; }
});
function today() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
async function saveFile(name, data) {
  if (cap.downloads) {
    try { await cap.downloads.save({ filename: name, data }); return true; }
    catch (err) {
      const c = err && err.code;
      if (c === 'declined') return false;
      if (c === 'host_unavailable') { toast('Este aplicativo não consegue salvar arquivos. Abra o cardápio no navegador ou no computador.'); return false; }
      if (c === 'rate_limited') { toast('Já tem um download esperando confirmação.'); return false; }
      if (!['unavailable', 'not_granted', 'capability_disabled', 'capability_removed'].includes(c)) throw new Error('O download foi recusado (' + c + ').');
    }
  }
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
let libP = null;
function loadLib() {
  if (window.PptxGenJS && window.JSZip) return Promise.resolve();
  return libP || (libP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'pptxgen.bundle.js'; s.onload = res; s.onerror = () => { libP = null; rej(new Error('Falha ao carregar o gerador de arquivos.')); }; document.head.appendChild(s); }));
}
async function ensureImages() {
  for (const p of S.pages) await loadImage(p.bg);
}
async function loadImage(name) {
  if (imgs[name] && imgs[name].img) return imgs[name];
  const a = ASSETS[name];
  const r = await fetch(a.f); if (!r.ok) throw new Error('Imagem de fundo não carregou.');
  const bytes = new Uint8Array(await r.arrayBuffer());
  const url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
  const img = new Image(); img.src = url; await img.decode().catch(() => new Promise(res => { img.onload = res; }));
  return (imgs[name] = { bytes, url, img, w: a.w, h: a.h });
}
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }

// ---------- SVG (CorelDRAW) ----------
function makeSvg(pi, L, editable) {
  const { ops } = layoutPage(pi, L);
  const sv = svgFor(ops, { preview: false, editable, imgHref: n => 'data:image/jpeg;base64,' + b64(imgs[n].bytes) });
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="419.81mm" height="297.39mm" viewBox="0 0 ${PW} ${PH}">
<title>Cardápio Gunga &amp; Empório - página ${pi + 1} (${L.toUpperCase()})</title>
<defs>${sv.defs}</defs>
${sv.body}
</svg>`;
}

// ---------- imagem PNG/JPG ----------
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
async function makeImage(pi, L, type) {
  const { ops } = layoutPage(pi, L);
  let dpi = Math.min(300, Math.floor(Math.sqrt(16.5e6 / (PW * PH)) * 72));
  let k = dpi / 72, cv = document.createElement('canvas');
  cv.width = Math.round(PW * k); cv.height = Math.round(PH * k);
  let ctx = cv.getContext('2d');
  if (!ctx) { dpi = 200; k = dpi / 72; cv.width = Math.round(PW * k); cv.height = Math.round(PH * k); ctx = cv.getContext('2d'); }
  ctx.scale(k, k);
  for (const op of ops) {
    if (op.k === 'img') ctx.drawImage(imgs[op.name].img, op.x, op.y, op.w, op.h);
    else if (op.k === 'path') {
      const p = new Path2D(cmdsPath(op.cmds, svgPen()).d());
      if (op.fill) { ctx.fillStyle = op.fill; ctx.fill(p); } else { ctx.strokeStyle = op.stroke; ctx.lineWidth = op.sw; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke(p); }
    } else if (op.k === 'text') {
      if (op.style === 'title') {
        ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = C.shadow; ctx.fill(new Path2D(textPath(op, svgPen(), op.size * 0.035, op.size * 0.045).d())); ctx.restore();
        const p = new Path2D(textPath(op, svgPen()).d()), g = ctx.createLinearGradient(0, op.y - op.size * 0.74, 0, op.y);
        g.addColorStop(0, C.tTop); g.addColorStop(1, C.tBot); ctx.fillStyle = g; ctx.fill(p);
        ctx.strokeStyle = C.tLine; ctx.lineWidth = op.size * 0.012; ctx.lineJoin = 'round'; ctx.stroke(p);
      } else { ctx.fillStyle = op.color; ctx.fill(new Path2D(textPath(op, svgPen()).d())); }
    }
  }
  const blob = await new Promise(res => cv.toBlob(res, type === 'png' ? 'image/png' : 'image/jpeg', 0.93));
  if (!blob) throw new Error('A imagem ficou grande demais para este aparelho.');
  let b = new Uint8Array(await blob.arrayBuffer());
  try { b = type === 'png' ? pngDpi(b, dpi) : jpgDpi(b, dpi); } catch { }
  cv.width = cv.height = 1;
  return new Blob([b], { type: type === 'png' ? 'image/png' : 'image/jpeg' });
}
function pngDpi(b, dpi) {
  const ppm = Math.round(dpi / 0.0254), chunk = new Uint8Array(21), dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(b.length + 21); out.set(b.subarray(0, 33)); out.set(chunk, 33); out.set(b.subarray(33), 54); return out;
}
function jpgDpi(b, dpi) {
  if (b[2] === 0xFF && b[3] === 0xE0 && b[6] === 0x4A && b[7] === 0x46) { b[13] = 1; b[14] = dpi >> 8; b[15] = dpi & 255; b[16] = dpi >> 8; b[17] = dpi & 255; }
  return b;
}

// ---------- PDF ----------
async function deflate(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try { const s = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); } catch { return null; }
}
const rgbStr = h => hexRgb(h).map(v => (v / 255).toFixed(3)).join(' ');
async function makePdf(pages, L) {
  const enc = new TextEncoder(), parts = [], offs = []; let pos = 0, n = 2;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.length; };
  const obj = (id, dict, stream) => { offs[id] = pos; put(`${id} 0 obj\n`); if (stream) { put(dict.replace(/>>\s*$/, '') + ` /Length ${stream.length} >>\nstream\n`); put(stream); put('\nendstream\nendobj\n'); } else put(dict + '\nendobj\n'); };
  put(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
  const gsId = ++n; obj(gsId, '<< /Type /ExtGState /ca 0.5 /CA 0.5 >>');
  const imgIds = {};
  for (const pi of pages) { const nm = S.pages[pi].bg; if (!imgIds[nm]) { const im = imgs[nm]; imgIds[nm] = ++n; obj(imgIds[nm], `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>`, im.bytes); } }
  const pageIds = [];
  for (const pi of pages) {
    const { ops } = layoutPage(pi, L), cs = [], shades = [], usedImgs = new Set();
    for (const op of ops) {
      if (op.k === 'img') { usedImgs.add(op.name); cs.push(`q ${PW} 0 0 ${PH} 0 0 cm /Im${imgIds[op.name]} Do Q`); }
      else if (op.k === 'path') {
        const d = cmdsPath(op.cmds, pdfPen()).d();
        cs.push(op.fill ? `${rgbStr(op.fill)} rg\n${d}\nf` : `${rgbStr(op.stroke)} RG ${r2(op.sw)} w 1 J 1 j\n${d}\nS`);
      } else if (op.k === 'text') {
        if (op.style === 'title') {
          cs.push(`q /GS1 gs ${rgbStr(C.shadow)} rg\n${textPath(op, pdfPen(), op.size * 0.035, op.size * 0.045).d()}\nf Q`);
          const d = textPath(op, pdfPen()).d(), sid = ++n;
          shades.push(sid);
          obj(sid, `<< /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 ${r2(PH - (op.y - op.size * 0.74))} 0 ${r2(PH - op.y)}] /Function << /FunctionType 2 /Domain [0 1] /C0 [${rgbStr(C.tTop)}] /C1 [${rgbStr(C.tBot)}] /N 1 >> /Extend [true true] >>`);
          cs.push(`q\n${d}\nW n /Sh${sid} sh Q`);
          cs.push(`${rgbStr(C.tLine)} RG ${r2(op.size * 0.012)} w 1 j\n${d}\nS`);
        } else cs.push(`${rgbStr(op.color)} rg\n${textPath(op, pdfPen()).d()}\nf`);
      }
    }
    const raw = enc.encode(cs.join('\n')), z = await deflate(raw), cid = ++n;
    obj(cid, z ? '<< /Filter /FlateDecode >>' : '<< >>', z || raw);
    const pid = ++n; pageIds.push(pid);
    const xo = [...usedImgs].map(nm => `/Im${imgIds[nm]} ${imgIds[nm]} 0 R`).join(' ');
    const sh = shades.map(s => `/Sh${s} ${s} 0 R`).join(' ');
    obj(pid, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /TrimBox [0 0 ${PW} ${PH}] /Resources << /XObject << ${xo} >> /ExtGState << /GS1 ${gsId} 0 R >> /Shading << ${sh} >> >> /Contents ${cid} 0 R >>`);
  }
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pageIds.map(i => i + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`);
  const info = ++n; obj(info, `<< /Title (Cardapio Gunga e Emporio - ${L.toUpperCase()}) /Producer (Editor do cardapio) /CreationDate (D:${today().replace(/-/g, '')}) >>`);
  const xref = pos; let x = `xref\n0 ${n + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= n; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + `trailer\n<< /Size ${n + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

// ---------- PowerPoint ----------
async function makePptx(pages, L) {
  await loadLib();
  const pptx = new window.PptxGenJS(); const IN = v => v / 72;
  pptx.defineLayout({ name: 'A3P', width: IN(PW), height: IN(PH) }); pptx.layout = 'A3P';
  pptx.title = 'Cardápio Gunga e Empório'; pptx.company = 'Restaurante Gunga e Empório';
  for (const pi of pages) {
    const { ops } = layoutPage(pi, L), slide = pptx.addSlide();
    for (const op of ops) {
      if (op.k === 'img') slide.background = { data: 'image/jpeg;base64,' + b64(imgs[op.name].bytes) };
      else if (op.k === 'path') {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const c of op.cmds) for (let i = 1; i < c.length; i += 2) { x0 = Math.min(x0, c[i]); x1 = Math.max(x1, c[i]); y0 = Math.min(y0, c[i + 1]); y1 = Math.max(y1, c[i + 1]); }
        const w = Math.max(x1 - x0, 0.5), h = Math.max(y1 - y0, 0.5), pts = [];
        for (const c of op.cmds) {
          if (c[0] === 'M' || c[0] === 'L') pts.push({ x: IN(c[1] - x0), y: IN(c[2] - y0), ...(c[0] === 'M' ? { moveTo: true } : {}) });
          else if (c[0] === 'C') pts.push({ x: IN(c[5] - x0), y: IN(c[6] - y0), curve: { type: 'cubic', x1: IN(c[1] - x0), y1: IN(c[2] - y0), x2: IN(c[3] - x0), y2: IN(c[4] - y0) } });
          else pts.push({ close: true });
        }
        slide.addShape(pptx.ShapeType.custGeom, { x: IN(x0), y: IN(y0), w: IN(w), h: IN(h), points: pts,
          line: op.fill ? { type: 'none' } : { color: op.stroke.slice(1), width: op.sw, cap: 'round' }, fill: op.fill ? { color: op.fill.slice(1) } : { type: 'none' } });
      } else if (op.k === 'text') {
        const [face, bold] = FONT_FACE[op.font], ls = op.lines.map((t, i) => ({ t, w: measure(op.font, op.size, t) }));
        const lh = op.lh || op.size * 1.15, wMax = Math.max(...ls.map(l => l.w)) + op.size * 0.6;
        let x = op.x; if (op.align === 'r') x -= wMax; else if (op.align === 'c') x -= wMax / 2;
        const top = op.y - lh * 0.8, hgt = lh * ls.length + op.size * 0.1;
        const title = op.style === 'title';
        slide.addText(ls.map((l, i) => ({ text: l.t, options: { breakLine: i < ls.length - 1 } })), {
          x: IN(x), y: IN(top), w: IN(wMax), h: IN(hgt), margin: 0, fontFace: face, fontSize: r2(op.size), bold,
          color: title ? 'EE7A1C' : op.color.slice(1), align: op.align === 'r' ? 'right' : op.align === 'c' ? 'center' : 'left',
          valign: 'top', lineSpacing: r2(lh), fit: 'none', wrap: false,
          ...(title ? { outline: { size: 0.5, color: 'B9480C' }, shadow: { type: 'outer', color: '7A7A7A', opacity: 0.5, blur: 0, offset: 1.4, angle: 50 } } : {})
        });
      }
    }
  }
  return await pptx.write({ outputType: 'blob' });
}

// ---------- Excel ----------
const xe = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
function colL(i) { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function sheetXml(rows, widths, styles) {
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const body = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = colL(ci) + (ri + 1), s = ri === 0 ? 1 : (styles[ci] || 0);
    if (typeof v === 'number') return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    if (v === '' || v == null) return `<c r="${ref}" s="${s}"/>`;
    return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const last = colL(widths.length - 1) + Math.max(rows.length, 1);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${body}</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
}
async function makeXlsx() {
  await loadLib();
  const secName = id => { const s = secBy(id); return s ? up(s.title.pt) : ''; };
  const r1 = [['Código', 'Seção', 'Item (português)', 'Descrição (português)', 'Preço (R$)', 'Situação', 'Item (inglês)', 'Item (espanhol)', 'Descrição (inglês)', 'Descrição (espanhol)']];
  for (const sec of S.sections) for (const it of S.items.filter(i => i.sec === sec.id))
    r1.push([it.code, secName(it.sec), up(it.name.pt), it.desc.pt, typeof it.price === 'number' ? it.price : it.price === 'consultar' ? 'A consultar' : '', it.hidden ? 'Oculto' : 'No cardápio', up(it.name.en || ''), up(it.name.es || ''), it.desc.en, it.desc.es]);
  const r2r = [['Data', 'Código', 'Item', 'Alteração', 'Antes', 'Depois', 'Lançado no sistema']];
  for (const l of S.log) { const { name } = logLine(l); const it = S.items.find(i => i.code === l.code); r2r.push([new Date(l.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }), l.code, name, KIND[l.kind], l.kind === 'novo' ? '' : (l.from || ''), l.kind === 'novo' ? (it ? priceText(it, 'pt') : '') : (l.to || ''), l.done ? 'Sim' : 'Não']); }
  const r3 = [['Código', 'Item', 'Observação']];
  for (const r of S.retired) r3.push([r.code, up(r.name || ''), 'Código fora de uso, não reaproveitar']);
  const z = new window.JSZip();
  z.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`);
  z.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`);
  z.file('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Cardápio Gunga &amp; Empório</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`);
  z.file('docProps/app.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application></Properties>`);
  z.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="Cardápio" sheetId="1" r:id="rId1"/><sheet name="Pendências do sistema" sheetId="2" r:id="rId2"/><sheet name="Códigos fora de uso" sheetId="3" r:id="rId3"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Cardápio'!$A$1:$J$${r1.length}</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">'Pendências do sistema'!$A$1:$G$${r2r.length}</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="2" hidden="1">'Códigos fora de uso'!$A$1:$C$${r3.length}</definedName></definedNames></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  z.file('xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF00507C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  z.file('xl/worksheets/sheet1.xml', sheetXml(r1, [9, 22, 38, 60, 13, 13, 34, 34, 50, 50], [4, 0, 0, 3, 2, 0, 0, 0, 3, 3]));
  z.file('xl/worksheets/sheet2.xml', sheetXml(r2r, [17, 9, 38, 26, 16, 16, 18], [0, 4, 0, 0, 0, 0, 4]));
  z.file('xl/worksheets/sheet3.xml', sheetXml(r3, [9, 40, 40], [4, 0, 0]));
  return await z.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ====================== início ======================
function showBanner(html, btns) {
  const b = $('#banner'); b.innerHTML = `<span>${html}</span>` + (btns || []).map((x, i) => `<button data-bi="${i}">${esc(x[0])}</button>`).join('');
  b.classList.add('on');
  b.querySelectorAll('[data-bi]').forEach(el => el.addEventListener('click', () => { b.classList.remove('on'); btns[+el.dataset.bi][1](); }));
}
async function loadData() {
  let inline = null, file = null, local = null;
  const el = document.getElementById('menu-data');
  if (el && el.textContent.trim()) { try { inline = JSON.parse(el.textContent); } catch { } }
  try { const r = await fetch('menu.json', { cache: 'no-store' }); if (r.ok) file = await r.json(); } catch { }
  try { const l = localStorage.getItem('cardapio-gunga-dados'); if (l && !window.claude) local = JSON.parse(l); } catch { }
  const cands = [inline, file, local].filter(Boolean).sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  return cands[0];
}
async function init() {
  try {
    const [g, d] = await Promise.all([fetch('glyphs.json').then(r => r.json()), loadData()]);
    G = g; S = d;
    if (!S) throw new Error('sem dados');
    savedJSON = cleanJSON(S); savedAt = S.savedAt;
    await Promise.all([...new Set(S.pages.map(p => p.bg))].map(loadImage));
  } catch (err) {
    console.error(err);
    $('#sheet').innerHTML = '<div class="loading">Não consegui carregar o cardápio. Recarregue a página.</div>'; return;
  }
  renderList(); renderPreview(); updateStatus(); updateUndo(); updatePendCount();
  // rascunho guardado neste aparelho
  try {
    const dr = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (dr && dr.state && cleanJSON(dr.state) !== savedJSON) {
      const when = new Date(dr.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
      showBanner(`Há alterações não salvas feitas neste aparelho em ${esc(when)}.`, [['Recuperar', () => { pushHist(); S = dr.state; afterChange(true); toast('Alterações recuperadas. Clique em Salvar para manter.'); }], ['Descartar', () => { try { localStorage.removeItem(DRAFT_KEY); } catch { } }]]);
    }
  } catch { }
  // recursos do Claude (salvar, baixar, traduzir)
  if (window.claude && claude.use) {
    claude.use('artifact').then(a => { cap.artifact = a; updateStatus(); }).catch(() => { });
    claude.use('downloads').then(d => { cap.downloads = d; }).catch(() => { });
    claude.use('sample').then(s => { cap.sample = s; if (s) renderList(); }).catch(() => { });
  }
}
init();
}
