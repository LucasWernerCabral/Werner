(() => {
'use strict';
/* ====================================================================
   SENADINHO FC — portal dos integrantes + painel da diretoria
   Portal: lê o retrato publicado embutido nesta página (#snapshot).
   Diretoria: lê e grava no banco do artefato (capability db) e
   republica a página com um novo retrato após validar súmulas.
   ==================================================================== */
const PAGE_HEAD = '<title>Senadinho FC</title><meta name="claude:search" content="Portal do Senadinho FC, time de futebol amador: rankings de artilharia, assistências, vitórias, goleiros e participações, súmulas dos jogos, sorteio de times, jogadores, galeria, estatuto e prestação de contas. Os rankings e o extrato de cada jogador podem ser detalhados por data, com cada gol e assistência ligado à súmula do dia. Visual esportivo em azul-marinho e vermelho."><meta name="claude:viewport-fit-sides" content="cover"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;500;600;700&family=Big+Shoulders+Display:wght@700;800;900&family=IBM+Plex+Mono:wght@500&display=swap">';
const RESET_FALLBACK = ":root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}";
const LIB = {
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
  jspdf: 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
  jspdfFull: 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.js',
  autotable: 'https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.9/dist/jspdf.plugin.autotable.min.js',
  qr: 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js',
};
const MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const DIAS = ['dom','seg','ter','qua','qui','sex','sáb'];
const POSICOES = ['Goleiro','Zagueiro','Lateral','Volante','Meia','Atacante'];
const CATS_GALERIA = ['Jogos','Fotos oficiais','Confraternizações','Eventos comemorativos','Premiações','Momentos históricos'];
const CATS_REC = ['Mensalidade','Taxa de admissão','Contribuição extra','Multa','Doação','Patrocínio','Outras receitas'];
const CATS_DES = ['Arbitragem','Aluguel do campo','Material esportivo','Uniformes','Confraternização','Premiação','Ação social','Outras despesas'];
const CARD_NOMES = {ca:'Cartão amarelo', cz:'Cartão azul (3 min fora)', cv:'Cartão vermelho'};

/* ---------------- utilidades ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const intOrNull = (v) => { if (v === null || v === undefined || v === '') return null; const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? n : null; };
const nonneg = (v) => Math.max(0, Math.min(99, parseInt(v, 10) || 0));
const str = (v) => (v === null || v === undefined) ? '' : String(v).trim();
const arr = (v) => Array.isArray(v) ? v : [];
const clone = (o) => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
const nowISO = () => new Date().toISOString();
const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const newId = (p) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
/* id do jogador só com letras e números, para nunca virar um caminho diferente no banco */
const pidDe = (apelido) => 'p_' + (norm(apelido).replace(/[^a-z0-9]/g, '') || 'jogador').slice(0, 40) + '_' + Math.random().toString(36).slice(2, 5);
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const titleCase = (s) => str(s).toLowerCase().replace(/(^|[\s.-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(str(s)) ? str(s) : '';
const validTime = (s) => { const m = /^(\d{1,2})[:h](\d{2})?/.exec(str(s)); if (!m) return ''; const h = +m[1], mi = +(m[2] || 0); return h < 24 && mi < 60 ? String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0') : ''; };
function fmtDate(iso) { if (!iso) return '—'; return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); }
function fmtDM(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '—'; }
function weekday(iso) { const d = new Date(iso + 'T12:00:00'); return isNaN(d) ? '' : DIAS[d.getDay()]; }
function fmtDateTime(iso) { if (!iso) return '—'; const d = new Date(iso); if (isNaN(d)) return '—'; return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); }
const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const pct = (x) => x === null || x === undefined ? '—' : Math.round(x * 100) + '%';
const dec = (x, d = 2) => x === null || x === undefined ? '—' : x.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
};
const sess = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
  del(k) { try { sessionStorage.removeItem(k); } catch { /* */ } },
};
function initials(name) { const p = norm(name).split(' ').filter(Boolean); if (!p.length) return '?'; return (p[0][0] + (p.length > 1 ? p[p.length - 1][0] : (p[0][1] || ''))).toUpperCase(); }
function lev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
function sim(a, b) { a = norm(a); b = norm(b); if (!a || !b) return 0; if (a === b) return 1; return 1 - lev(a, b) / Math.max(a.length, b.length); }
/* associa um nome escrito na súmula a um jogador cadastrado */
function fuzzyMatch(raw, players) {
  const n = norm(raw); if (!n) return { pid: null, score: 0, ambiguo: false };
  const scored = players.map((p) => {
    let best = 0;
    for (const name of [p.apelido, p.nome, ...(p.aliases || [])]) {
      const nn = norm(name); if (!nn) continue;
      let s = sim(n, nn);
      if (nn === n) s = 1;
      else if (n.length >= 3 && (nn.split(' ')[0] === n || nn.startsWith(n + ' '))) s = Math.max(s, 0.86);
      else if (nn.length >= 3 && n.startsWith(nn + ' ')) s = Math.max(s, 0.84);
      best = Math.max(best, s);
    }
    return { pid: p.id, score: best };
  }).sort((x, y) => y.score - x.score);
  const top = scored[0] || { pid: null, score: 0 }; const second = scored[1];
  return { pid: top.pid, score: top.score, ambiguo: !!(second && top.score < 1 && top.score - second.score < 0.04) };
}
const libs = {};
function loadScript(src) {
  if (!libs[src]) libs[src] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = () => res(); s.onerror = () => { delete libs[src]; rej(new Error('lib')); };
    document.head.appendChild(s);
  });
  return libs[src];
}

/* ---------------- retrato publicado ---------------- */
function readJSON(id) { try { return JSON.parse(document.getElementById(id).textContent); } catch { return null; } }
const LOGO = (document.getElementById('logo-data')?.textContent || '').trim();
/* versão site (HUB no GitHub): roda fora do Claude, lê dados.json, funciona sem sinal e tem o sorteio do campo */
const SITE = (() => { try { const el = document.getElementById('sfc-site'); return el ? JSON.parse(el.textContent) : null; } catch { return null; } })();
function normSnap(s) {
  s = s || {};
  return {
    v: 1, geradoEm: s.geradoEm || null,
    jogadores: arr(s.jogadores), filhos: arr(s.filhos), partidas: arr(s.partidas), sumulas: arr(s.sumulas), sorteios: arr(s.sorteios), saldos: arr(s.saldos), albuns: arr(s.albuns), comunicados: arr(s.comunicados),
    config: Object.assign({ minJogosGoleiro: 3, golPesoDefesa: 50, localPadrao: '', horaPadrao: '06:30', proxima: null, recesso: null }, s.config || {}),
    estatuto: s.estatuto || null,
    clube: Object.assign({ sobre: '', diretoria: [] }, s.clube || {}),
    financeiro: Object.assign({ pix: null, semestres: [] }, s.financeiro || {}),
  };
}

const S = {
  snap: normSnap(readJSON('snapshot')),
  live: null, view: 'live', route: 'inicio', filter: null, rankTab: 'gols',
  part: { tipo: '' }, jog: { q: '', sit: 'ativos' }, gal: { cat: '' }, est: { q: '' }, fin: { sem: null },
  cap: {}, capChecked: false, admin: false, owner: false, uid: null, adminErr: '',
  L: {}, loaded: new Set(), audit: [], adm: { tab: 'sumulas' }, ed: null, reading: null, pf: null, confirm: null,
};
const IDX = new WeakMap();
function pIndex(snap) { let m = IDX.get(snap); if (!m) { m = new Map(snap.jogadores.map((p) => [p.id, p])); IDX.set(snap, m); } return m; }
function V() { return (S.admin && S.view === 'live' && S.live) ? S.live : S.snap; }
/* filhos dos jogadores: participam só do racha comemorativo (dia dos pais, último do ano) e nunca entram nos rankings */
const isFilho = (pid) => /^f_/.test(String(pid || ''));
function filhoDe(snap, pid) { const f = arr(snap.filhos).find((x) => x.id === pid); return f ? { id: pid, apelido: f.nome, nome: '', ativo: true, filho: true, pai: f.pai || '', posicao: '' } : null; }
function player(snap, pid) { return pIndex(snap).get(pid) || (isFilho(pid) && filhoDe(snap, pid)) || { id: pid, apelido: isFilho(pid) ? 'Filho removido' : 'Jogador removido', nome: '', ativo: false, filho: isFilho(pid) }; }
function filhoTxt(snap, pid) { const f = player(snap, pid); return f.pai ? `${f.apelido} (filho do ${pname(snap, f.pai)})` : f.apelido; }
function pname(snap, pid) { return player(snap, pid).apelido; }
function seasonsOf(snap) {
  const set = new Set([...snap.partidas, ...snap.sumulas].map((m) => String(m.data || '').slice(0, 4)).filter(Boolean));
  for (const b of snap.saldos) set.add(String(b.temporada));
  set.add(String(new Date().getFullYear()));
  return [...set].filter((y) => /^\d{4}$/.test(y)).sort().reverse();
}
function defaultFilter(snap) { const ys = seasonsOf(snap); const cur = String(new Date().getFullYear()); const comDados = ys.filter((y) => temDados(snap, y)); return { season: comDados.includes(cur) ? cur : (comDados[0] || cur), month: '', from: '', to: '' }; }

/* ---------------- motor de estatísticas ---------------- */
/* temporada do filtro: 'all' (carreira), '2026' ou um intervalo '2026-2027' (biênio, quinquênio…) */
function tempIntervalo(f) { const v = String((f && f.season) || ''); if (v === 'all') return null; const m = v.match(/^(\d{4})-(\d{4})$/); return m ? [m[1], m[2]].sort() : [v, v]; }
function tempNoFiltro(f, y) { const iv = tempIntervalo(f); if (!iv) return true; y = String(y); return y >= iv[0] && y <= iv[1]; }
function multiTemp(f) { const iv = tempIntervalo(f); return !iv || iv[0] !== iv[1]; }
function temDados(snap, y) { return [...snap.partidas, ...snap.sumulas].some((m) => String(m.data || '').startsWith(y)) || snap.saldos.some((b) => String(b.temporada) === y); }
function tempsDoFiltro(snap, f) { return seasonsOf(snap).filter((y) => tempNoFiltro(f, y) && temDados(snap, y)).sort(); }
function tempTag(f) { return f.season === 'all' ? 'carreira' : f.season; }
function inFilter(d, f) {
  d = d || '';
  if (!tempNoFiltro(f, d.slice(0, 4))) return false;
  if (f.month && d.slice(5, 7) !== f.month) return false;
  if (f.from && d < f.from) return false;
  if (f.to && d > f.to) return false;
  return true;
}
const mKey = (m) => (m.data || '') + String(m.ordem || 0).padStart(2, '0') + (m.hora || '');
function filterMatches(snap, f) { return snap.partidas.filter((m) => inFilter(m.data, f)).sort((a, b) => mKey(a).localeCompare(mKey(b))); }
function filterDays(snap, f) { return snap.sumulas.filter((s) => inFilter(s.data, f)).sort((a, b) => (a.data || '').localeCompare(b.data || '')); }
const usesBaseline = (f) => !f.month && !f.from && !f.to;
/* referência de corte do saldo importado para cada grupo de números */
const REF_GRUPOS = [['v', 'Vitórias, empates e derrotas'], ['a', 'Assistências'], ['g', 'Gols'], ['gk', 'Números de goleiro'], ['j', 'Jogos']];
function refFor(snap, season, k) { const b = snap.saldos.find((x) => String(x.temporada) === season); return b?.refs?.[k] || ''; }
/* opt.semSaldo: só o que está nas súmulas (ignora o saldo importado) */
/* opt.det: guarda também, por jogador, o extrato por data (s.det), o saldo do quadro (s.saldoDet) e as faltas (s.faltas) */
function diasSoComemorativo(snap) {
  const tipos = new Map(); for (const m of arr(snap.partidas)) if (m.dia) { const t = tipos.get(m.dia) || new Set(); t.add(m.tipo || 'racha'); tipos.set(m.dia, t); }
  return new Set([...tipos].filter(([, t]) => t.size === 1 && t.has('comemorativo')).map(([d]) => d));
}
function computeStats(snap, f, opt = {}) {
  /* racha comemorativo (com os filhos) não entra em nenhum número; o dia que só teve comemorativo também não conta presença */
  const ms = filterMatches(snap, f).filter((m) => m.tipo !== 'comemorativo');
  const soCom = diasSoComemorativo(snap);
  const ds = filterDays(snap, f).filter((d) => !soCom.has(d.id));
  const det = !!opt.det;
  const P = new Map();
  const get = (pid) => {
    let s = P.get(pid);
    if (!s) { s = { pid, j: 0, v: 0, e: 0, d: 0, g: 0, a: 0, gj: 0, gs: 0, sg: 0, ca: 0, cz: 0, cv: 0, dv: 0, kv: 0, ke: 0, dg: 0, kg: 0, da: 0, ka: 0, dias: new Set(), base: {} }; if (det) { s.porData = new Map(); s.saldoDet = []; } P.set(pid, s); }
    return s;
  };
  const t = { partidas: ms.length, sumulas: 0, rachas: 0, ext: 0, gols: 0, empates: 0, V: 0, E: 0, D: 0, gp: 0, gc: 0, assist: 0 };
  const useB = usesBaseline(f) && !opt.semSaldo;
  const refCache = {};
  const ref = (d, k) => { const key = d.slice(0, 4) + k; if (!(key in refCache)) refCache[key] = useB ? refFor(snap, d.slice(0, 4), k) : ''; return refCache[key]; };
  /* linha do extrato: o que o jogador fez na data; conta.x = false quando aquele número já está no quadro da diretoria */
  const linha = (s, d) => {
    let x = s.porData.get(d);
    if (!x) { x = { d, dia: null, pres: false, rachas: [], j: 0, v: 0, e: 0, der: 0, g: 0, a: 0, aDia: 0, gj: 0, gs: 0, sg: 0, ca: 0, cz: 0, cv: 0, conta: { j: !(d <= ref(d, 'j')), v: !(d <= ref(d, 'v')), g: !(d <= ref(d, 'g')), a: !(d <= ref(d, 'a')), gk: !(d <= ref(d, 'gk')) } }; s.porData.set(d, x); }
    return x;
  };
  for (const m of ms) {
    const pa = num(m.placarA), pb = num(m.placarB), d = m.data || '';
    t.gols += pa + pb; if (pa === pb) t.empates++;
    if ((m.tipo || 'racha') === 'racha') t.rachas++; else { t.ext++; t.gp += pa; t.gc += pb; if (pa > pb) t.V++; else if (pa === pb) t.E++; else t.D++; }
    const gkCount = { A: 0, B: 0 }; for (const r of arr(m.jogadores)) if (r.gk) gkCount[r.time] = (gkCount[r.time] || 0) + 1;
    const skip = { v: d <= ref(d, 'v'), g: d <= ref(d, 'g'), a: d <= ref(d, 'a'), gk: d <= ref(d, 'gk'), j: d <= ref(d, 'j') };
    for (const r of arr(m.jogadores)) {
      if (!r.pid) continue;
      const s = get(r.pid); const my = r.time === 'A' ? pa : pb, op = r.time === 'A' ? pb : pa;
      s.dias.add(d);
      if (!skip.j) s.j++;
      if (!skip.v) { s.dv++; if (my > op) { s.v++; s.kv++; } else if (my === op) { s.e++; s.ke++; } else s.d++; }
      if (!skip.g) { s.g += num(r.g); s.kg += num(r.g); s.dg++; }
      if (!skip.a) { s.a += num(r.a); s.ka += num(r.a); s.da++; }
      s.ca += num(r.ca); s.cz += num(r.cz); s.cv += num(r.cv);
      const gsV = r.gk ? ((r.gs === null || r.gs === undefined || r.gs === '') ? Math.round(op / Math.max(1, gkCount[r.time] || 1)) : num(r.gs)) : 0;
      if (r.gk && !skip.gk) { s.gj++; s.gs += gsV; if (gsV === 0) s.sg++; }
      if (det) {
        const x = linha(s, d); if (!x.dia && m.dia) x.dia = m.dia; x.pres = true;
        const res = my > op ? 'v' : my === op ? 'e' : 'd';
        x.rachas.push({ mid: m.id, ordem: m.ordem || 0, tipo: m.tipo || 'racha', time: r.time, nome: r.time === 'A' ? (m.timeA || 'Time A') : (m.timeB || 'Time B'), my, op, res, g: num(r.g), a: num(r.a), gk: !!r.gk, gs: r.gk ? gsV : null });
        x.j++; if (res === 'v') x.v++; else if (res === 'e') x.e++; else x.der++;
        x.g += num(r.g); x.a += num(r.a); x.ca += num(r.ca); x.cz += num(r.cz); x.cv += num(r.cv);
        if (r.gk) { x.gj++; x.gs += gsV; if (gsV === 0) x.sg++; }
      }
    }
  }
  for (const sm of ds) {
    const d = sm.data || ''; t.sumulas++;
    const skipA = d <= ref(d, 'a');
    for (const pid of arr(sm.presentes)) if (pid) { get(pid).dias.add(d); if (det) { const y = linha(get(pid), d); y.pres = true; y.dia = sm.id; } }
    for (const x of arr(sm.assist)) { if (!x.pid) continue; const n = num(x.n); t.assist += n; if (!skipA) { const s = get(x.pid); s.a += n; s.ka += n; } if (det) { const y = linha(get(x.pid), d); y.a += n; y.aDia += n; y.dia = sm.id; } }
    for (const c of arr(sm.cartoes)) { if (!c.pid || !['ca', 'cz', 'cv'].includes(c.c)) continue; get(c.pid)[c.c]++; if (det) { const y = linha(get(c.pid), d); y[c.c]++; y.dia = sm.id; } }
  }
  if (useB) {
    for (const b of snap.saldos) {
      if (!tempNoFiltro(f, b.temporada)) continue;
      for (const [pid, l] of Object.entries(b.linhas || {})) {
        const s = get(pid); const j = num(l.j);
        s.j += j; s.v += num(l.v); s.e += num(l.e); s.d += num(l.d); s.g += num(l.g); s.a += num(l.a);
        s.gj += num(l.gj); s.gs += num(l.gs); s.sg += num(l.sg);
        s.base[b.temporada] = true;
        if (det) s.saldoDet.push({ temporada: String(b.temporada), descricao: b.descricao || '', refs: b.refs || {}, l });
        if (j > 0) { s.dv += j; s.kv += num(l.v); s.ke += num(l.e); s.dg += j; s.kg += num(l.g); s.da += j; s.ka += num(l.a); }
      }
    }
  }
  const dias = [...new Set([...ms.map((m) => m.data), ...ds.map((s) => s.data)])].filter(Boolean).sort();
  for (const p of snap.jogadores) if (p.ativo !== false) get(p.id);
  const sIds = det ? new Set(snap.sumulas.map((x) => x.id)) : null;
  const porDia = det ? new Map(snap.sumulas.map((x) => [x.data, x.id]).reverse()) : null;
  const diaDe = (d, id) => (id && sIds.has(id)) ? id : (porDia.get(d) || ('avulso-' + d));
  for (const s of P.values()) {
    const p = pIndex(snap).get(s.pid); const ing = p?.ingresso || '';
    const elig = dias.filter((d) => !ing || d >= ing);
    let pres = 0, cur = 0, max = 0;
    for (const d of elig) { if (s.dias.has(d)) { pres++; cur++; if (cur > max) max = cur; } else cur = 0; }
    s.presencas = s.dias.size; s.ausencias = elig.length - pres; s.diasElig = elig.length;
    s.partPct = elig.length ? pres / elig.length : null; s.seqAtual = cur; s.seqMax = max;
    s.aprov = s.dv > 0 ? (3 * s.kv + s.ke) / (3 * s.dv) : null;
    s.mediaG = s.dg > 0 ? s.kg / s.dg : null;
    s.mediaA = s.da > 0 ? s.ka / s.da : null;
    s.mediaGS = s.gj > 0 ? s.gs / s.gj : null;
    s.temBase = Object.keys(s.base).length > 0;
    if (det) {
      s.det = [...s.porData.values()].sort((a, b) => a.d.localeCompare(b.d));
      for (const x of s.det) x.dia = diaDe(x.d, x.dia);
      s.faltas = elig.filter((d) => !s.dias.has(d)).map((d) => ({ d, dia: diaDe(d, null) }));
    }
  }
  return { ms, ds, P, t, dias, base: useB, f };
}
function dense(list, key) { let r = 0, prev; let first = true; for (const x of list) { const k = key(x); if (k === null) { x.rank = null; continue; } if (first || k !== prev) { r++; prev = k; first = false; } x.rank = r; } return list; }
const RANKS = {
  gols: { label: 'Artilharia', curto: 'Gols', unid: 'gols' },
  assist: { label: 'Assistências', curto: 'Assist.', unid: 'assist.' },
  vitorias: { label: 'Vitórias', curto: 'Vitórias', unid: 'vitórias' },
  goleiros: { label: 'Goleiros', curto: 'Goleiros', unid: 'gols sofridos/jogo' },
  presenca: { label: 'Participações', curto: 'Presenças', unid: 'presenças' },
};
function rankList(stats, kind, snap) {
  const idx = pIndex(snap);
  const arrP = [...stats.P.values()].filter((s) => idx.has(s.pid));
  const nm = (a, b) => player(snap, a.pid).apelido.localeCompare(player(snap, b.pid).apelido, 'pt');
  const fewer = (a, b, k) => (a[k] || 1e9) - (b[k] || 1e9);
  if (kind === 'gols') return dense(arrP.filter((s) => s.g > 0).sort((a, b) => b.g - a.g || fewer(a, b, 'dg') || nm(a, b)), (s) => s.g);
  if (kind === 'assist') return dense(arrP.filter((s) => s.a > 0).sort((a, b) => b.a - a.a || fewer(a, b, 'da') || nm(a, b)), (s) => s.a);
  if (kind === 'vitorias') return dense(arrP.filter((s) => s.v > 0).sort((a, b) => b.v - a.v || (b.aprov ?? -1) - (a.aprov ?? -1) || nm(a, b)), (s) => s.v);
  if (kind === 'goleiros') {
    const min = Math.max(1, num(snap.config.minJogosGoleiro) || 1);
    const wd = golPeso(snap.config) / 100;
    const l = arrP.filter((s) => s.gj > 0).map((s) => Object.assign(s, { elegivel: s.gj >= min }));
    const ref = l.filter((s) => s.elegivel).length ? l.filter((s) => s.elegivel) : l;
    const melhor = ref.length ? Math.min(...ref.map((s) => s.mediaGS)) : 0;
    for (const s of l) {
      s.idxMelhor = melhor;
      s.idxDef = Math.min(1, Math.max(melhor, 0.5) / Math.max(s.mediaGS, 0.5)) * 100;
      s.idxPart = (s.partPct || 0) * 100;
      s.indice = Math.round((wd * s.idxDef + (1 - wd) * s.idxPart) * 10) / 10;
    }
    l.sort((a, b) => (b.elegivel - a.elegivel) || (b.indice - a.indice) || (a.mediaGS - b.mediaGS) || (b.gj - a.gj) || nm(a, b));
    return dense(l, (s) => s.elegivel ? s.indice.toFixed(1) : null);
  }
  if (kind === 'presenca') {
    const l = arrP.filter((s) => s.presencas > 0 || (player(snap, s.pid).ativo !== false && s.diasElig > 0));
    l.sort((a, b) => b.presencas - a.presencas || (b.partPct ?? 0) - (a.partPct ?? 0) || b.seqMax - a.seqMax || nm(a, b));
    return dense(l, (s) => s.presencas);
  }
  return [];
}
/* peso da defesa (0–100) no índice do goleiro menos vazado; o restante é a presença nos rachas */
function golPeso(cfg) { const v = cfg && cfg.golPesoDefesa; return (v === undefined || v === null || v === '' || isNaN(+v)) ? 50 : Math.max(0, Math.min(100, Math.round(+v))); }
function golFormula(snap) { const w = golPeso(snap.config); return `defesa × ${w}% + presença × ${100 - w}%`; }
function golCalcTxt(snap, s) {
  const w = golPeso(snap.config); const pres = Math.round((s.partPct || 0) * (s.diasElig || 0));
  return `Defesa ${dec(s.idxDef, 1)} (menor média ${dec(s.idxMelhor)} ÷ média ${dec(s.mediaGS)}) × ${w}% + presença ${dec(s.idxPart, 1)} (${pres} de ${s.diasElig || 0} dias de racha) × ${100 - w}% = ${dec(s.indice, 1)}`;
}
function resultFor(m, time) { const pa = num(m.placarA), pb = num(m.placarB); const my = time === 'A' ? pa : pb, op = time === 'A' ? pb : pa; return my > op ? 'v' : my === op ? 'e' : 'd'; }
const RES_TXT = { v: 'Vitória', e: 'Empate', d: 'Derrota' };
/* ====================== PORTAL ====================== */
const IC = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8 21h8M9 17h6"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.5a5 5 0 0 1 5.5 5.5"/>',
  more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.6"/>',
  doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7M9 19h4"/>',
  money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5h.01M17.5 14.5h.01"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  sheet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>',
  shuffle: '<path d="M3 7h3c4 0 6 10 10 10h5"/><path d="M18 14l3 3-3 3"/><path d="M3 17h3c1.6 0 2.9-1.6 4-3.5"/><path d="M14 9.5C15.1 8 16.3 7 18 7h3"/><path d="M18 4l3 3-3 3"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.6M8.2 13.2l7.6 4.6"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
};
const icon = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;
const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>';
const ROUTES = [
  { id: 'inicio', label: 'Início', ic: 'home' }, { id: 'rankings', label: 'Rankings', ic: 'trophy' },
  { id: 'sumulas', label: 'Súmulas', ic: 'cal' }, { id: 'sorteio', label: 'Sorteio', ic: 'shuffle' }, { id: 'jogadores', label: 'Jogadores', ic: 'users' },
  { id: 'galeria', label: 'Galeria', ic: 'photo' }, { id: 'clube', label: 'O clube', ic: 'flag' }, { id: 'estatuto', label: 'Estatuto', ic: 'doc' },
  { id: 'financeiro', label: 'Financeiro', ic: 'money' }, { id: 'diretoria', label: 'Diretoria', ic: 'shield' },
];
if (SITE) ROUTES.splice(ROUTES.findIndex((r) => r.id === 'diretoria'), 1);
/* endereço de um arquivo guardado (foto da súmula, PDF do estatuto); no site, só os que foram copiados para a pasta */
function blobURL(id) { if (!id) return ''; if (SITE) return (SITE.arquivos && SITE.arquivos[id]) || ''; return '/_blob/' + id; }

function avatar(p, cls = '') { return `<span class="av ${cls}">${p && p.foto ? `<img src="${esc(p.foto)}" alt="">` : esc(initials(p ? p.apelido : '?'))}</span>`; }
function rkBadge(r) { if (r === null || r === undefined) return '<span class="rk">—</span>'; return `<span class="rk ${r <= 3 ? 'r' + r : ''}">${r <= 3 ? CROWN : ''}${r}º</span>`; }
function nameCell(snap, pid, sub, resumo) { const p = player(snap, pid); return `<span class="pname">${avatar(p, 'sm')}<span><b>${esc(p.apelido)}</b>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}${resumo ? `<span class="rk-m">${resumo}</span>` : ''}</span></span>`; }
function resumoCel(pares) { return pares.map(([l, v]) => `${esc(l)} <b>${esc(String(v))}</b>`).join(' · '); }
function scoreHTML(m, size = '') { const pa = num(m.placarA), pb = num(m.placarB); return `<div class="score ${size}"><span class="sc-team ${pa > pb ? 'win' : ''}">${esc(m.timeA || 'Time A')}</span><span class="sc-num">${pa}</span><span class="sc-x">×</span><span class="sc-num">${pb}</span><span class="sc-team ${pb > pa ? 'win' : ''}">${esc(m.timeB || 'Time B')}</span></div>`; }
const TIPO_TXT = { racha: 'Racha', amistoso: 'Amistoso', torneio: 'Torneio', comemorativo: 'Racha comemorativo' };
const externo = (tipo) => tipo === 'amistoso' || tipo === 'torneio';

function headerHTML() {
  const chip = S.admin ? `<button class="viewchip ${S.view === 'pub' ? 'pub' : ''}" data-act="toggle-view" title="Alternar entre a versão ao vivo da diretoria e a versão que os integrantes veem"><span class="dot"></span><span>${S.view === 'pub' ? '<span class="vc-l">Vendo o </span>publicado' : '<span class="vc-l">Diretoria · </span>ao vivo'}</span></button>` : '';
  return `<header class="top"><div class="top-band"><div class="top-in">
    <a class="brand" href="#inicio" data-route="inicio"><img class="crest" src="${LOGO}" alt="Escudo do Senadinho FC" width="52" height="52"><span class="brand-txt"><span class="brand-name">Senadinho FC</span><span class="brand-sub">Barra Nova · Marechal Deodoro – AL · desde 2004</span></span></a>
    <div class="top-side">${chip}</div></div></div>
    <nav class="tabs" aria-label="Seções do portal"><div class="tabs-in">${ROUTES.map((r) => `<a href="#${r.id}" data-route="${r.id}" class="tab ${r.id === 'diretoria' ? 'adm' : ''}" ${S.route === r.id ? 'aria-current="page"' : ''}>${r.label}</a>`).join('')}</div></nav></header>`;
}
const BNAV_MAIN = ['inicio', 'rankings', 'sumulas', 'sorteio'];
const BNAV_TAB = ['jogadores', 'galeria'];
function bnavHTML() {
  const btn = (id, cls) => { const r = ROUTES.find((x) => x.id === id); return `<button class="${cls}" data-route="${id}" ${S.route === id ? 'aria-current="page"' : ''}>${icon(r.ic)}<span>${r.label}</span></button>`; };
  const mais = BNAV_TAB.includes(S.route) ? 'mais-cel' : (!BNAV_MAIN.includes(S.route) ? 'mais-on' : '');
  return `<nav class="bnav" aria-label="Seções">${BNAV_MAIN.map((id) => btn(id, '')).join('')}${BNAV_TAB.map((id) => btn(id, 'bn-tab')).join('')}<button class="bn-mais ${mais}" data-act="more">${icon('more')}<span>Mais</span></button></nav>`;
}
function moreSheet() {
  const items = ROUTES.filter((r) => !BNAV_MAIN.includes(r.id));
  openModal(`<div class="modal-head"><h3 class="h3">Mais seções</h3><button class="icon-btn" data-act="close-modal" aria-label="Fechar">×</button></div><div class="modal-body"><div class="sheet-list">${items.map((r) => `<button class="${BNAV_TAB.includes(r.id) ? 'bn-tab-dup' : ''}" data-route="${r.id}" ${S.route === r.id ? 'aria-current="page"' : ''}>${icon(r.ic)}${r.label}</button>`).join('')}</div></div>`, { sheet: true });
}

function filterBar(id, opts = {}) {
  const snap = V(), f = S.filter, ys = seasonsOf(snap);
  return `<button type="button" class="filt-sum" data-act="filt-toggle" aria-expanded="${!!S.filtOpen}" aria-controls="${id}-filters">${icon('cal')}<span class="grow">${esc(periodLabel(f))}</span><span class="filt-alt">${S.filtOpen ? 'Fechar' : 'Alterar período'}</span></button>
  <div class="filters${S.filtOpen ? ' open' : ''}" id="${id}-filters" role="group" aria-label="Período">
    ${tempSelect(snap, f, id + '-season')}
    <label class="field"><span>Mês</span><select id="${id}-month" data-filter="month"><option value="">Todos os meses</option>${MESES.map((m, i) => { const v = String(i + 1).padStart(2, '0'); return `<option value="${v}" ${f.month === v ? 'selected' : ''}>${m}</option>`; }).join('')}</select></label>
    ${opts.noRange ? '' : `<label class="field"><span>De</span><input type="date" id="${id}-from" data-filter="from" value="${esc(f.from)}"></label><label class="field"><span>Até</span><input type="date" id="${id}-to" data-filter="to" value="${esc(f.to)}"></label>`}
    ${(f.month || f.from || f.to) ? '<button class="btn btn-ghost btn-sm" data-act="filter-clear">Limpar período</button>' : ''}
  </div>`;
}
function tempSelect(snap, f, id) {
  const ys = seasonsOf(snap), iv = tempIntervalo(f), range = iv && iv[0] !== iv[1], asc = ys.slice().sort();
  const anoSel = (k, v) => `<label class="field"><span>${k === 'a' ? 'Da temporada' : 'Até a temporada'}</span><select id="${id}-${k}" data-trange="${k}">${asc.map((y) => `<option value="${y}" ${v === y ? 'selected' : ''}>${y}</option>`).join('')}</select></label>`;
  return `<label class="field"><span>Temporada</span><select id="${id}" data-filter="season">${ys.map((y) => `<option value="${y}" ${!range && f.season === y ? 'selected' : ''}>${y}</option>`).join('')}<option value="all" ${f.season === 'all' ? 'selected' : ''}>Carreira (todas as temporadas)</option><option value="range" ${range ? 'selected' : ''}>Várias temporadas…</option></select></label>${range ? anoSel('a', iv[0]) + anoSel('b', iv[1]) : ''}`;
}
function periodLabel(f) {
  const iv = tempIntervalo(f);
  let s = !iv ? 'Carreira · todas as temporadas' : iv[0] !== iv[1] ? `Temporadas ${iv[0]} a ${iv[1]}` : 'Temporada ' + iv[0];
  if (f.month) s += ' · ' + MESES[+f.month - 1];
  if (f.from || f.to) s += ' · ' + (f.from ? fmtDate(f.from) : 'início') + ' a ' + (f.to ? fmtDate(f.to) : 'hoje');
  return s;
}
function baselineNote(snap, f, st) {
  if (!st.base) return (f.month || f.from || f.to) && snap.saldos.length ? '<p class="note">Filtros por mês ou período usam só as partidas registradas; o saldo importado dos quadros anteriores fica de fora.</p>' : '';
  const bs = snap.saldos.filter((b) => tempNoFiltro(f, b.temporada));
  if (!bs.length) return '';
  return bs.map((b) => {
    const refs = REF_GRUPOS.filter(([k]) => b.refs?.[k]).map(([k, l]) => `${l.toLowerCase()} até ${fmtDate(b.refs[k])}`);
    return `<p class="note">Temporada ${esc(b.temporada)} inclui o saldo dos quadros da diretoria${refs.length ? ' (' + esc(refs.join('; ')) + ')' : ''}. Partidas registradas depois dessas datas somam por cima.</p>`;
  }).join('');
}

/* ---------- Início ---------- */
function leaderCard(snap, st, kind) {
  const L = rankList(st, kind, snap); const top = L.filter((x) => x.rank === 1);
  const titles = { gols: 'Artilheiro', assist: 'Líder de assistências', vitorias: 'Mais vitórias', goleiros: 'Goleiro menos vazado', presenca: 'Mais presente' };
  if (!top.length) {
    const msg = { gols: 'Nenhum gol registrado no período.', assist: 'Nenhuma assistência no período.', vitorias: 'Nenhuma vitória no período.', goleiros: `Nenhum goleiro com ${snap.config.minJogosGoleiro || 3} jogos ou mais.`, presenca: 'Nenhuma partida registrada no período.' }[kind];
    return `<button class="leader" disabled><span class="eyebrow">${titles[kind]}</span><span class="leader-empty">${msg}</span></button>`;
  }
  const s = top[0]; const p = player(snap, s.pid);
  const val = { gols: s.g, assist: s.a, vitorias: s.v, goleiros: dec(s.indice, 1), presenca: s.presencas }[kind];
  const unit = { gols: s.g === 1 ? 'gol' : 'gols', assist: 'assist.', vitorias: s.v === 1 ? 'vitória' : 'vitórias', goleiros: 'de índice', presenca: 'presenças' }[kind];
  const extra = top.length > 1 ? `<span class="note">empatado com ${top.length - 1} ${top.length > 2 ? 'jogadores' : 'jogador'}</span>` : (kind === 'goleiros' ? `<span class="note">${dec(s.mediaGS)} sofridos/jogo · ${pct(s.partPct)} de presença · ${s.gj} jogos no gol</span>` : '');
  return `<button class="leader" data-act="profile" data-id="${esc(s.pid)}"><span class="eyebrow">${titles[kind]}</span><span class="leader-who">${avatar(p)}<span class="leader-name">${esc(p.apelido)}</span></span><span class="leader-val">${val}<small>${unit}</small></span>${extra}</button>`;
}
/* próxima partida: a data marcada pela diretoria, se houver; senão, o próximo sábado */
function proximoSabado(snap) {
  const now = new Date(); const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const feitos = new Set([...snap.sumulas, ...snap.partidas].map((x) => x.data));
  let add = (6 - now.getDay() + 7) % 7;
  if (add === 0 && (now.getHours() >= 12 || feitos.has(iso(now)))) add = 7;
  return iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + add));
}
/* recesso: sem racha até a data de volta (ex.: fim de ano); depois dela o sábado automático segue normal */
function recessoValido(r) { return r && validDate(r.volta) ? { volta: r.volta, motivo: String(r.motivo || '').slice(0, 80), ultimo: validDate(r.ultimo) || '' } : null; }
function recessoAtivo(snap) { const r = recessoValido(snap.config.recesso); return r && r.volta > todayISO() ? r : null; }
function proximaPartida(snap) {
  const m = snap.config.proxima; const hoje = todayISO();
  if (m && m.data && m.data >= hoje) return { ...m, auto: false };
  const sab = proximoSabado(snap), rec = recessoAtivo(snap);
  if (rec && sab < rec.volta) return { data: rec.volta, hora: snap.config.horaPadrao || '06:30', local: snap.config.localPadrao || 'Barra Nova', obs: '', auto: true, recesso: rec };
  return { data: sab, hora: snap.config.horaPadrao || '06:30', local: snap.config.localPadrao || 'Barra Nova', obs: '', auto: true };
}
function viewInicio() {
  const snap = V(), f = S.filter, st = computeStats(snap, f);
  const days = allDays(snap, { season: 'all', month: '', from: '', to: '' });
  const last = days[0];
  const prox = proximaPartida(snap);
  const t = st.t;
  const susp = last ? [...new Set([...last.rachas.flatMap((m) => arr(m.jogadores).filter((r) => num(r.cv) > 0).map((r) => r.pid)), ...arr(last.cartoes).filter((c) => c.c === 'cv').map((c) => c.pid)])] : [];
  const news = [...snap.comunicados].sort((a, b) => (b.fixado ? 1 : 0) - (a.fixado ? 1 : 0) || (b.data || '').localeCompare(a.data || '')).slice(0, 4);
  const fotos = [...snap.albuns].sort((a, b) => (b.data || '').localeCompare(a.data || '')).flatMap((a) => arr(a.fotos).map((ft, i) => ({ ...ft, album: a.id, i, titulo: a.titulo }))).slice(0, 8);
  const byMonth = {};
  for (const m of st.ms) { const k = multiTemp(f) ? m.data.slice(0, 4) : m.data.slice(0, 7); (byMonth[k] ||= { g: 0, p: 0 }); byMonth[k].g += num(m.placarA) + num(m.placarB); byMonth[k].p++; }
  const mk = Object.keys(byMonth).sort();
  const chart = mk.length >= 2 ? barChart({
    cats: mk.map((k) => multiTemp(f) ? k : MESES[+k.slice(5, 7) - 1].slice(0, 3)),
    series: [{ name: 'Gols', cls: 'c1', vals: mk.map((k) => byMonth[k].g) }],
    tips: mk.map((k) => `${multiTemp(f) ? k : MESES[+k.slice(5, 7) - 1] + ' de ' + k.slice(0, 4)}\n${byMonth[k].g} gols em ${byMonth[k].p} partida${byMonth[k].p > 1 ? 's' : ''}`),
    label: 'Gols por mês',
  }) : '';
  return `
  <section class="hero">
    <div><div class="hero-season"><small>${S.view === 'pub' || !S.admin ? (snap.geradoEm ? 'Atualizado em ' + fmtDateTime(snap.geradoEm) : 'Portal oficial') : 'Versão ao vivo da diretoria'}</small>${(() => { const iv = tempIntervalo(f); return !iv ? 'Carreira' : iv[0] !== iv[1] ? 'Temporadas ' + esc(iv[0]) + '–' + esc(iv[1]) : 'Temporada ' + esc(iv[0]); })()}</div></div>
  </section>
  ${filterBar('ini')}
  ${baselineNote(snap, f, st)}
  <section class="kpis" aria-label="Números do período">
    <div class="kpi"><div class="kpi-v">${st.dias.length}</div><div class="kpi-l">Súmulas (dias de jogo)</div></div>
    <div class="kpi"><div class="kpi-v">${t.partidas}</div><div class="kpi-l">Rachas disputados</div></div>
    <div class="kpi"><div class="kpi-v">${t.gols}</div><div class="kpi-l">Gols nas súmulas</div></div>
    <div class="kpi"><div class="kpi-v">${t.assist + [...st.ms].reduce((x, m) => x + arr(m.jogadores).reduce((y, r) => y + num(r.a), 0), 0)}</div><div class="kpi-l">Assistências anotadas</div></div>
    <div class="kpi"><div class="kpi-v">${t.partidas ? dec(t.gols / t.partidas, 1) : '—'}</div><div class="kpi-l">Gols por racha</div></div>
  </section>
  ${t.ext ? `<section class="card"><div class="card-head"><h3 class="h3">Contra adversários</h3><span class="chip">${t.ext} jogo${t.ext > 1 ? 's' : ''} entre amistosos e torneios</span></div><div class="row"><span class="chip v">${t.V} vitórias</span><span class="chip e">${t.E} empates</span><span class="chip d">${t.D} derrotas</span><span class="chip brand">Aproveitamento ${pct((3 * t.V + t.E) / (3 * t.ext))}</span><span class="chip">Gols ${t.gp} pró · ${t.gc} contra</span></div></section>` : ''}
  <section class="leaders" aria-label="Destaques">${['gols', 'assist', 'vitorias', 'goleiros', 'presenca'].map((k) => leaderCard(snap, st, k)).join('')}</section>
  <section class="grid2">
    <div class="card"><div class="card-head"><h3 class="h3">Última súmula</h3>${last ? `<span class="chip">${esc(weekday(last.data))}, ${fmtDate(last.data)}</span>` : ''}</div>
      ${last ? `<button class="match-row" data-act="dia" data-id="${esc(last.id)}" style="grid-template-columns:1fr"><span class="stack" style="gap:8px">${last.rachas.map((m, i) => `<span><span class="eyebrow">Racha ${m.ordem || i + 1}</span>${scoreHTML(m, 'sm')}</span>`).join('')}</span><div class="mr-scorers">${dayLine(snap, last)}</div></button>` : '<div class="empty"><strong>Nenhuma súmula validada ainda</strong>A primeira súmula conferida pela diretoria aparece aqui.</div>'}
      ${susp.length ? `<div class="callout err" style="margin-top:12px"><b>Suspenso${susp.length > 1 ? 's' : ''} para o próximo jogo:</b> ${susp.map((pid) => esc(pname(snap, pid))).join(', ')} <span class="muted">(expulsão, Art. 50 do estatuto)</span></div>` : ''}
    </div>
    <div class="card"><div class="card-head"><h3 class="h3">Próxima partida</h3></div>
      <div class="stack"><div class="row"><span class="big">${fmtDate(prox.data)}</span><span class="chip brand">${prox.data === todayISO() ? 'hoje' : esc(weekday(prox.data))}${prox.hora ? ' · ' + esc(prox.hora) : ''}</span></div>${prox.local ? `<p>${esc(prox.local)}</p>` : ''}<p class="note">${prox.recesso ? `${esc(prox.recesso.motivo || 'Recesso')}${prox.recesso.ultimo ? ': o último racha foi em ' + fmtDate(prox.recesso.ultimo) : ''}. O racha volta neste dia, às ${esc((prox.hora || '06:30').replace(':', 'h').replace('h00', 'h').replace(/^0/, ''))}, e depois segue todo sábado.` : prox.obs ? esc(prox.obs) : prox.auto ? `Racha de todo sábado. O jogo começa às ${esc((prox.hora || '06:30').replace(':', 'h').replace('h00', 'h').replace(/^0/, ''))} sempre que houver jogadores suficientes.` : ''}</p></div>
    </div>
  </section>
  ${chart ? `<section class="card"><div class="card-head"><h3 class="h3">Gols por ${multiTemp(f) ? 'ano' : 'mês'}</h3><span class="note">${esc(periodLabel(f))}</span></div>${chart}</section>` : ''}
  <section class="card"><div class="card-head"><h3 class="h3">Comunicados da diretoria</h3></div>
    ${news.length ? `<div class="list">${news.map((n) => `<article class="li" style="align-items:flex-start"><div class="grow"><div class="row" style="gap:6px">${n.fixado ? '<span class="chip red">Fixado</span>' : ''}<span class="note">${fmtDate(n.data)}</span></div><b style="font-size:16px">${esc(n.titulo)}</b><p style="white-space:pre-line;margin-top:4px">${esc(n.texto)}</p></div></article>`).join('')}</div>` : '<div class="empty"><strong>Nenhum comunicado publicado</strong>Avisos da diretoria aparecem aqui.</div>'}
  </section>
  ${fotos.length ? `<section class="card"><div class="card-head"><h3 class="h3">Fotos recentes</h3><button class="btn btn-sm" data-route="galeria">Ver galeria</button></div><div class="thumbs">${fotos.map((ft) => `<button class="thumb" data-act="lightbox" data-album="${esc(ft.album)}" data-i="${ft.i}"><img src="${esc(ft.thumb)}" alt="${esc(ft.legenda || ft.titulo)}" loading="lazy"></button>`).join('')}</div></section>` : ''}
  `;
}
function scorersLine(snap, m) {
  const g = arr(m.jogadores).filter((r) => num(r.g) > 0).map((r) => esc(pname(snap, r.pid)) + (num(r.g) > 1 ? ` (${num(r.g)})` : ''));
  const a = arr(m.jogadores).filter((r) => num(r.a) > 0).map((r) => esc(pname(snap, r.pid)) + (num(r.a) > 1 ? ` (${num(r.a)})` : ''));
  return (g.length ? '<b>Gols:</b> ' + g.join(', ') : 'Sem autores de gol registrados') + (a.length ? ' · <b>Assist.:</b> ' + a.join(', ') : '');
}

/* ---------- Detalhamento por data (auditoria) ---------- */
function fmtDet(d, f) { return f && multiTemp(f) ? fmtDate(d) : fmtDM(d); }
const DET_K = { gols: 'g', assist: 'a', vitorias: 'v', goleiros: 'gk', presenca: 'p' };
function baseRot(b, k, f) { const r = b.refs?.[k]; return r ? 'Quadro até ' + fmtDet(r, f) : 'Quadro ' + b.temporada; }
function gkTxt(gs, gj) { return `${gs} sofrido${gs === 1 ? '' : 's'} em ${gj} jogo${gj === 1 ? '' : 's'}`; }
/* itens que somam o total do jogador naquele ranking: saldo do quadro + datas das súmulas */
function detItens(s, kind) {
  const k = DET_K[kind]; const out = [];
  if (k !== 'p') for (const b of arr(s.saldoDet)) {
    const l = b.l || {};
    if (k === 'gk') { if (num(l.gj)) out.push({ base: b, txt: gkTxt(num(l.gs), num(l.gj)) }); }
    else if (num(l[k])) out.push({ base: b, n: num(l[k]) });
  }
  for (const x of arr(s.det)) {
    if (k === 'gk') { if (x.gj && x.conta.gk) out.push({ d: x.d, dia: x.dia, txt: gkTxt(x.gs, x.gj) }); }
    else if (k === 'p') { if (x.pres) out.push({ d: x.d, dia: x.dia }); }
    else if (x[k] && x.conta[k]) out.push({ d: x.d, dia: x.dia, n: x[k] });
  }
  if (k === 'p' || k === 'gk') for (const fa of arr(s.faltas)) out.push({ d: fa.d, dia: fa.dia, falta: true });
  return out;
}
function detTexto(s, kind, f) {
  const it = detItens(s, kind); const k = DET_K[kind];
  if (k === 'p') {
    const p = it.filter((x) => !x.falta).map((x) => fmtDet(x.d, f)), fa = it.filter((x) => x.falta).map((x) => fmtDet(x.d, f));
    return (p.length ? `Presente (${p.length}): ${p.join(', ')}` : 'Sem presença') + (fa.length ? ` | Faltou (${fa.length}): ${fa.join(', ')}` : '');
  }
  if (k === 'gk') {
    const fa = it.filter((x) => x.falta).map((x) => fmtDet(x.d, f));
    return (s.indice !== undefined ? 'Índice: ' + golCalcTxt(V(), s) + ' | ' : '') + (it.filter((x) => !x.falta).map((x) => (x.base ? baseRot(x.base, k, f) : fmtDet(x.d, f)) + ': ' + x.txt).join(' · ') || '—') + (fa.length ? ` | Faltou (${fa.length}): ${fa.join(', ')}` : '');
  }
  return it.map((x) => (x.base ? baseRot(x.base, k, f) : fmtDet(x.d, f)) + ': ' + (x.txt || x.n)).join(' · ') || '—';
}
function detHTML(s, kind, f) {
  const it = detItens(s, kind); const k = DET_K[kind];
  if (!it.length) return '<span class="note">Sem registros por data no período.</span>';
  const chip = (x) => x.base
    ? `<span class="dchip base" title="${esc(x.base.descricao || 'Saldo dos quadros da diretoria, anterior às súmulas')}">${esc(baseRot(x.base, k, f))}<b>${esc(String(x.txt || x.n))}</b></span>`
    : `<button type="button" class="dchip${x.falta ? ' falta' : ''}" data-act="dia" data-id="${esc(x.dia || '')}" data-back="${esc(s.pid)}" title="Abrir a súmula de ${esc(fmtDate(x.d))}">${esc(fmtDet(x.d, f))}${x.n !== undefined ? `<b>${x.n}</b>` : x.txt ? `<b>${esc(x.txt)}</b>` : ''}</button>`;
  if (k === 'p') {
    const p = it.filter((x) => !x.falta), fa = it.filter((x) => x.falta);
    return `<div class="det-line"><span class="det-lbl">Presente · ${p.length}</span>${p.map(chip).join('')}</div>${fa.length ? `<div class="det-line"><span class="det-lbl">Faltou · ${fa.length}</span>${fa.map(chip).join('')}</div>` : ''}`;
  }
  if (k === 'gk') {
    const g = it.filter((x) => !x.falta), fa = it.filter((x) => x.falta);
    return `${s.indice !== undefined ? `<div class="det-line gk-calc"><span class="det-lbl">Índice</span><span>${esc(golCalcTxt(V(), s))}</span></div>` : ''}<div class="det-line"><span class="det-lbl">No gol</span>${g.map(chip).join('') || '<span class="note">—</span>'}</div>${fa.length ? `<div class="det-line"><span class="det-lbl">Faltou · ${fa.length}</span>${fa.map(chip).join('')}</div>` : ''}`;
  }
  return `<div class="det-line">${it.map(chip).join('')}</div>`;
}
function detToggle() { return `<button class="btn btn-sm det-tg" data-act="det-toggle" aria-pressed="${!!S.det}">${icon('cal')}${S.det ? 'Ocultar datas' : 'Detalhar datas'}</button>`; }
const DET_NOTA = '<p class="note det-nota">Cada data abre a súmula do dia. “Quadro até…” é o saldo dos quadros da diretoria, anterior às súmulas. Somando os números das datas com o quadro, chega-se ao total do jogador.</p>';
/* extrato completo de um jogador (perfil): uma linha por data, com o quadro no início e o total no fim */
function racTxt(r) {
  const rot = r.tipo && r.tipo !== 'racha' ? TIPO_TXT[r.tipo] : 'Racha ' + (r.ordem || '');
  const ex = [];
  if (r.g) ex.push(`${r.g} gol${r.g > 1 ? 's' : ''}`);
  if (r.a) ex.push(`${r.a} assist.`);
  if (r.gk) ex.push(`no gol, ${r.gs} sofrido${r.gs === 1 ? '' : 's'}`);
  return `${rot} (${r.nome}) ${r.my}×${r.op} ${RES_TXT[r.res].toLowerCase()}${ex.length ? ', ' + ex.join(', ') : ''}`;
}
function linhaTxt(x) {
  const p = x.rachas.map(racTxt);
  if (x.aDia) p.push(`${x.aDia} assist. anotada${x.aDia > 1 ? 's' : ''} na súmula`);
  const c = [['ca', 'amarelo'], ['cz', 'azul'], ['cv', 'vermelho']].filter(([k]) => x[k]).map(([k, n]) => `${x[k]} cartão ${n}`);
  if (c.length) p.push(c.join(', '));
  if (!x.rachas.length && x.pres) p.unshift('Presente na lista de chegada, sem racha registrado');
  return p.join(' · ');
}
function extratoLinhas(snap, s, f) {
  /* devolve linhas prontas para tela e arquivos; vals entre parênteses = já estão no quadro (não somam de novo) */
  const gk = arr(s.det).some((x) => x.gj) || arr(s.saldoDet).some((b) => num(b.l?.gj));
  const out = [];
  for (const b of arr(s.saldoDet)) {
    const l = b.l || {}; const refs = REF_GRUPOS.filter(([k]) => b.refs?.[k]).map(([k, n]) => `${n.toLowerCase()} até ${fmtDate(b.refs[k])}`);
    out.push({ tipo: 'base', data: 'Quadro da diretoria', sub: refs.join(' · ') || 'Temporada ' + b.temporada, j: num(l.j) || '', v: num(l.v), e: num(l.e), der: num(l.d), g: num(l.g), a: num(l.a), gj: num(l.gj), gs: num(l.gs), ok: { j: true, v: true, g: true, a: true, gk: true } });
  }
  for (const x of arr(s.det)) out.push({ tipo: 'data', d: x.d, dia: x.dia, data: fmtDate(x.d), wd: weekday(x.d), sub: linhaTxt(x), j: x.j, v: x.v, e: x.e, der: x.der, g: x.g, a: x.a, gj: x.gj, gs: x.gs, ok: x.conta });
  out.push({ tipo: 'tot', data: 'Total no período', sub: '', j: s.j, v: s.v, e: s.e, der: s.d, g: s.g, a: s.a, gj: s.gj, gs: s.gs, ok: { j: true, v: true, g: true, a: true, gk: true } });
  return { gk, linhas: out };
}
function extratoHTML(snap, s, f) {
  const { gk, linhas } = extratoLinhas(snap, s, f);
  if (linhas.length <= 1 && !s.j && !s.g && !s.a) return '<p class="note">Nenhum registro no período escolhido.</p>';
  const v = (n, ok) => { const t = n === '' ? '' : String(n); if (t === '') return '<span class="z">—</span>'; if (!ok) return `<span class="fora" title="Já somado no quadro da diretoria">(${t})</span>`; return n === 0 ? '<span class="z">0</span>' : t; };
  const ved = (x) => { const t = `${x.v}-${x.e}-${x.der}`; return x.ok.v ? (x.v + x.e + x.der ? t : '<span class="z">—</span>') : `<span class="fora" title="Já somado no quadro da diretoria">(${t})</span>`; };
  const gkc = (x) => x.gj ? (x.ok.gk ? `${x.gs} <span class="z">em ${x.gj}</span>` : `<span class="fora">(${x.gs} em ${x.gj})</span>`) : '<span class="z">—</span>';
  const temFora = linhas.some((x) => x.tipo === 'data' && Object.values(x.ok).some((o) => !o) && (x.v + x.e + x.der + x.g + x.a));
  return `<div class="tablewrap"><table class="t ext"><thead><tr><th>Data</th><th class="n">Rachas</th><th class="n" title="Vitórias, empates e derrotas">V-E-D</th><th class="n">Gols</th><th class="n">Assist.</th>${gk ? '<th class="n">Gols sofridos</th>' : ''}</tr></thead><tbody>
  ${linhas.map((x) => `<tr class="${x.tipo === 'data' ? 'click' : x.tipo}"${x.tipo === 'data' ? ` data-act="dia" data-id="${esc(x.dia)}" data-back="${esc(s.pid)}" tabindex="0"` : ''}><td><b>${esc(x.data)}</b>${x.wd ? ` <span class="z">${esc(x.wd)}</span>` : ''}${x.sub ? `<span class="sub">${esc(x.sub)}</span>` : ''}</td><td class="n" data-l="Rachas">${v(x.j, x.ok.j)}</td><td class="n" data-l="V-E-D">${ved(x)}</td><td class="n" data-l="Gols">${v(x.g, x.ok.g)}</td><td class="n" data-l="Assist.">${v(x.a, x.ok.a)}</td>${gk ? `<td class="n" data-l="Sofridos">${gkc(x)}</td>` : ''}</tr>`).join('')}
  </tbody></table></div>
  <p class="note">${temFora ? 'Números entre parênteses já estão somados no quadro da diretoria e não contam de novo. ' : ''}Toque numa data para abrir a súmula.${s.faltas && s.faltas.length ? ` Faltou em ${s.faltas.length} dia${s.faltas.length > 1 ? 's' : ''} de jogo: ${s.faltas.map((x) => fmtDet(x.d, f)).join(', ')}.` : ''}</p>`;
}

/* ---------- Rankings ---------- */
function rankingRows(snap, st, kind) {
  const L = rankList(st, kind, snap);
  const jogos = (s) => (s.j > 0 ? s.j : '—');
  const head = {
    gols: ['#', 'Jogador', 'Gols', 'Jogos', 'Média/jogo'],
    assist: ['#', 'Jogador', 'Assist.', 'Jogos', 'Média/jogo'],
    vitorias: ['#', 'Jogador', 'Vitórias', 'Jogos', 'Aproveitamento'],
    goleiros: ['#', 'Goleiro', 'Índice', 'Média', 'Presença', 'Jogos no gol', 'Gols sofridos', 'Sem sofrer gol'],
    presenca: ['#', 'Jogador', 'Presenças', 'Ausências', 'Participação', 'Sequência atual', 'Maior sequência'],
  }[kind];
  /* total por ano: com várias temporadas (ou carreira) e sem recorte de mês/datas, cada ano ganha a sua coluna */
  const f = st.f; const campo = { gols: 'g', assist: 'a', vitorias: 'v', presenca: 'presencas' }[kind];
  const anos = f && campo && multiTemp(f) && !f.month && !f.from && !f.to ? tempsDoFiltro(snap, f) : [];
  const porAno = anos.map((y) => computeStats(snap, { season: y, month: '', from: '', to: '' }).P);
  if (anos.length) head.splice(3, 0, ...anos);
  const rows = L.map((s) => {
    const p = player(snap, s.pid); const sub = p.posicao || (p.ativo === false ? 'Inativo' : '');
    const cells = {
      gols: [s.g, jogos(s), dec(s.mediaG)], assist: [s.a, jogos(s), dec(s.mediaA)], vitorias: [s.v, jogos(s), pct(s.aprov)],
      goleiros: [dec(s.indice, 1), dec(s.mediaGS), pct(s.partPct), s.gj, s.gs, s.sg], presenca: [s.presencas, s.ausencias, pct(s.partPct), s.seqAtual, s.seqMax],
    }[kind];
    if (anos.length) cells.splice(1, 0, ...porAno.map((P) => { const x = P.get(s.pid); return x ? x[campo] : 0; }));
    return { s, p, sub, cells };
  });
  return { head, rows, L, anos };
}
function viewRankings() {
  const snap = V(), f = S.filter, st = computeStats(snap, f, { det: !!S.det }), kind = S.rankTab;
  const { head, rows } = rankingRows(snap, st, kind);
  const empty = {
    gols: 'Nenhum gol no período escolhido.', assist: 'Nenhuma assistência no período escolhido.', vitorias: 'Nenhuma vitória no período escolhido.',
    goleiros: 'Nenhum goleiro com partidas registradas no período. Goleiros entram aqui a partir das súmulas validadas.', presenca: 'Nenhuma partida registrada no período.',
  }[kind];
  const min = snap.config.minJogosGoleiro || 3;
  return `
  <div class="sec-head"><div><h1 class="sec-title">Rankings</h1><p class="sec-sub">${esc(periodLabel(f))} · toque no nome para ver o perfil e o extrato</p></div><div class="row sec-tools">${detToggle()}${exportBtns('ranking')}</div></div>
  <div class="seg rank-tabs" role="group" aria-label="Ranking">${Object.entries(RANKS).map(([k, r]) => `<button data-act="rank-tab" data-k="${k}" aria-pressed="${k === kind}">${r.label}</button>`).join('')}</div>
  ${filterBar('rk')}
  ${rows.length && S.det ? DET_NOTA : ''}
  ${rows.length ? `<div class="tablewrap"><table class="t rktab${S.det ? ' com-det' : ''}"><thead><tr>${head.map((h, i) => `<th class="${i > 1 ? 'n' : ''}">${h}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(({ s, p, sub, cells }) => `<tr class="click ${kind === 'goleiros' && !s.elegivel ? 'dim' : ''}${S.det ? ' has-det' : ''}" data-act="profile" data-id="${esc(s.pid)}" tabindex="0"><td class="rkc">${rkBadge(s.rank)}</td><td>${nameCell(snap, s.pid, sub, resumoCel(head.slice(3).map((h, i) => [h, cells[i + 1]])))}</td>${cells.map((c, i) => `<td class="n">${i === 0 ? `<span class="big">${c}</span>` : c}</td>`).join('')}</tr>${S.det ? `<tr class="det-tr"><td colspan="${head.length}"><div class="det-wrap">${detHTML(s, kind, f)}</div></td></tr>` : ''}`).join('')}
  </tbody></table></div>` : `<div class="empty"><strong>Sem dados</strong>${empty}</div>`}
  ${kind === 'goleiros' ? `<div class="callout gk-crit"><b>Como sai o goleiro menos vazado.</b> O índice vai de 0 a 100 e junta desempenho e presença: <b>${esc(golFormula(snap))}</b>.<br><b>Defesa:</b> quem tem a menor média de gols sofridos por jogo recebe 100; os outros, a menor média dividida pela média dele. <b>Presença:</b> percentual dos dias de racha do período em que o goleiro esteve presente. Assim, quem vai a quase todos os rachas não perde para quem foi poucas vezes e sofreu menos gols. Entram na classificação os goleiros com pelo menos ${min} jogos no gol; abaixo disso aparecem em cinza, sem posição. Os pesos e o mínimo são definidos pela diretoria.</div>` : ''}
  ${kind === 'presenca' ? '<p class="note">Cada súmula (dia de jogo) conta como convocação para os jogadores ativos a partir da data de ingresso. Presença vem da lista de chegada e dos times escalados. Ausências são dias de jogo sem presença; sequência é o número de dias de jogo seguidos com presença.</p>' : ''}
  ${kind === 'vitorias' ? '<p class="note">Aproveitamento = pontos ganhos ÷ pontos disputados (vitória vale 3, empate 1), calculado só sobre partidas com resultado registrado.</p>' : ''}
  ${baselineNote(snap, f, st)}`;
}

/* ---------- Súmulas (dias de jogo) ---------- */
function allDays(snap, f) {
  const ds = filterDays(snap, f).map((s) => ({ ...s, rachas: [] }));
  const byId = new Map(ds.map((d) => [d.id, d]));
  for (const m of filterMatches(snap, f)) {
    let d = (m.dia && byId.get(m.dia)) || ds.find((x) => x.data === m.data);
    if (!d) { d = { id: 'avulso-' + m.data, data: m.data, presentes: [], assist: [], cartoes: [], rachas: [], avulso: true }; ds.push(d); byId.set(d.id, d); }
    d.rachas.push(m);
  }
  return ds.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
}
function dayTotals(snap, d) {
  const g = new Map(), a = new Map();
  for (const m of d.rachas) if (m.tipo !== 'comemorativo') for (const r of arr(m.jogadores)) { if (num(r.g)) g.set(r.pid, (g.get(r.pid) || 0) + num(r.g)); if (num(r.a)) a.set(r.pid, (a.get(r.pid) || 0) + num(r.a)); }
  for (const x of arr(d.assist)) if (x.pid && num(x.n)) a.set(x.pid, (a.get(x.pid) || 0) + num(x.n));
  const fmt = (mp) => [...mp.entries()].sort((x, y) => y[1] - x[1] || pname(snap, x[0]).localeCompare(pname(snap, y[0]), 'pt')).map(([pid, n]) => esc(pname(snap, pid)) + (n > 1 ? ` (${n})` : ''));
  const pres = new Set(arr(d.presentes).filter((p) => !isFilho(p))); for (const m of d.rachas) for (const r of arr(m.jogadores)) if (r.pid && !isFilho(r.pid)) pres.add(r.pid);
  return { gols: fmt(g), assist: fmt(a), presentes: pres.size, contra: d.rachas.reduce((t, m) => t + num(m.contraA) + num(m.contraB), 0) };
}
function dayLine(snap, d) {
  const t = dayTotals(snap, d);
  return (t.gols.length ? '<b>Gols:</b> ' + t.gols.join(', ') : 'Sem autores de gol registrados') + (t.contra ? ` · ${t.contra} gol${t.contra > 1 ? 's' : ''} contra` : '') + (t.assist.length ? ' · <b>Assist.:</b> ' + t.assist.join(', ') : '');
}
function compiladoHTML(snap, f) {
  const st = computeStats(snap, f, { semSaldo: true, det: !!S.det });
  const key = S.comp || 'g';
  const dk = { g: 'gols', a: 'assist', v: 'vitorias', p: 'presenca' }[key];
  const K = { g: ['Gols', (s) => s.g], a: ['Assistências', (s) => s.a], v: ['Vitórias', (s) => s.v], p: ['Presenças', (s) => s.presencas] };
  const rows = [...st.P.values()].filter((s) => pIndex(snap).has(s.pid) && (s.presencas || s.j || s.g || s.a));
  rows.sort((x, y) => K[key][1](y) - K[key][1](x) || y.g - x.g || y.a - x.a || y.v - x.v || pname(snap, x.pid).localeCompare(pname(snap, y.pid), 'pt'));
  dense(rows, (s) => K[key][1](s));
  if (!rows.length) return '<div class="empty"><strong>Nenhuma súmula validada no período</strong>Quando a diretoria validar as súmulas, os números de cada jogador aparecem aqui.</div>';
  return `<div class="row" style="justify-content:space-between"><div class="seg" role="group" aria-label="Ordenar por">${Object.entries(K).map(([k, [l]]) => `<button data-act="comp-key" data-k="${k}" aria-pressed="${k === key}">${l}</button>`).join('')}</div><span class="note">${st.t.sumulas || st.dias.length} súmula${(st.t.sumulas || st.dias.length) === 1 ? '' : 's'} · ${st.t.partidas} rachas · ${st.t.gols} gols</span></div>
  <div class="tablewrap" style="margin-top:10px"><table class="t comp"><thead><tr><th>#</th><th>Jogador</th>${[['p', 'Presenças'], ['', 'Rachas'], ['v', 'V'], ['', 'E'], ['', 'D'], ['g', 'Gols'], ['a', 'Assist.']].map(([k, l]) => `<th class="n${k === key ? ' key' : ''}">${l}</th>`).join('')}</tr></thead><tbody>
  ${rows.map((s) => `<tr class="click${S.det ? ' has-det' : ''}" data-act="profile" data-id="${esc(s.pid)}" tabindex="0"><td class="rkc">${rkBadge(s.rank)}</td><td>${nameCell(snap, s.pid, player(snap, s.pid).posicao, resumoCel([['p', 'Presenças', s.presencas], ['', 'Rachas', s.j], ['v', 'V-E-D', `${s.v}-${s.e}-${s.d}`], ['g', 'Gols', s.g], ['a', 'Assist.', s.a]].filter(([k]) => k !== key).map(([, l, v]) => [l, v])))}</td><td class="n${key === 'p' ? ' key' : ''}">${s.presencas}</td><td class="n">${s.j}</td><td class="n${key === 'v' ? ' key' : ''}">${s.v}</td><td class="n">${s.e}</td><td class="n">${s.d}</td><td class="n${key === 'g' ? ' key' : ''}"><b>${s.g}</b></td><td class="n${key === 'a' ? ' key' : ''}"><b>${s.a}</b></td></tr>${S.det ? `<tr class="det-tr"><td colspan="9"><div class="det-wrap">${detHTML(s, dk, f)}</div></td></tr>` : ''}`).join('')}
  </tbody></table></div>${S.det ? `<p class="note" style="margin-top:8px">As datas mostram ${{ g: 'os gols', a: 'as assistências', v: 'as vitórias', p: 'as presenças e faltas' }[key]} de cada jogador (troque a ordenação acima para ver os outros números). Cada data abre a súmula do dia.</p>` : ''}`;
}
function viewSumulas() {
  const snap = V(), f = S.filter; const days = allDays(snap, f);
  return `
  <div class="sec-head"><div><h1 class="sec-title">Súmulas</h1><p class="sec-sub">${days.length} súmula${days.length === 1 ? '' : 's'} · ${esc(periodLabel(f))}</p></div>${exportBtns('sumulas')}</div>
  ${filterBar('sm')}
  <section class="card"><div class="card-head"><h2 class="h3">Compilado das súmulas</h2>${detToggle()}</div>
    <p class="note" style="margin-bottom:10px">Somente o que está escrito nas súmulas validadas do período. Os rankings oficiais somam também o saldo dos quadros anteriores da diretoria.</p>
    ${compiladoHTML(snap, f)}</section>
  <section class="stack"><h2 class="h3">Dia a dia</h2>
  ${days.length ? `<div class="list">${days.map((d) => { const t = dayTotals(snap, d); return `
    <button class="match-row" data-act="dia" data-id="${esc(d.id)}">
      <span class="mr-date"><span class="mr-day">${fmtDM(d.data)}</span><span class="mr-wd">${esc(weekday(d.data))} · ${d.data.slice(0, 4)}</span><span class="chip" style="align-self:flex-start">${t.presentes} presentes</span></span>
      <span class="stack" style="min-width:0;gap:8px">${d.rachas.map((m, i) => `<span><span class="eyebrow">${m.tipo && m.tipo !== 'racha' ? esc(TIPO_TXT[m.tipo]) + (m.tipo === 'comemorativo' ? ' · não conta' : '') : 'Racha ' + (m.ordem || i + 1)}</span>${scoreHTML(m, 'sm')}</span>`).join('') || '<span class="note">Sem rachas registrados</span>'}<span class="mr-scorers">${dayLine(snap, d)}</span></span>
    </button>`; }).join('')}</div>` : '<div class="empty"><strong>Nenhuma súmula no período</strong>As súmulas aparecem aqui depois que a diretoria confere e valida.</div>'}
  </section>`;
}
function lineupHTML(snap, m, t) {
  const rows = arr(m.jogadores).filter((r) => r.time === t).sort((a, b) => (b.gk ? 1 : 0) - (a.gk ? 1 : 0) || num(b.g) - num(a.g) || pname(snap, a.pid).localeCompare(pname(snap, b.pid), 'pt'));
  const nomeT = t === 'A' ? m.timeA : m.timeB; const contra = num(t === 'A' ? m.contraA : m.contraB);
  if (!rows.length) return `<div class="lineup"><h4>${esc(nomeT)}</h4><p class="note">${externo(m.tipo) && t === 'B' ? 'Adversário' : 'Sem jogadores registrados'}</p></div>`;
  const res = resultFor(m, t); const opp = t === 'A' ? num(m.placarB) : num(m.placarA);
  return `<div class="lineup"><h4>${esc(nomeT)} <span class="chip ${res}">${RES_TXT[res]}</span></h4><ul>${rows.map((r) => {
    const tags = [];
    if (r.gk) tags.push(`<span class="tag gk">GOL</span><span class="tag">sofreu ${r.gs === null || r.gs === undefined ? opp : num(r.gs)}</span>`);
    if (num(r.g)) tags.push(`<span class="tag g">${num(r.g)} gol${num(r.g) > 1 ? 's' : ''}</span>`);
    if (num(r.a)) tags.push(`<span class="tag">${num(r.a)} assist.</span>`);
    for (const c of ['ca', 'cz', 'cv']) for (let i = 0; i < num(r[c]); i++) tags.push(`<span class="cardmark ${c}" title="${CARD_NOMES[c]}"></span>`);
    const p = player(snap, r.pid);
    if (p.filho) return `<li>${avatar(p, 'sm')}<span class="grow"><b>${esc(p.apelido)}</b>${p.pai ? `<span class="sub"> filho do ${esc(pname(snap, p.pai))}</span>` : ''}</span><span class="tags">${tags.join('')}</span></li>`;
    return `<li>${avatar(p, 'sm')}<span class="grow"><button class="link" style="text-decoration:none;color:inherit" data-act="profile" data-id="${esc(r.pid)}"><b>${esc(p.apelido)}</b></button></span><span class="tags">${tags.join('')}</span></li>`;
  }).join('')}${contra ? `<li><span class="grow note">Gol contra a favor</span><span class="tags"><span class="tag g">${contra}</span></span></li>` : ''}</ul></div>`;
}
function dayModal(id, back) {
  const snap = V(); const d = allDays(snap, { season: 'all', month: '', from: '', to: '' }).find((x) => x.id === id); if (!d) return;
  const t = dayTotals(snap, d);
  const pres = arr(d.presentes);
  const asis = new Map(); for (const x of arr(d.assist)) if (x.pid) asis.set(x.pid, (asis.get(x.pid) || 0) + num(x.n));
  openModal(`<div class="modal-head"><div class="grow"><span class="eyebrow" style="color:var(--band-muted)">Súmula · ${esc(weekday(d.data))}</span><h3 class="sec-title" style="font-size:34px">${fmtDate(d.data)}</h3>${d.local ? `<span style="color:var(--band-muted)">${esc(d.local)}</span>` : ''}</div>${back ? `<button class="btn btn-sm back-btn" data-act="profile" data-id="${esc(back)}" title="Voltar ao extrato">← Extrato de ${esc(pname(snap, back))}</button>` : ''}<button class="icon-btn" data-act="close-modal" aria-label="Fechar">×</button></div>
  <div class="modal-body">
    ${arr(d.imgs).length ? `<div><h4 class="eyebrow" style="margin-bottom:6px">Súmula digitalizada</h4><div class="sumula-imgs">${arr(d.imgs).map((a, i) => blobURL(a) ? `<button class="thumb" style="aspect-ratio:auto;width:auto" data-act="zoom-src" data-src="${esc(blobURL(a))}"><img src="${esc(blobURL(a))}" alt="Súmula, página ${i + 1}" data-fallback loading="lazy"></button>` : `<span class="note">A foto desta súmula está no portal ao vivo.</span>`).join('')}</div></div>` : ''}
    ${d.rachas.map((m, i) => `<section class="stack"><span class="eyebrow">${m.tipo && m.tipo !== 'racha' ? esc(TIPO_TXT[m.tipo]) : 'Racha ' + (m.ordem || i + 1)}${m.hora ? ' · ' + esc(m.hora) : ''}${m.tipo === 'comemorativo' ? ' · com os filhos, não conta nos rankings' : ''}</span>${scoreHTML(m)}<div class="lineups">${lineupHTML(snap, m, 'A')}${lineupHTML(snap, m, 'B')}</div></section>`).join('')}
    <div class="grid2">
      <div class="card"><h4 class="eyebrow" style="margin-bottom:8px">Assistências do dia</h4>${asis.size ? `<div class="chips">${[...asis.entries()].sort((a, b) => b[1] - a[1]).map(([pid, n]) => `<span class="chip brand">${esc(pname(snap, pid))} · ${n}</span>`).join('')}</div>` : '<p class="note">Nenhuma assistência anotada.</p>'}</div>
      <div class="card"><h4 class="eyebrow" style="margin-bottom:8px">Cartões</h4>${arr(d.cartoes).length ? `<div class="chips">${d.cartoes.map((c) => `<span class="chip"><span class="cardmark ${esc(c.c)}"></span> ${esc(pname(snap, c.pid))}</span>`).join('')}</div>` : '<p class="note">Nenhum cartão.</p>'}</div>
    </div>
    ${pres.length ? `<div><h4 class="eyebrow" style="margin-bottom:8px">Presença por ordem de chegada · ${pres.length} atletas (${t.presentes} contando os goleiros e quem entrou depois)</h4><div class="chips">${pres.map((pid, i) => `<span class="chip"><b class="num">${String(i + 1).padStart(2, '0')}</b> ${esc(pname(snap, pid))}</span>`).join('')}</div></div>` : ''}
    ${arr(d.filhos).length ? `<div><h4 class="eyebrow" style="margin-bottom:8px">Filhos dos jogadores presentes · ${d.filhos.length}</h4><div class="chips">${d.filhos.map((fid) => `<span class="chip">${esc(filhoTxt(snap, fid))}</span>`).join('')}</div></div>` : ''}
    ${d.obs ? `<div class="callout"><b>Observações:</b> ${esc(d.obs)}</div>` : ''}
  </div>`, { wide: true });
}
function matchModal(id) {
  const snap = V(); const m = snap.partidas.find((x) => x.id === id); if (!m) return;
  const d = allDays(snap, { season: 'all', month: '', from: '', to: '' }).find((x) => x.rachas.some((r) => r.id === id));
  openModal(`<div class="modal-head"><div class="grow"><span class="eyebrow" style="color:var(--band-muted)">${m.tipo && m.tipo !== 'racha' ? esc(TIPO_TXT[m.tipo]) : 'Racha ' + (m.ordem || 1)} · ${esc(weekday(m.data))}, ${fmtDate(m.data)}</span><h3 class="h3">${esc(m.local || 'Barra Nova')}</h3></div><button class="icon-btn" data-act="close-modal" aria-label="Fechar">×</button></div>
    <div class="modal-body">${scoreHTML(m)}<div class="lineups">${lineupHTML(snap, m, 'A')}${lineupHTML(snap, m, 'B')}</div>
    ${d ? `<button class="btn" data-act="dia" data-id="${esc(d.id)}">Ver a súmula completa do dia</button>` : ''}</div>`, { wide: true });
}

/* ---------- Jogadores ---------- */
function viewJogadores() {
  const snap = V(), st = computeStats(snap, S.filter); const ps = jogFiltered(snap);
  return `
  <div class="sec-head"><div><h1 class="sec-title">Jogadores</h1><p class="sec-sub">${snap.jogadores.filter((p) => p.ativo !== false).length} ativos · números de ${esc(periodLabel(S.filter))}</p></div></div>
  <div class="row"><label class="field grow" style="max-width:340px"><span>Buscar</span><input type="search" id="jog-q" data-q="jog" value="${esc(S.jog.q)}" placeholder="Nome ou apelido"></label>
  <div class="seg" role="group" aria-label="Situação">${[['ativos', 'Ativos'], ['inativos', 'Inativos'], ['todos', 'Todos']].map(([k, l]) => `<button data-act="jog-sit" data-k="${k}" aria-pressed="${S.jog.sit === k}">${l}</button>`).join('')}</div>
  <div class="row jog-temp">${tempSelect(snap, S.filter, 'jog-season')}</div></div>
  <div id="jog-grid">${jogGrid(snap, st, ps)}</div>`;
}
function jogGrid(snap, st, ps) {
  if (!ps.length) return '<div class="empty"><strong>Nenhum jogador encontrado</strong>Ajuste a busca ou a situação.</div>';
  return `<div class="pgrid">${ps.map((p) => { const s = st.P.get(p.id) || {}; return `<button class="pcard" data-act="profile" data-id="${esc(p.id)}"><span class="pcard-top">${avatar(p, 'lg')}<span style="min-width:0"><span class="pcard-name">${esc(p.apelido)}</span><span class="note" style="display:block">${esc([p.posicao, p.ativo === false ? 'Inativo' : ''].filter(Boolean).join(' · ') || 'Associado')}</span>${p.camisa ? `<span class="shirt">${esc(p.camisa)}</span>` : ''}</span></span>
    <span class="pcard-stats"><div><b>${s.j || '—'}</b><span>JOGOS</span></div><div><b>${s.g || 0}</b><span>GOLS</span></div><div><b>${s.a || 0}</b><span>ASSIST.</span></div><div><b>${s.v || 0}</b><span>VITÓRIAS</span></div></span></button>`; }).join('')}</div>`;
}
function profileModal(pid) {
  const snap = V(); const p = player(snap, pid); const f = S.filter;
  const cur = computeStats(snap, f, { det: true }).P.get(pid) || {};
  const ys = seasonsOf(snap);
  const porTemp = ys.map((y) => [y, computeStats(snap, { season: y, month: '', from: '', to: '' }).P.get(pid)]).filter(([, s]) => s && (s.j || s.v || s.g || s.a || s.presencas));
  openModal(`<div class="modal-head">${avatar(p, 'xl')}<div class="grow" style="min-width:0"><span class="eyebrow" style="color:var(--band-muted)">${esc([p.posicao, p.camisa ? 'Camisa ' + p.camisa : '', p.ativo === false ? 'Inativo' : 'Ativo'].filter(Boolean).join(' · '))}</span><h3 class="sec-title" style="font-size:36px">${esc(p.apelido)}</h3>${p.nome ? `<span style="color:var(--band-muted)">${esc(p.nome)}</span>` : ''}${p.ingresso ? `<span style="color:var(--band-muted);display:block;font-size:13px">No clube desde ${fmtDate(p.ingresso)}</span>` : ''}</div><button class="icon-btn" data-act="close-modal" aria-label="Fechar">×</button></div>
  <div class="modal-body">
    <div><p class="eyebrow" style="margin-bottom:6px">${esc(periodLabel(f))}</p><div class="mstats">
      <div class="mstat"><b>${cur.j || 0}</b><span>Jogos</span></div><div class="mstat"><b>${cur.g || 0}</b><span>Gols</span></div><div class="mstat"><b>${cur.a || 0}</b><span>Assistências</span></div>
      <div class="mstat"><b>${cur.v || 0}</b><span>Vitórias</span></div><div class="mstat"><b>${cur.e || 0}</b><span>Empates</span></div><div class="mstat"><b>${cur.d || 0}</b><span>Derrotas</span></div>
    </div>${cur.gj ? `<p class="note" style="margin-top:8px">No gol: ${cur.gj} jogos, ${cur.gs} gols sofridos (média ${dec(cur.mediaGS)}), ${cur.sg} sem sofrer gol.</p>` : ''}
    ${cur.temBase ? '<p class="note" style="margin-top:6px">Inclui o saldo importado dos quadros da diretoria.</p>' : ''}</div>
    ${porTemp.length ? `<div><h4 class="eyebrow" style="margin-bottom:6px">Desempenho por temporada</h4><div class="tablewrap"><table class="t ext temp"><thead><tr><th>Temporada</th><th class="n">J</th><th class="n">V</th><th class="n">E</th><th class="n">D</th><th class="n">Gols</th><th class="n">Assist.</th><th class="n">Aprov.</th></tr></thead><tbody>${porTemp.map(([y, s]) => `<tr><td><b>${y}</b></td><td class="n" data-l="Jogos">${s.j || '—'}</td><td class="n" data-l="V">${s.v}</td><td class="n" data-l="E">${s.e}</td><td class="n" data-l="D">${s.d}</td><td class="n" data-l="Gols">${s.g}</td><td class="n" data-l="Assist.">${s.a}</td><td class="n" data-l="Aprov.">${pct(s.aprov)}</td></tr>`).join('')}${porTemp.length > 1 ? (() => { const c = computeStats(snap, { season: 'all', month: '', from: '', to: '' }).P.get(pid) || {}; return `<tr class="tot"><td><b>Carreira</b></td><td class="n" data-l="Jogos">${c.j || '—'}</td><td class="n" data-l="V">${c.v}</td><td class="n" data-l="E">${c.e}</td><td class="n" data-l="D">${c.d}</td><td class="n" data-l="Gols">${c.g}</td><td class="n" data-l="Assist.">${c.a}</td><td class="n" data-l="Aprov.">${pct(c.aprov)}</td></tr>`; })() : ''}</tbody></table></div></div>` : ''}
    <div class="stack" style="gap:8px"><div class="row" style="justify-content:space-between;align-items:center"><h4 class="eyebrow">Extrato por data · ${esc(periodLabel(f))}</h4>${exportBtns('extrato', pid)}</div>${extratoHTML(snap, cur, f)}</div>
  </div>`, { wide: true });
}

/* ---------- Galeria ---------- */
function viewGaleria() {
  const snap = V(); let al = [...snap.albuns].sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  if (S.gal.cat) al = al.filter((a) => a.categoria === S.gal.cat);
  return `
  <div class="sec-head"><div><h1 class="sec-title">Galeria</h1><p class="sec-sub">Jogos, confraternizações, premiações e a história do clube</p></div></div>
  <div class="chips">${['', ...CATS_GALERIA].map((c) => `<button class="chip" data-act="gal-cat" data-k="${esc(c)}" aria-pressed="${S.gal.cat === c}">${c || 'Todos os álbuns'}</button>`).join('')}</div>
  ${al.length ? `<div class="albums">${al.map((a) => `<button class="album" data-act="album" data-id="${esc(a.id)}"><span class="album-cover" style="background-image:url('${esc(arr(a.fotos)[0]?.thumb || '')}')"></span><span class="album-txt"><b>${esc(a.titulo)}</b><span class="note">${fmtDate(a.data)} · ${esc(a.categoria || '')} · ${arr(a.fotos).length} foto${arr(a.fotos).length === 1 ? '' : 's'}</span></span></button>`).join('')}</div>` : '<div class="empty"><strong>Nenhum álbum publicado</strong>A diretoria publica fotos de jogos, eventos e premiações por aqui.</div>'}`;
}
function albumModal(id) {
  const a = V().albuns.find((x) => x.id === id); if (!a) return;
  openModal(`<div class="modal-head"><div class="grow"><span class="eyebrow" style="color:var(--band-muted)">${esc(a.categoria || '')} · ${fmtDate(a.data)}</span><h3 class="h3">${esc(a.titulo)}</h3></div><button class="icon-btn" data-act="close-modal" aria-label="Fechar">×</button></div>
  <div class="modal-body">${a.descricao ? `<p>${esc(a.descricao)}</p>` : ''}<div class="thumbs">${arr(a.fotos).map((ft, i) => `<button class="thumb" data-act="lightbox" data-album="${esc(a.id)}" data-i="${i}"><img src="${esc(ft.thumb)}" alt="${esc(ft.legenda || a.titulo)}" loading="lazy"></button>`).join('')}</div></div>`, { wide: true });
}
function lightbox(albumId, i) {
  const a = V().albuns.find((x) => x.id === albumId); if (!a) return; const fotos = arr(a.fotos); if (!fotos.length) return;
  i = (i + fotos.length) % fotos.length; const ft = fotos[i];
  closeLightbox();
  const el = document.createElement('div'); el.className = 'lightbox'; el.id = 'lightbox'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Foto ampliada');
  el.innerHTML = `<img src="${ft.asset && blobURL(ft.asset) ? esc(blobURL(ft.asset)) : esc(ft.thumb)}" data-thumb="${esc(ft.thumb)}" alt="${esc(ft.legenda || a.titulo)}"><p class="cap">${esc(ft.legenda || a.titulo)} · ${i + 1} de ${fotos.length}</p><div class="lb-bar"><button class="btn" data-act="lb-nav" data-album="${esc(albumId)}" data-i="${i - 1}">Anterior</button><button class="btn" data-act="lb-close">Fechar</button><button class="btn" data-act="lb-nav" data-album="${esc(albumId)}" data-i="${i + 1}">Próxima</button></div>`;
  document.body.appendChild(el);
}
function zoomImage(src) {
  closeLightbox();
  const el = document.createElement('div'); el.className = 'lightbox'; el.id = 'lightbox';
  el.innerHTML = `<div class="lb-bar"><button class="btn" data-act="lb-zoom">Ampliar / reduzir</button><button class="btn" data-act="lb-close">Fechar</button></div><img src="${esc(src)}" alt="Súmula ampliada">`;
  document.body.appendChild(el);
}
function closeLightbox() { $('#lightbox')?.remove(); }

/* ---------- Estatuto ---------- */
function viewEstatuto() {
  const e = V().estatuto;
  if (!e || !arr(e.blocos).length) return '<div class="sec-head"><h1 class="sec-title">Estatuto</h1></div><div class="empty"><strong>Estatuto ainda não publicado</strong>O presidente publica a versão vigente por aqui.</div>';
  const caps = e.blocos.map((b, i) => ({ b, i })).filter((x) => x.b.t === 'cap');
  return `
  <div class="sec-head"><div><h1 class="sec-title">Estatuto do clube</h1><p class="sec-sub">Estatuto da Associação Senadinho Futebol Clube</p></div>
    <div class="row">${e.pdf ? `<button class="btn btn-primary" data-act="est-pdf">${icon('download')}Baixar PDF</button>` : ''}</div></div>
  <section class="card"><div class="row" style="gap:16px">
    <div><span class="eyebrow">Versão vigente</span><div><b>${esc(e.versao || '—')}</b></div></div>
    <div><span class="eyebrow">Aprovado em</span><div><b>${fmtDate(e.aprovadoEm)}</b></div></div>
    <div><span class="eyebrow">Última atualização</span><div><b>${fmtDate(e.atualizadoEm)}</b></div></div>
    ${arr(e.historico).length ? `<div class="grow"><span class="eyebrow">Versões anteriores</span><div class="row" style="gap:6px">${e.historico.map((h) => `<span class="chip" title="${esc(h.obs || '')}">${esc(h.versao)} · ${fmtDate(h.data)}</span>`).join('')}</div></div>` : ''}
  </div></section>
  <section><h2 class="h3" style="margin-bottom:10px">Regras do jogo em resumo</h2><div class="rules">
    <div class="rule"><b>6h30</b><span>Início do jogo, sempre que houver jogadores suficientes (o texto de 2004 fala em 7h)</span><small>Art. 34 e prática atual</small></div>
    <div class="rule"><b>8 × 8</b><span>Jogadores por time, goleiro incluído; pode mudar conforme o campo</span><small>Art. 37</small></div>
    <div class="rule"><b>10 min</b><span>Intervalo máximo entre os tempos</span><small>Art. 35</small></div>
    <div class="rule"><b>Ordem de chegada</b><span>Define a escalação dos times e as substituições</span><small>Arts. 38 e 39</small></div>
    <div class="rule"><b><span class="cardmark cz"></span> 3 min</b><span>Cartão azul tira o atleta do jogo por 3 minutos; segundo amarelo vira azul</span><small>Arts. 48 e 49</small></div>
    <div class="rule"><b><span class="cardmark cv"></span> Suspensão</b><span>Expulso fica fora da próxima partida e paga multa</span><small>Art. 50</small></div>
    <div class="rule"><b>35 anos</b><span>Idade mínima para admissão de novos sócios; máximo de 40 sócios</span><small>Art. 19</small></div>
    <div class="rule"><b>2 meses</b><span>Ausência dos jogos sem avisar a diretoria é causa de exclusão</span><small>Art. 33</small></div>
  </div></section>
  <div class="est-layout">
    <nav class="toc" aria-label="Capítulos">${caps.map(({ b, i }) => `<button class="cap" data-act="est-go" data-i="${i}">${esc(b.n)}</button><button data-act="est-go" data-i="${i}">${esc(titleCase(b.titulo))}</button>`).join('')}</nav>
    <div class="stack" style="min-width:0">
      <label class="field" style="max-width:420px"><span>Buscar no estatuto</span><input type="search" id="est-q" data-q="est" value="${esc(S.est.q)}" placeholder="Ex.: cartão azul, mensalidade, exclusão"></label>
      <div id="est-list" class="est-doc">${estList(e)}</div>
    </div>
  </div>`;
}
function hl(text, q) { const t = esc(text); if (!q) return t; const words = q.split(' ').filter((w) => w.length > 2); if (!words.length) return t; const src = norm(text); let out = ''; let i = 0; const raw = String(text); const marks = []; for (const w of words) { let k = src.indexOf(w); while (k >= 0) { marks.push([k, k + w.length]); k = src.indexOf(w, k + 1); } } if (!marks.length) return t; marks.sort((a, b) => a[0] - b[0]); for (const [s, e] of marks) { if (s < i) continue; out += esc(raw.slice(i, s)) + '<mark>' + esc(raw.slice(s, e)) + '</mark>'; i = e; } return out + esc(raw.slice(i)); }
function estList(e) {
  const q = norm(S.est.q); const blocos = arr(e.blocos);
  if (!q) return blocos.map((b, i) => estBlock(b, i, '')).join('');
  const hits = blocos.map((b, i) => ({ b, i })).filter(({ b }) => b.t === 'art' && norm(b.n + ' ' + b.texto + ' ' + arr(b.itens).join(' ')).includes(q.split(' ').filter((w) => w.length > 2)[0] || q));
  const strict = hits.filter(({ b }) => q.split(' ').filter((w) => w.length > 2).every((w) => norm(b.n + ' ' + b.texto + ' ' + arr(b.itens).join(' ')).includes(w)));
  if (!strict.length) return '<div class="empty"><strong>Nada encontrado</strong>Tente outra palavra, como “mensalidade”, “goleiro” ou “suspensão”.</div>';
  return `<p class="note">${strict.length} artigo${strict.length > 1 ? 's' : ''} com “${esc(S.est.q)}”</p>` + strict.map(({ b, i }) => estBlock(b, i, q)).join('');
}
function estBlock(b, i, q) {
  if (b.t === 'cap') return `<h2 class="est-cap" id="est-${i}"><span>${esc(b.n)}</span>${esc(b.titulo)}</h2>`;
  if (b.t === 'sec') return `<h3 class="est-sec" id="est-${i}">${esc(b.n)} · ${esc(b.titulo)}</h3>`;
  if (b.t === 'fim') return `<p class="note" id="est-${i}" style="margin-top:12px">${esc(b.texto)}</p>`;
  return `<article class="art" id="est-${i}"><b class="an">${esc(b.n)}</b>${hl(b.texto, q)}${arr(b.itens).length ? `<ul>${b.itens.map((it) => `<li>${hl(it, q)}</li>`).join('')}</ul>` : ''}</article>`;
}

/* ---------- Financeiro ---------- */
function crc16(s) { let crc = 0xFFFF; for (let i = 0; i < s.length; i++) { crc ^= s.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) { crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1); crc &= 0xFFFF; } } return crc.toString(16).toUpperCase().padStart(4, '0'); }
function pixKey(pix) {
  const k = str(pix.chave); const t = pix.tipo;
  if (t === 'cpf' || t === 'cnpj') return k.replace(/\D/g, '');
  if (t === 'telefone') { const d = k.replace(/\D/g, ''); return k.trim().startsWith('+') ? '+' + d : '+55' + d.replace(/^55(?=\d{10,11}$)/, ''); }
  if (t === 'email') return k.toLowerCase();
  return k;
}
function pixShow(pix) {
  const k = str(pix.chave);
  if (pix.tipo === 'telefone') { const d = k.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; }
  if (pix.tipo === 'cpf') { const d = k.replace(/\D/g, ''); if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`; }
  return k;
}
function pixCopyKey(pix) { return pix.tipo === 'telefone' ? str(pix.chave).replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '') : pixKey(pix); }
function pixPayload(pix) {
  const f = (id, v) => id + String(v.length).padStart(2, '0') + v;
  const clean = (s, n) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 .-]/g, '').toUpperCase().trim().slice(0, n);
  let p = f('00', '01') + f('26', f('00', 'br.gov.bcb.pix') + f('01', pixKey(pix)));
  p += f('52', '0000') + f('53', '986');
  if (num(pix.valor) > 0) p += f('54', num(pix.valor).toFixed(2));
  p += f('58', 'BR') + f('59', clean(pix.favorecido, 25) || 'SENADINHO FC') + f('60', clean(pix.cidade, 15) || 'MARECHAL DEODOR') + f('62', f('05', '***')) + '6304';
  return p + crc16(p);
}
async function fillQR() {
  const el = $('#pix-qr'); if (!el || el.dataset.done) return; el.dataset.done = '1';
  try {
    await loadScript(LIB.qr);
    const qr = window.qrcode(0, 'M'); qr.addData(el.dataset.payload); qr.make();
    const n = qr.getModuleCount(); let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    el.innerHTML = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR Code do Pix"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#ffffff"/><path d="${d}" fill="#000000"/></svg>`;
  } catch { el.innerHTML = '<span class="small" style="color:#333;text-align:center">QR Code indisponível aqui. Use o código copia e cola.</span>'; }
}
function pixCard(pix, admin) {
  if (!pix || !str(pix.chave)) return `<section class="card"><div class="card-head"><h2 class="h3">Pagamento por Pix</h2></div><div class="empty"><strong>Chave Pix ainda não cadastrada</strong>${admin ? 'Cadastre em Diretoria › Financeiro.' : 'A diretoria publica aqui a chave oficial para mensalidades e contribuições.'}</div></section>`;
  const payload = pixPayload(pix);
  const tipoTxt = { cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', telefone: 'Telefone', aleatoria: 'Chave aleatória' }[pix.tipo] || 'Chave';
  return `<section class="card"><div class="card-head"><h2 class="h3">Pagamento por Pix</h2>${num(pix.valor) > 0 ? `<span class="chip brand">Contribuição: ${brl(pix.valor)}</span>` : ''}</div>
    <div class="pix"><div class="qr" id="pix-qr" data-payload="${esc(payload)}"><span class="small" style="color:#333">Gerando QR Code…</span></div>
    <div class="stack" style="min-width:0">
      <div><span class="eyebrow">Chave Pix · ${tipoTxt}</span><div class="pixkey" id="pix-key">${esc(pixShow(pix))}</div></div>
      <div class="row"><button class="btn btn-primary" data-act="copy" data-text="${esc(pixCopyKey(pix))}" data-target="pix-key">${icon('copy')}Copiar chave</button><button class="btn" data-act="copy" data-text="${esc(payload)}" data-target="pix-payload">${icon('copy')}Copiar Pix copia e cola</button></div>
      <details><summary class="small muted">Ver o código copia e cola</summary><div class="pixkey small" id="pix-payload">${esc(payload)}</div></details>
      <div class="row" style="gap:24px"><p><span class="eyebrow">Favorecido</span><br><b>${esc(pix.favorecido || '—')}</b></p>${pix.banco ? `<p><span class="eyebrow">Banco</span><br><b>${esc(pix.banco)}</b></p>` : ''}</div>
      ${pix.vencimento ? `<p><span class="eyebrow">Prazo</span><br>${esc(pix.vencimento)}</p>` : ''}
      ${pix.instrucoes ? `<p class="note" style="white-space:pre-line">${esc(pix.instrucoes)}</p>` : ''}
    </div></div></section>`;
}
function semLabel(k) { const [y, s] = String(k).split('-'); return `${s}º semestre de ${y}`; }
function semKey(d) { return d.slice(0, 4) + '-' + (+d.slice(5, 7) <= 6 ? 1 : 2); }
function finMonthChart(sem) {
  const [y, s] = sem.id.split('-'); const months = s === '1' ? [1, 2, 3, 4, 5, 6] : [7, 8, 9, 10, 11, 12];
  const rec = months.map((m) => sem.lancamentos.filter((l) => +l.data.slice(5, 7) === m && l.tipo === 'receita').reduce((t, l) => t + num(l.valor), 0));
  const des = months.map((m) => sem.lancamentos.filter((l) => +l.data.slice(5, 7) === m && l.tipo === 'despesa').reduce((t, l) => t + num(l.valor), 0));
  return barChart({ cats: months.map((m) => MESES[m - 1].slice(0, 3)), series: [{ name: 'Receitas', cls: 'c1', vals: rec }, { name: 'Despesas', cls: 'c2', vals: des }], tips: months.map((m, i) => `${MESES[m - 1]} de ${y}\nReceitas: ${brl(rec[i])}\nDespesas: ${brl(des[i])}`), fmt: (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR'), label: 'Receitas e despesas por mês' });
}
function semDetail(sem, admin) {
  const cats = {};
  for (const l of sem.lancamentos) { const k = l.tipo + '|' + (l.categoria || 'Outros'); cats[k] = (cats[k] || 0) + num(l.valor); }
  const catRows = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  return `<div class="fin-tiles">
      <div class="ftile"><span>Saldo inicial</span><b>${brl(sem.saldoInicial)}</b></div>
      <div class="ftile"><span>Receitas</span><b class="pos">${brl(sem.receitas)}</b></div>
      <div class="ftile"><span>Despesas</span><b class="neg">${brl(sem.despesas)}</b></div>
      <div class="ftile"><span>Saldo final</span><b class="${sem.saldoFinal < 0 ? 'neg' : ''}">${brl(sem.saldoFinal)}</b></div>
    </div>
    ${sem.obs ? `<div class="callout">${esc(sem.obs)}</div>` : ''}
    <div class="card">${finMonthChart(sem)}</div>
    ${catRows.length ? `<div><h3 class="eyebrow" style="margin-bottom:6px">Demonstrativo por categoria</h3><div class="tablewrap"><table class="t"><thead><tr><th>Tipo</th><th>Categoria</th><th class="n">Total</th></tr></thead><tbody>${catRows.map(([k, v]) => { const [t, c] = k.split('|'); return `<tr><td><span class="chip ${t === 'receita' ? 'v' : 'd'}">${t === 'receita' ? 'Receita' : 'Despesa'}</span></td><td>${esc(c)}</td><td class="n">${brl(v)}</td></tr>`; }).join('')}</tbody></table></div></div>` : ''}
    <div><h3 class="eyebrow" style="margin-bottom:6px">Movimentações</h3>${sem.lancamentos.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="n">Valor</th>${admin ? '' : '<th>Comprovante</th>'}</tr></thead><tbody>${sem.lancamentos.map((l) => `<tr><td class="num">${fmtDate(l.data)}</td><td>${esc(l.descricao)}</td><td>${esc(l.categoria || '')}</td><td class="n ${l.tipo === 'receita' ? 'pos' : 'neg'}">${l.tipo === 'receita' ? '+' : '−'} ${brl(l.valor)}</td>${admin ? '' : `<td>${l.comprovante ? `<button class="link" data-act="zoom-src" data-src="/_blob/${esc(l.comprovante)}">Ver</button>` : '<span class="muted">—</span>'}</td>`}</tr>`).join('')}</tbody></table></div>` : '<p class="note">Nenhuma movimentação neste semestre.</p>'}</div>`;
}
function viewFinanceiro() {
  const fin = V().financeiro; const sems = [...arr(fin.semestres)].sort((a, b) => b.id.localeCompare(a.id));
  if (!S.fin.sem || !sems.find((s) => s.id === S.fin.sem)) S.fin.sem = sems[0]?.id || null;
  const sem = sems.find((s) => s.id === S.fin.sem);
  const asc = [...sems].reverse();
  return `
  <div class="sec-head"><div><h1 class="sec-title">Financeiro</h1><p class="sec-sub">Pix oficial do racha e prestação de contas semestral</p></div>${sem ? exportBtns('financeiro') : ''}</div>
  ${pixCard(fin.pix, false)}
  <section class="stack"><div class="card-head" style="margin:0"><h2 class="h3">Prestação de contas</h2>${sems.length ? `<div class="chips">${sems.map((s) => `<button class="chip" data-act="fin-sem" data-k="${esc(s.id)}" aria-pressed="${s.id === S.fin.sem}">${semLabel(s.id)}</button>`).join('')}</div>` : ''}</div>
  ${sem ? `<p class="note">Publicado em ${fmtDateTime(sem.publicadoEm)} pelo presidente e pelo tesoureiro.</p>${semDetail(sem, false)}` : '<div class="empty"><strong>Nenhum demonstrativo publicado</strong>Os demonstrativos do 1º e do 2º semestre aparecem aqui quando o tesoureiro publica.</div>'}
  ${asc.length >= 2 ? `<div class="card"><div class="card-head"><h3 class="h3">Comparação entre semestres</h3></div>${barChart({ cats: asc.map((s) => s.id.replace('-', '/')), series: [{ name: 'Receitas', cls: 'c1', vals: asc.map((s) => s.receitas) }, { name: 'Despesas', cls: 'c2', vals: asc.map((s) => s.despesas) }], tips: asc.map((s) => `${semLabel(s.id)}\nReceitas: ${brl(s.receitas)}\nDespesas: ${brl(s.despesas)}\nSaldo final: ${brl(s.saldoFinal)}`), fmt: (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR'), label: 'Receitas e despesas por semestre' })}
    <div class="tablewrap" style="margin-top:12px"><table class="t"><thead><tr><th>Semestre</th><th class="n">Saldo inicial</th><th class="n">Receitas</th><th class="n">Despesas</th><th class="n">Saldo final</th></tr></thead><tbody>${asc.map((s) => `<tr><td>${semLabel(s.id)}</td><td class="n">${brl(s.saldoInicial)}</td><td class="n pos">${brl(s.receitas)}</td><td class="n neg">${brl(s.despesas)}</td><td class="n"><b>${brl(s.saldoFinal)}</b></td></tr>`).join('')}</tbody></table></div></div>` : ''}
  </section>`;
}

/* ---------- gráfico de barras (SVG, tokens do tema) ---------- */
function niceStep(range) { const raw = range / 4; const p = Math.pow(10, Math.floor(Math.log10(raw || 1))); const n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function barChart({ cats, series, tips = [], fmt = (v) => String(Math.round(v)), label = '' }) {
  const W = 640, H = 230, pl = 58, pr = 8, pt = 12, pb = 28;
  const vals = series.flatMap((s) => s.vals);
  let max = Math.max(0, ...vals), min = Math.min(0, ...vals); if (max === min) max = min + 1;
  const step = niceStep(max - min); max = Math.ceil(max / step) * step; min = Math.floor(min / step) * step;
  const y = (v) => pt + (max - v) / (max - min) * (H - pt - pb);
  const cw = (W - pl - pr) / cats.length; const gw = Math.min(64, cw * 0.72); const gap = 2; const bw = (gw - gap * (series.length - 1)) / series.length;
  let g = '';
  for (let v = min; v <= max + 1e-9; v += step) g += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ax" x="${pl - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${esc(fmt(v))}</text>`;
  const every = Math.ceil(cats.length / 12);
  let bars = '', hits = '', labels = '';
  cats.forEach((c, i) => {
    const x0 = pl + i * cw + (cw - gw) / 2;
    series.forEach((s, k) => {
      const v = s.vals[i] || 0; if (!v) return;
      const x = x0 + k * (bw + gap), y0 = y(0), y1 = y(v), h = Math.abs(y0 - y1), r = Math.min(4, h, bw / 2);
      const top = Math.min(y0, y1);
      bars += v > 0
        ? `<path class="${s.cls}" d="M${x.toFixed(1)} ${y0.toFixed(1)}V${(top + r).toFixed(1)}Q${x.toFixed(1)} ${top.toFixed(1)} ${(x + r).toFixed(1)} ${top.toFixed(1)}H${(x + bw - r).toFixed(1)}Q${(x + bw).toFixed(1)} ${top.toFixed(1)} ${(x + bw).toFixed(1)} ${(top + r).toFixed(1)}V${y0.toFixed(1)}Z"/>`
        : `<path class="${s.cls}" d="M${x.toFixed(1)} ${y0.toFixed(1)}V${(y1 - r).toFixed(1)}Q${x.toFixed(1)} ${y1.toFixed(1)} ${(x + r).toFixed(1)} ${y1.toFixed(1)}H${(x + bw - r).toFixed(1)}Q${(x + bw).toFixed(1)} ${y1.toFixed(1)} ${(x + bw).toFixed(1)} ${(y1 - r).toFixed(1)}V${y0.toFixed(1)}Z"/>`;
    });
    hits += `<rect class="hit" x="${(pl + i * cw).toFixed(1)}" y="${pt}" width="${cw.toFixed(1)}" height="${H - pt - pb}" data-tip="${esc(tips[i] || c)}"/>`;
    if (i % every === 0) labels += `<text class="ax" x="${(pl + i * cw + cw / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${esc(c)}</text>`;
  });
  const legend = series.length > 1 ? `<div class="legend">${series.map((s) => `<span><i class="${s.cls}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `<figure class="chart">${legend}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}"><g>${g}</g><line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" style="stroke:var(--line-2)"/>${bars}${labels}${hits}</svg></figure>`;
}
/* ====================== DIRETORIA: dados, publicação e auditoria ====================== */
const COLS = ['players', 'filhos', 'matches', 'dias', 'baselines', 'sumulas', 'albums', 'photos', 'news', 'fin_lanc', 'fin_sem', 'config', 'sorteio', 'sorteios'];
function lp(pid) { const f = S.L.filhos?.[pid]; return S.L.players?.[pid]?.apelido || (f ? `${f.nome} (filho${f.pai && S.L.players?.[f.pai] ? ' do ' + S.L.players[f.pai].apelido : ''})` : isFilho(pid) ? 'filho removido' : 'jogador removido'); }
function filhosList() { return Object.entries(S.L.filhos || {}).filter(([, f]) => f && f.ativo !== false).map(([id, f]) => ({ id, nome: str(f.nome), pai: f.pai || '' })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')); }
function livePlayersList() { return Object.entries(S.L.players || {}).map(([id, p]) => ({ id, apelido: p.apelido || '', nome: p.nome || '', aliases: arr(p.aliases), ativo: p.ativo !== false, posicao: p.posicao || '' })); }
function localPadrao() { return S.L.config?.geral?.localPadrao || 'Barra Nova'; }
function dbErr(e) {
  if (e && e.msg) return e.msg;
  const c = e && e.code;
  return {
    invalid_argument: 'Não foi possível salvar: sua conta não tem permissão de edição neste portal, ou o registro ficou grande demais.',
    quota_exceeded: 'O banco do portal atingiu o limite. Apague registros antigos antes de continuar.',
    resource_exhausted: 'Muitas gravações seguidas. Espere alguns segundos e tente de novo.',
    unavailable: 'A conexão oscilou. Tente de novo.',
    revoked: 'Seu acesso ao portal mudou. Recarregue a página.',
  }[c] || 'Não foi possível salvar. Tente de novo.';
}
async function dbSet(path, data) {
  const body = JSON.parse(JSON.stringify(data));
  try { await S.cap.db.doc(path).set(body); }
  catch (e) { if (e && e.code === 'unavailable') { await new Promise((r) => setTimeout(r, 400 + Math.random() * 600)); await S.cap.db.doc(path).set(body); } else throw e; }
  localSet(path, body);
}
async function dbDel(path) { await S.cap.db.doc(path).delete(); localSet(path, undefined); }
/* mantém a cópia local em dia logo após gravar, antes de o banco devolver a atualização */
function localSet(path, body) {
  const seg = path.split('/'); if (seg.length !== 2 || !S.L[seg[0]]) return;
  const col = { ...S.L[seg[0]] }; if (body === undefined) delete col[seg[1]]; else col[seg[1]] = body; S.L[seg[0]] = col;
}
function slim(o) {
  if (o === undefined || o === null) return null;
  const c = clone(o);
  if (typeof c.foto === 'string' && c.foto.length > 200) c.foto = '[foto]';
  if (typeof c.thumb === 'string' && c.thumb.length > 200) c.thumb = '[miniatura]';
  if (Array.isArray(c.blocos)) c.blocos = `[${c.blocos.length} blocos de texto]`;
  delete c.bruto;
  return c;
}
async function audit(acao, entidade, entidadeId, resumo, antes, depois) {
  try {
    await S.cap.db.collection('audit').doc(newId('a')).set(JSON.parse(JSON.stringify({ em: nowISO(), por: S.uid || null, acao, entidade, entidadeId: entidadeId || '', resumo: arr(resumo).slice(0, 80), antes: slim(antes), depois: slim(depois) })));
  } catch (e) { console.warn('auditoria', e); }
}
async function markChanged() { try { await S.cap.db.doc('config/meta').set({ alteradoEm: nowISO() }); } catch (e) { console.warn(e); } }
async function act(fn) { try { await fn(); } catch (e) { console.error(e); toast(dbErr(e), 'err'); } }
function myRoles() { if (S.owner) return ['presidente', 'diretoria', 'tesoureiro']; const r = S.L.config?.roles?.membros?.[S.uid]; return (r && r.length) ? r : ['diretoria']; }
function canDo(area) {
  const r = myRoles(); if (r.includes('presidente')) return true;
  const need = { sumulas: 'diretoria', sorteio: 'diretoria', jogadores: 'diretoria', saldo: 'diretoria', galeria: 'diretoria', comunicados: 'diretoria', config: 'diretoria', financeiro: 'tesoureiro', estatuto: 'presidente', papeis: 'presidente', auditoria: '*' }[area];
  return need === '*' || r.includes(need);
}

/* ---------- retrato público a partir do banco ---------- */
function computeSemestres(lancs, semDocs) {
  const keys = new Set([...lancs.filter((l) => validDate(l.data)).map((l) => semKey(l.data)), ...Object.keys(semDocs || {})]);
  const out = []; let prevFinal = 0;
  for (const k of [...keys].sort()) {
    const doc = (semDocs || {})[k] || {};
    const ls = lancs.filter((l) => validDate(l.data) && semKey(l.data) === k).sort((a, b) => a.data.localeCompare(b.data));
    const manual = doc.saldoInicial !== null && doc.saldoInicial !== undefined && doc.saldoInicial !== '';
    const ini = manual ? num(doc.saldoInicial) : prevFinal;
    const rec = ls.filter((l) => l.tipo === 'receita').reduce((t, l) => t + num(l.valor), 0);
    const des = ls.filter((l) => l.tipo === 'despesa').reduce((t, l) => t + num(l.valor), 0);
    const fin = Math.round((ini + rec - des) * 100) / 100; prevFinal = fin;
    out.push({ id: k, saldoInicial: ini, saldoManual: manual, receitas: rec, despesas: des, saldoFinal: fin, publicado: !!doc.publicado, publicadoEm: doc.publicadoEm || null, obs: doc.obs || '', lancamentos: ls });
  }
  return out;
}
function buildSnapshotFromLive() {
  const L = S.L; const cfg = L.config || {};
  const jogadores = Object.entries(L.players || {}).map(([id, p]) => ({ id, apelido: str(p.apelido) || 'Sem nome', nome: str(p.nome), foto: p.foto || '', camisa: str(p.camisa), posicao: str(p.posicao), ingresso: validDate(p.ingresso), ativo: p.ativo !== false })).sort((a, b) => a.apelido.localeCompare(b.apelido, 'pt'));
  const partidas = Object.entries(L.matches || {}).filter(([, m]) => validDate(m.data)).map(([id, m]) => ({ id, dia: m.dia || '', data: m.data, hora: m.hora || '', ordem: num(m.ordem) || 1, local: m.local || '', tipo: m.tipo || 'racha', timeA: m.timeA || 'Azul', timeB: m.timeB || 'Vermelho', placarA: num(m.placarA), placarB: num(m.placarB), contraA: num(m.contraA), contraB: num(m.contraB), jogadores: arr(m.jogadores).filter((r) => r.pid).map((r) => ({ pid: r.pid, time: r.time === 'B' ? 'B' : 'A', g: num(r.g), a: num(r.a), gk: !!r.gk, gs: (r.gs === null || r.gs === undefined) ? null : num(r.gs) })) }));
  const filhos = Object.entries(L.filhos || {}).filter(([, f]) => f).map(([id, f]) => ({ id, nome: str(f.nome) || 'Filho', pai: f.pai || '' })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
  const sumulas = Object.entries(L.dias || {}).filter(([, d]) => validDate(d.data)).map(([id, d]) => ({ id, data: d.data, local: d.local || '', presentes: arr(d.presentes).filter((p) => p && !isFilho(p)), filhos: arr(d.filhos).filter(isFilho), assist: arr(d.assist).filter((x) => x.pid && num(x.n)).map((x) => ({ pid: x.pid, n: num(x.n) })), cartoes: arr(d.cartoes).filter((c) => c.pid).map((c) => ({ pid: c.pid, c: c.c })), obs: d.obs || '', imgs: d.sumula?.publica ? arr(d.sumula.assetIds) : [] }));
  const saldos = Object.entries(L.baselines || {}).map(([id, b]) => ({ temporada: String(b.temporada || id), descricao: b.descricao || '', refs: b.refs || {}, linhas: b.linhas || {} }));
  const fotosBy = {};
  for (const ph of Object.values(L.photos || {})) (fotosBy[ph.album] ||= []).push(ph);
  const albuns = Object.entries(L.albums || {}).map(([id, a]) => ({ id, titulo: a.titulo || 'Álbum', data: a.data || '', categoria: a.categoria || '', descricao: a.descricao || '', fotos: (fotosBy[id] || []).sort((x, y) => num(x.ordem) - num(y.ordem) || String(x.criadoEm || '').localeCompare(String(y.criadoEm || ''))).map((ph) => ({ asset: ph.asset || '', thumb: ph.thumb || '', legenda: ph.legenda || '' })) }));
  const comunicados = Object.entries(L.news || {}).map(([id, n]) => ({ id, titulo: n.titulo || '', texto: n.texto || '', data: n.data || '', fixado: !!n.fixado }));
  const g = cfg.geral || {};
  const e = cfg.estatuto;
  const pix = cfg.pix && str(cfg.pix.chave) ? { chave: cfg.pix.chave, tipo: cfg.pix.tipo || 'aleatoria', favorecido: cfg.pix.favorecido || '', banco: cfg.pix.banco || '', cidade: cfg.pix.cidade || '', valor: num(cfg.pix.valor), vencimento: cfg.pix.vencimento || '', instrucoes: cfg.pix.instrucoes || '' } : null;
  const sems = computeSemestres(Object.values(L.fin_lanc || {}), L.fin_sem || {}).filter((s) => s.publicado).map((s) => ({ ...s, lancamentos: s.lancamentos.map((l) => ({ data: l.data, tipo: l.tipo, categoria: l.categoria || '', descricao: l.descricao || '', valor: num(l.valor), comprovante: l.comprovantePublico ? (l.comprovante || '') : '' })) }));
  return normSnap({
    geradoEm: null, jogadores, filhos, partidas, sumulas, saldos, albuns, comunicados,
    config: { minJogosGoleiro: num(g.minJogosGoleiro) || 3, golPesoDefesa: golPeso(g), localPadrao: g.localPadrao || '', horaPadrao: g.horaPadrao || '06:30', proxima: g.proxima || null, recesso: recessoValido(g.recesso) },
    sorteios: Object.entries(L.sorteios || {}).filter(([, s]) => s && s.publicado && validDate(s.data)).sort((a, b) => (b[1].data + num(b[1].racha)).localeCompare(a[1].data + num(a[1].racha)) || String(b[1].criadoEm).localeCompare(String(a[1].criadoEm))).filter(([, s], i, all) => all.findIndex(([, x]) => x.data === s.data && num(x.racha) === num(s.racha)) === i).slice(0, 12).map(([id, s]) => ({ id, data: s.data, racha: num(s.racha) || 1, times: arr(s.times).slice(0, 2).map((t) => ({ nome: t.nome || '', gk: t.gk || null, jogadores: arr(t.jogadores).map((j) => ({ pid: j.pid, pos: j.pos || '' })) })), espera: arr(s.espera), equilibrio: num(s.equilibrio), diffPct: num(s.diffPct), tol: num(s.tolerancia) || 5 })),
    clube: cfg.clube ? { sobre: cfg.clube.sobre || '', diretoria: arr(cfg.clube.diretoria).map((d) => ({ cargo: d.cargo || '', membros: arr(d.membros).map((m) => ({ pid: m.pid || '', nome: m.nome || '' })) })) } : null,
    estatuto: e ? { versao: e.versao || '', aprovadoEm: e.aprovadoEm || '', atualizadoEm: e.atualizadoEm || '', pdf: e.pdf || '', blocos: arr(e.blocos), historico: arr(e.historico) } : null,
    financeiro: { pix, semestres: sems },
  });
}
function jsonForScript(o) { const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029); return JSON.stringify(o).replace(/</g, '\\u003c').split(LS).join('\\u2028').split(PS).join('\\u2029'); }
function buildDocumentHTML(snap) {
  const reset = [...document.head.querySelectorAll('style')].map((s) => s.textContent).find((t) => /safe-area-inset/.test(t) && /\[hidden\]/.test(t)) || RESET_FALLBACK;
  const css = document.getElementById('app-css').textContent;
  const js = document.getElementById('app-js').textContent;
  return '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>' + reset + '</style></head><body>'
    + PAGE_HEAD + '<style id="app-css">' + css + '</style><div id="app"></div>'
    + '<script type="application/json" id="snapshot">' + jsonForScript(snap) + '<\/script>'
    + '<script type="text/plain" id="logo-data">' + LOGO + '<\/script>'
    + '<script id="app-js">' + js + '<\/script></body></html>';
}
async function publishPortal(msg) {
  const art = S.cap.artifact;
  if (!art) { toast('A publicação não está disponível nesta visualização. Abra o portal no claude.ai.', 'err'); return false; }
  if (S.loaded.size < COLS.length) { toast('Aguarde o carregamento dos dados e tente de novo.', 'err'); return false; }
  const snap = buildSnapshotFromLive(); snap.geradoEm = nowISO();
  const html = buildDocumentHTML(snap);
  sess.set('sfc_after', { route: S.route, tab: S.adm.tab, msg: msg || 'Portal publicado. Os integrantes já veem a versão nova.', view: S.view });
  S.publishing = true; refreshPubBar();
  try { await art.publish(html); return true; }
  catch (e) {
    sess.del('sfc_after'); S.publishing = false; refreshPubBar();
    const m = {
      conflict: 'Outra pessoa publicou ao mesmo tempo. A página vai recarregar; publique de novo se ainda houver alterações.',
      not_writer: 'Sua conta pode ver o portal, mas não pode publicá-lo.', not_granted: 'Sua conta pode ver o portal, mas não pode publicá-lo.',
      too_large: 'O portal ficou grande demais para publicar. Remova fotos antigas da galeria e tente de novo.',
      rate_limited: 'Muitas publicações seguidas. Espere um minuto e publique de novo.',
    }[e && e.code] || 'Não foi possível publicar agora. Tente de novo em instantes.';
    toast(m, 'err'); return false;
  }
}
function isDirty() { const alt = S.L.config?.meta?.alteradoEm; const pub = S.snap.geradoEm; return !!(alt && (!pub || alt > pub)); }
function pubBarHTML() {
  const dirty = isDirty();
  return `<div class="pubbar ${dirty ? 'dirty' : ''}" id="pubbar"><div><strong>${S.publishing ? 'Publicando…' : dirty ? 'Há alterações que os integrantes ainda não veem' : 'Portal publicado e em dia'}</strong><span>Última publicação: ${S.snap.geradoEm ? fmtDateTime(S.snap.geradoEm) : 'ainda não publicado'}</span></div><button class="btn ${dirty ? 'btn-primary' : ''}" data-act="publish" ${S.publishing ? 'disabled' : ''}>Publicar portal</button></div>`;
}
function refreshPubBar() { const el = $('#pubbar'); if (el) el.outerHTML = pubBarHTML(); }

/* ---------- conexão com as capacidades ---------- */
async function bootCaps() {
  const C = window.claude;
  if (!C || typeof C.use !== 'function') { S.capChecked = true; if (S.route === 'diretoria') renderMain(); return; }
  C.use('downloads').then((d) => { S.cap.downloads = d; if (d && ['rankings', 'sumulas', 'financeiro'].includes(S.route)) renderMain(); }).catch(() => {});
  const user = await C.use('user').catch(() => null);
  S.cap.user = user;
  if (!user) { S.capChecked = true; if (S.route === 'diretoria') renderMain(); return; }
  const [owner, edit] = await Promise.all([user.isOwner().catch(() => false), user.canEdit().catch(() => false)]);
  S.owner = !!owner;
  if (!edit && !owner) { S.capChecked = true; if (S.route === 'diretoria') renderMain(); return; }
  S.uid = await user.id().catch(() => null);
  const [db, assets, sample, artifact] = await Promise.all(['db', 'assets', 'sample', 'artifact'].map((n) => C.use(n).catch(() => null)));
  Object.assign(S.cap, { db, assets, sample, artifact });
  S.capChecked = true;
  if (!db) { S.adminErr = 'O banco de dados do portal não está disponível nesta visualização.'; renderAll(); return; }
  S.admin = true;
  subscribeAll();
  renderAll();
}
let liveTimer = null;
function subscribeAll() {
  const db = S.cap.db;
  for (const c of COLS) {
    S.L[c] = {};
    db.collection(c).limit(1000).onSnapshot((snap) => {
      const o = {}; for (const d of snap.docs) o[d.id] = d.data(); S.L[c] = o; S.loaded.add(c); onLive();
    }, (err) => { console.warn('db', c, err); S.loaded.add(c); S.liveErr = err && err.code; onLive(); });
  }
  db.collection('audit').orderBy('em', 'desc').limit(300).onSnapshot((snap) => {
    S.audit = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (S.route === 'diretoria' && S.adm.tab === 'auditoria' && !S.ed) renderAdm();
  }, (err) => console.warn('audit', err));
}
function onLive() {
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    if (S.loaded.size < COLS.length) return;
    S.live = buildSnapshotFromLive();
    registerSeen();
    if (S.route === 'diretoria') { if (S.ed || S.pf || S.editing) { refreshPubBar(); refreshAdmNav(); } else renderAdm(); }
    else if (S.route === 'sorteio') { if (!S.sr.chDirty) S.sr.ch = null; if (!$('.modal-back') && !srOcupado()) renderMain(); }
    else if (!$('.modal-back')) renderMain();
  }, 140);
}
let seenDone = false;
async function registerSeen() {
  if (seenDone || !S.uid) return; seenDone = true;
  const cur = S.L.config?.acessos || {};
  if (cur.vistos && cur.vistos[S.uid]) return;
  try { await dbSet('config/acessos', { vistos: { ...(cur.vistos || {}), [S.uid]: nowISO() } }); } catch (e) { console.warn(e); }
}

/* ====================== DIRETORIA: telas ====================== */
const ADM_TABS = [
  { id: 'sumulas', label: 'Súmulas', area: 'sumulas' }, { id: 'jogadores', label: 'Jogadores', area: 'jogadores' },
  { id: 'saldo', label: 'Saldo importado', area: 'saldo' }, { id: 'galeria', label: 'Galeria', area: 'galeria' },
  { id: 'comunicados', label: 'Comunicados', area: 'comunicados' }, { id: 'financeiro', label: 'Financeiro', area: 'financeiro' },
  { id: 'estatuto', label: 'Estatuto', area: 'estatuto' }, { id: 'config', label: 'Configurações', area: 'config' },
  { id: 'auditoria', label: 'Histórico de alterações', area: 'auditoria' },
];
function viewDiretoria() {
  if (!S.admin) {
    if (!S.capChecked) return '<div class="sec-head"><h1 class="sec-title">Diretoria</h1></div><div class="empty"><strong>Verificando acesso…</strong></div>';
    return `<div class="sec-head"><div><h1 class="sec-title">Área da diretoria</h1><p class="sec-sub">Lançamento de súmulas, cadastro de jogadores, finanças e publicações</p></div></div>
    <section class="card stack" style="max-width:640px"><p>Esta área é usada pelo presidente, pela diretoria e pelo tesoureiro para conferir súmulas e publicar as informações oficiais do clube.</p>
    <p>Para entrar, abra o portal no claude.ai com a conta que recebeu acesso de edição. Quem só consulta não precisa de login: o restante do portal fica aberto pelo link.</p>
    ${S.adminErr ? `<div class="callout err">${esc(S.adminErr)}</div>` : ''}</section>`;
  }
  if (S.loaded.size < COLS.length) return `<div class="sec-head"><h1 class="sec-title">Diretoria</h1></div><div class="empty"><strong>Carregando os dados do clube…</strong></div>`;
  return `${pubBarHTML()}<div class="adm"><nav class="adm-nav" id="adm-nav" aria-label="Áreas da diretoria">${admNavInner()}</nav><section class="adm-body" id="adm-body">${admBody()}</section></div>`;
}
function pendentes() { return Object.entries(S.L.sumulas || {}).filter(([, s]) => s.status === 'pendente' || s.status === 'lendo').sort((a, b) => String(b[1].criadoEm || '').localeCompare(String(a[1].criadoEm || ''))); }
function admNavInner() {
  const tabs = ADM_TABS.filter((t) => canDo(t.area));
  if (!tabs.find((t) => t.id === S.adm.tab)) S.adm.tab = tabs[0]?.id || 'auditoria';
  const np = pendentes().length;
  return tabs.map((t) => `<button data-act="adm-tab" data-k="${t.id}" ${S.adm.tab === t.id ? 'aria-current="page"' : ''}>${t.label}${t.id === 'sumulas' && np ? `<span class="count">${np}</span>` : ''}</button>`).join('');
}
function refreshAdmNav() { const n = $('#adm-nav'); if (n) n.innerHTML = admNavInner(); }
function renderAdm() { if (S.route !== 'diretoria') return; const b = $('#adm-body'); if (!b) return renderMain(); b.innerHTML = admBody(); refreshPubBar(); refreshAdmNav(); afterRender(); }
function admBody() {
  if (S.ed) return edHTML();
  switch (S.adm.tab) {
    case 'sumulas': return admSumulas();
    case 'jogadores': return admJogadores();
    case 'saldo': return admSaldo();
    case 'galeria': return admGaleria();
    case 'comunicados': return admComunicados();
    case 'financeiro': return admFinanceiro();
    case 'estatuto': return admEstatuto();
    case 'config': return admConfig();
    case 'auditoria': return admAuditoria();
  }
  return '';
}
function confirmRow(id, msg, actYes, label = 'Excluir') {
  if (S.confirm !== id) return '';
  return `<div class="confirm" role="alert"><span class="grow">${msg}</span><button class="btn btn-sm btn-danger" data-act="${actYes}" data-id="${esc(id)}">${label}</button><button class="btn btn-sm" data-act="confirm-cancel">Cancelar</button></div>`;
}

/* ---------- Súmulas: envio, leitura e lista ---------- */
function admSumulas() {
  const pend = pendentes();
  const dias = Object.entries(S.L.dias || {}).sort((a, b) => String(b[1].data || '').localeCompare(String(a[1].data || '')));
  return `<div class="adm-head"><h2>Súmulas</h2><p>Envie a foto da súmula. A leitura automática preenche os dois rachas, a presença e as assistências; você confere e só então os números entram nos rankings.</p></div>
  ${S.reading ? readingHTML() : S.cam && S.cam.length ? camTrayHTML() : `<div class="drop" id="drop">
    <input type="file" id="sumula-file" accept="image/jpeg,image/png,image/webp,application/pdf,.pdf" multiple hidden>
    <input type="file" id="sumula-cam" accept="image/*" capture="environment" hidden>
    <span class="drop-ico">${icon('upload')}</span>
    <p class="drop-t"><span class="so-mouse">Arraste a foto ou o PDF da súmula aqui</span><span class="so-toque">Fotografe a súmula ou anexe a foto ou o PDF</span></p>
    <div class="row drop-btns"><button class="btn btn-primary so-toque" data-act="pick-cam">${icon('camera')}Fotografar súmula</button><button class="btn btn-primary btn-arq" data-act="pick-sumula">${icon('upload')}Escolher arquivo</button></div>
    <p class="drop-tip">Uma súmula por envio (até 4 páginas). Fotografe de cima, com boa luz e a folha inteira no quadro.${S.cap.sample ? '' : ' A leitura automática não está disponível nesta visualização; a súmula fica guardada para você preencher.'}</p>
  </div>`}
  <div class="row"><button class="btn" data-act="ed-nova">Lançar súmula sem foto</button></div>
  <section class="stack"><h3 class="h3">Aguardando conferência (${pend.length})</h3>
  ${pend.length ? `<div class="list">${pend.map(([id, s]) => {
    const r = s.rascunho || {}; const nj = arr(r.jogos).length;
    return `<div class="li"><div class="grow"><b>${r.data ? 'Súmula de ' + fmtDate(r.data) : 'Súmula sem data'}</b><span class="note">Enviada em ${fmtDateTime(s.criadoEm)} · ${s.status === 'lendo' ? 'leitura interrompida' : (s.lidoPorIA ? `${nj} racha${nj === 1 ? '' : 's'} lido${nj === 1 ? '' : 's'} automaticamente` : 'preenchimento manual')}${s.origemTexto ? ' · ' + esc(s.origemTexto) : ''}</span></div>
      <button class="btn btn-primary btn-sm" data-act="ed-sumula" data-id="${esc(id)}">Conferir</button><button class="btn btn-sm btn-ghost" data-act="ask-confirm" data-id="${esc(id)}">Descartar</button>
      ${confirmRow(id, 'Descartar esta súmula? Ela sai da fila e não entra nos rankings.', 'sumula-discard', 'Descartar')}</div>`;
  }).join('')}</div>` : '<div class="empty"><strong>Nenhuma súmula na fila</strong>Súmulas enviadas aparecem aqui até alguém da diretoria conferir.</div>'}</section>
  <section class="stack"><h3 class="h3">Súmulas validadas (${dias.length})</h3>
  ${dias.length ? `<div class="list">${dias.map(([id, d]) => {
    const ms = arr(d.matchIds).map((m) => S.L.matches[m]).filter(Boolean).sort((a, b) => num(a.ordem) - num(b.ordem));
    return `<div class="li"><div class="grow"><b>${fmtDate(d.data)}</b><span class="note">${ms.map((m) => `${esc(m.timeA)} ${num(m.placarA)} × ${num(m.placarB)} ${esc(m.timeB)}`).join(' · ') || 'sem rachas'} · ${arr(d.presentes).length} na lista de chegada${d.sumula?.publica ? ' · foto visível aos integrantes' : ''}</span></div>
      <button class="btn btn-sm" data-act="ed-dia" data-id="${esc(id)}">Editar</button><button class="btn btn-sm btn-ghost" data-act="ask-confirm" data-id="${esc(id)}">Excluir</button>
      ${confirmRow(id, 'Excluir esta súmula e seus rachas? Os rankings serão recalculados.', 'dia-delete')}</div>`;
  }).join('')}</div>` : '<div class="empty"><strong>Nenhuma súmula validada ainda</strong>Depois da conferência, cada súmula fica aqui para correções futuras.</div>'}</section>`;
}
function readingHTML() {
  const st = S.reading;
  return `<section class="card stack" aria-live="polite"><h3 class="h3">Lendo a súmula</h3><div class="steps">${st.steps.map((s) => `<div class="step ${s.s}"><i>${s.s === 'ok' ? '✓' : s.s === 'err' ? '!' : s.s === 'warn' ? '!' : s.s === 'run' ? '•' : ''}</i><span>${esc(s.t)}${s.d ? `<small>${esc(s.d)}</small>` : ''}</span></div>`).join('')}</div>
  ${st.ctl && !st.done ? '<div class="row"><button class="btn btn-sm" data-act="read-stop">Parar a leitura</button><span class="note">A leitura com IA leva de 20 segundos a 2 minutos.</span></div>' : ''}
  ${st.done ? `<div class="row"><button class="btn btn-sm" data-act="read-reset">Enviar outra súmula</button></div>` : ''}</section>`;
}
function setStep(i, s, d) { const st = S.reading; if (!st) return; st.steps[i].s = s; if (d !== undefined) st.steps[i].d = d; if (S.route === 'diretoria' && !S.ed) renderAdm(); }
/* confere tipo e tamanho dos arquivos antes de qualquer envio; os que vão sem reprocessar têm a assinatura conferida */
const ARQ_LIM = { sumula: 25, foto: 15, album: 25, comprovante: 10, estatuto: 20, backup: 2 };
async function assinatura(f) { const b = new Uint8Array(await f.slice(0, 12).arrayBuffer()); const h = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (h(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return 'pdf'; if (h(0, 0xff, 0xd8, 0xff)) return 'jpg'; if (h(0, 0x89, 0x50, 0x4e, 0x47)) return 'png';
  if (h(0, 0x52, 0x49, 0x46, 0x46) && h(8, 0x57, 0x45, 0x42, 0x50)) return 'webp'; return ''; }
async function conferirArquivo(f, uso) {
  const mb = ARQ_LIM[uso] || 10;
  if (!f || !f.size) throw { msg: 'Arquivo vazio.' };
  if (f.size > mb * 1024 * 1024) throw { msg: `${f.name} tem ${(f.size / 1048576).toFixed(1).replace('.', ',')} MB. O limite aqui é ${mb} MB.` };
  const ehPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name), ehImg = /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name);
  if (uso === 'backup') { if (!(f.type === 'application/json' || /\.json$/i.test(f.name))) throw { msg: 'Use o arquivo .json exportado pelo sorteador.' }; return; }
  if (uso === 'estatuto') { if (await assinatura(f) !== 'pdf') throw { msg: 'O estatuto precisa ser um arquivo PDF.' }; return; }
  if (uso === 'comprovante') { if (!['pdf', 'jpg', 'png', 'webp'].includes(await assinatura(f))) throw { msg: 'O comprovante precisa ser PDF, JPG, PNG ou WEBP.' }; return; }
  if (uso === 'sumula') { if (!ehPdf && !ehImg) throw { msg: `${f.name} não é foto nem PDF.` }; if (ehPdf && await assinatura(f) !== 'pdf') throw { msg: `${f.name} não é um PDF válido.` }; return; }
  if (!ehImg) throw { msg: `${f.name} não é uma imagem.` };
}
async function decodeImage(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { return await new Promise((res, rej) => { const img = new Image(); const u = URL.createObjectURL(file); img.onload = () => res(img); img.onerror = () => rej({ msg: `Não consegui abrir “${file.name}”. Envie a foto em JPG, PNG ou PDF.` }); img.src = u; }); }
}
async function canvasToBlob(c, q = 0.88) { return await new Promise((r) => c.toBlob(r, 'image/jpeg', q)); }
async function imageToPage(file, maxDim = 2400) {
  const bmp = await decodeImage(file); const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
  const k = Math.min(1, maxDim / Math.max(w0, h0)); const w = Math.round(w0 * k), h = Math.round(h0 * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h);
  const blob = await canvasToBlob(c); return { blob, w, h, canvas: c, url: URL.createObjectURL(blob) };
}
async function pdfToPages(file, max) {
  await loadScript(LIB.pdf); await loadScript(LIB.pdfWorker);
  const lib = window.pdfjsLib; if (!lib) throw { msg: 'Não foi possível abrir o leitor de PDF agora. Envie a súmula como foto.' };
  lib.GlobalWorkerOptions.workerSrc = LIB.pdfWorker;
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const out = [];
  for (let i = 1; i <= Math.min(doc.numPages, max); i++) {
    const page = await doc.getPage(i); const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(3, 2400 / Math.max(v1.width, v1.height)) });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await canvasToBlob(c); out.push({ blob, w: c.width, h: c.height, canvas: c, url: URL.createObjectURL(blob) });
  }
  return out;
}
async function cropPage(pg, x0, y0, x1, y1) {
  const sx = Math.round(pg.w * x0), sy = Math.round(pg.h * y0), sw = Math.round(pg.w * (x1 - x0)), sh = Math.round(pg.h * (y1 - y0));
  const c = document.createElement('canvas'); c.width = sw; c.height = sh; c.getContext('2d').drawImage(pg.canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return await canvasToBlob(c, 0.9);
}
/* página inteira + recortes ampliados (a IA reduz cada imagem a ~1,2 MP) */
async function buildTiles(pages, max) {
  const blobs = [], desc = [];
  pages.forEach((pg, i) => { if (blobs.length < max) { blobs.push(pg.blob); desc.push(`Imagem ${blobs.length}: página ${i + 1} inteira (para entender o layout).`); } });
  const parts = [
    ['metade esquerda (lista de chegada, assistências)', 0, 0, 0.47, 1],
    ['quadro do Racha 1, ampliado', 0.38, 0.05, 1, 0.42],
    ['quadro do Racha 2, ampliado', 0.38, 0.36, 1, 0.72],
    ['parte de baixo à direita (goleiros, observações, cartões)', 0.38, 0.62, 1, 1],
  ];
  for (let i = 0; i < pages.length; i++) for (const [nome, ...r] of parts) {
    if (blobs.length >= max) break;
    blobs.push(await cropPage(pages[i], ...r)); desc.push(`Imagem ${blobs.length}: página ${i + 1}, ${nome}.`);
  }
  return { blobs, desc };
}
function rosterText() {
  return filhosList().map((f) => `${f.id} | ${f.nome} (filho de ${lp(f.pai)}; só em racha comemorativo) |`).concat(livePlayersList().sort((a, b) => a.apelido.localeCompare(b.apelido, 'pt')).map((p) => `${p.id} | ${p.apelido}${p.posicao === 'Goleiro' ? ' (goleiro)' : ''} | ${[p.nome, ...p.aliases].filter(Boolean).join(', ') || '—'}`)).join('\n');
}
function buildPrompt(desc) {
  return `Você é o leitor oficial de súmulas do SENADINHO FUTEBOL CLUBE, racha de futebol society de associados em Barra Nova, Marechal Deodoro – AL.
As imagens são fotos de UMA súmula manuscrita (uma folha por dia de jogo):
${desc.join('\n')}

Como é a folha:
- Cabeçalho "Barra Nova, DD de MÊS de AA": é a data do dia (ano com 2 dígitos = 20AA).
- Coluna esquerda "ATLETAS POR ORDEM DE CHEGADA" (SEQ 01 a 49): lista de presença na ordem de chegada. Mais abaixo, na mesma coluna, costuma vir "ASSISTÊNCIA" com nomes e quantidades (número ou tracinhos: "II" = 2, "IIII" = 4).
- "RELAÇÃO DO RACHA 1" e "RELAÇÃO DO RACHA 2": dois times, AZUL (à esquerda) x VERMELHO (à direita). A coluna "GOLS" de cada lado traz, na MESMA LINHA do jogador, quantos gols ele fez (número ou tracinhos). Confira com cuidado a linha de cada marca.
- O ÚLTIMO nome de cada time, escrito na linha logo acima de "PLACAR" e separado dos demais, é o GOLEIRO daquele time naquele racha (goleiro=true). "PLACAR" traz o resultado de cada time.
- A palavra "contra" na lista de um time significa gol contra a favor daquele time: some em golsContra e NÃO registre como jogador.
- Marcas riscadas, rasuradas ou borradas na coluna de gols não contam como gol; se houver dúvida, use duvida=true e explique em nota.
- Símbolos como "×" ou "*" ao lado de um nome não mudam as estatísticas; apenas registre o jogador.
- "GOLEIROS:" lista os goleiros do dia. "CARTÕES:" traz cartões como "Azul: Nome", "Amarelo: Nome", "Vermelho: Nome". "OBSERVAÇÕES ÁRBITRO E DIRETORIA" é texto livre.

Elenco cadastrado (id | apelido | outras grafias). Na folha os nomes são apelidos, às vezes abreviados ou com erros:
${rosterText()}

Regras:
- Para cada nome escrito, devolva "nomeLido" exatamente como está na folha e o "id" do elenco quando tiver segurança; se não reconhecer, id null. Não invente jogadores nem números.
- A mesma pessoa pode jogar os dois rachas.
- Nomes com "filho" ou "filha" (ex.: "Sid - Filho Fernando") são filhos dos jogadores, que só jogam no racha comemorativo: use o id "f_…" do filho no elenco, nunca o id do pai; se o filho não estiver no elenco, id null.
- Placar ilegível: use null. Trechos que não deu para ler vão em "ilegiveis".
- Confira se a soma dos gols de cada time (mais golsContra) bate com o placar; se não bater, explique em "avisos".

Responda somente com JSON neste formato:
{"data":"2026-09-19","local":"Barra Nova","presentes":[{"ordem":1,"nomeLido":"Jasson","id":"p_jasson"}],"rachas":[{"numero":1,"timeA":{"nome":"Azul","placar":1,"golsContra":0,"jogadores":[{"nomeLido":"Dayvisson","id":"p_dayvison","gols":1,"goleiro":false,"duvida":false,"nota":""}]},"timeB":{"nome":"Vermelho","placar":1,"golsContra":0,"jogadores":[]}}],"assistencias":[{"nomeLido":"Davi","id":"p_david","quantidade":1,"duvida":false,"nota":""}],"cartoes":[{"nomeLido":"Cícero","id":"p_cicero","tipo":"azul"}],"observacoes":"","ilegiveis":[],"avisos":[]}`;
}
function sampleErrMsg(e) {
  const c = e && e.code;
  return {
    cancelled: 'Leitura interrompida.', not_granted: 'A leitura com IA não foi autorizada nesta conta. Preencha a súmula manualmente.',
    sampling_disabled: 'A leitura com IA não está disponível para esta conta. Preencha a súmula manualmente.',
    images_unavailable: 'Esta visualização não envia imagens para leitura. Preencha a súmula manualmente.',
    image_rejected: 'A imagem foi recusada (formato ou tamanho). Tente outra foto.',
    rate_limited: 'Limite de uso atingido por agora. Tente a leitura mais tarde ou preencha manualmente.',
    invalid_json: 'A leitura não veio no formato esperado. Tente de novo ou preencha manualmente.',
    refused: 'A leitura foi recusada para esta imagem. Preencha manualmente.',
    session_expired: 'Sua sessão expirou. Entre de novo no claude.ai.',
  }[c] || 'A leitura falhou. Tente de novo ou preencha manualmente.';
}
function emptyRacha(n) { return { key: newId('j'), mid: null, ordem: n, hora: '', tipo: 'racha', timeA: 'Azul', timeB: 'Vermelho', placarA: null, placarB: null, contraA: 0, contraB: 0, linhas: [], placarCalc: [] }; }
function emptyDraft() { return { data: '', local: localPadrao(), presentes: [], filhos: [], filhosLidos: [], assist: [], cartoes: [], obs: '', jogos: [emptyRacha(1), emptyRacha(2)], ilegiveis: [], avisosIA: [], publica: true }; }
function resolver() {
  const players = livePlayersList(); const ids = new Set(players.map((p) => p.id));
  const filhos = filhosList().map((f) => ({ id: f.id, apelido: f.nome, nome: '', aliases: [f.nome + ' filho ' + lp(f.pai).replace(/ \(.*$/, '')] })); const fids = new Set(filhos.map((f) => f.id));
  return (nome, aiId) => {
    nome = str(nome);
    if (!fids.has(aiId) && /\bfilh[oa]\b/i.test(nome)) { const fp = fuzzyMatch(nome, players); if (fp.pid && fp.score >= 0.97 && !fp.ambiguo) return { pid: fp.pid, match: 'ok', nomeLido: nome }; }
    if (fids.has(aiId) || /\bfilh[oa]\b/i.test(nome)) {
      if (fids.has(aiId)) return { pid: aiId, match: 'ok', nomeLido: nome };
      const fz = fuzzyMatch(nome, filhos), so = fuzzyMatch(nome.replace(/\s*[-–(]?\s*filh[oa]\b.*$/i, '').trim(), filhos);
      const best = fz.score >= so.score ? fz : so;
      if (best.pid && best.score >= 0.85) return { pid: best.pid, match: best.score >= 0.92 ? 'ok' : 'sugerido', nomeLido: nome };
      return { pid: null, match: 'desconhecido', nomeLido: nome, filho: true };
    }
    let pid = ids.has(aiId) ? aiId : null; let match = 'desconhecido';
    const fz = fuzzyMatch(nome, players);
    if (pid) match = (fz.pid === pid && fz.score >= 0.9) ? 'ok' : 'sugerido';
    else if (fz.pid && fz.score >= 0.9 && !fz.ambiguo) { pid = fz.pid; match = 'ok'; }
    else if (fz.pid && fz.score >= 0.72) { pid = fz.pid; match = 'sugerido'; }
    return { pid, match, nomeLido: nome };
  };
}
function draftFromAI(r) {
  const resolve = resolver(); const d = emptyDraft(); d.jogos = [];
  d.data = validDate(r?.data); d.local = str(r?.local) || d.local;
  d.presentes = arr(r?.presentes).slice(0, 60).sort((a, b) => num(a.ordem) - num(b.ordem)).map((x) => ({ key: newId('r'), ...resolve(x.nomeLido || x.nome, x.id) })).filter((x) => x.nomeLido || x.pid);
  d.filhos = [...new Set(d.presentes.filter((x) => isFilho(x.pid)).map((x) => x.pid))]; d.filhosLidos = d.presentes.filter((x) => x.filho && !x.pid).map((x) => x.nomeLido);
  d.presentes = d.presentes.filter((x) => !isFilho(x.pid) && !x.filho);
  arr(r?.rachas).slice(0, 8).forEach((rc, i) => {
    const j = emptyRacha(i + 1);
    j.timeA = str(rc?.timeA?.nome) || 'Azul'; j.timeB = str(rc?.timeB?.nome) || 'Vermelho';
    j.placarA = intOrNull(rc?.timeA?.placar); j.placarB = intOrNull(rc?.timeB?.placar);
    j.contraA = nonneg(rc?.timeA?.golsContra); j.contraB = nonneg(rc?.timeB?.golsContra);
    for (const [t, side] of [['A', rc?.timeA], ['B', rc?.timeB]]) for (const x of arr(side?.jogadores).slice(0, 30)) {
      const res = resolve(x.nomeLido || x.nome, x.id); if (!res.nomeLido && !res.pid) continue;
      j.linhas.push({ key: newId('r'), ...res, time: t, g: nonneg(x.gols), gk: !!x.goleiro, gs: null, duvida: !!x.duvida, nota: str(x.nota) });
    }
    for (const t of ['A', 'B']) if (j['placar' + t] === null) { j['placar' + t] = j.linhas.filter((l) => l.time === t).reduce((s, l) => s + l.g, 0) + j['contra' + t]; j.placarCalc.push(t); }
    if (j.linhas.some((l) => isFilho(l.pid) || l.filho)) { j.tipo = 'comemorativo'; d.avisosIA.push(`Racha ${i + 1} tem filhos de jogadores escalados: foi marcado como comemorativo e não conta nos rankings. Confira.`); }
    d.jogos.push(j);
  });
  if (!d.jogos.length) d.jogos = [emptyRacha(1)];
  d.assist = arr(r?.assistencias).slice(0, 40).map((x) => ({ key: newId('r'), ...resolve(x.nomeLido || x.nome, x.id), n: Math.max(1, nonneg(x.quantidade)), duvida: !!x.duvida, nota: str(x.nota) }));
  d.cartoes = arr(r?.cartoes).slice(0, 20).map((x) => ({ key: newId('r'), ...resolve(x.nomeLido || x.nome, x.id), c: ({ amarelo: 'ca', azul: 'cz', vermelho: 'cv' })[norm(x.tipo)] || 'ca' }));
  d.obs = str(r?.observacoes); d.ilegiveis = arr(r?.ilegiveis).map(str).filter(Boolean).slice(0, 20); d.avisosIA = [...d.avisosIA, ...arr(r?.avisos).map(str).filter(Boolean)].slice(0, 20);
  const chaveNome = (x) => norm(x).replace(/\bfilh[oa]\b/g, ' ').replace(/[^a-z0-9]/g, '');
  for (const j of d.jogos) if (j.tipo === 'comemorativo') for (const l of j.linhas) if (l.filho && !l.pid && l.nomeLido) d.filhosLidos.push(l.nomeLido);
  d.filhosLidos = d.filhosLidos.filter((x, i, a) => a.findIndex((y) => chaveNome(y) === chaveNome(x)) === i);
  d.assist = d.assist.filter((x) => !isFilho(x.pid) && !x.filho); d.cartoes = d.cartoes.filter((x) => !isFilho(x.pid) && !x.filho);
  return d;
}
/* fotos tiradas pela câmera: ficam numa bandeja para conferir antes da leitura */
function camTrayHTML() {
  const n = S.cam.length;
  return `<div class="cam-tray card">
    <input type="file" id="sumula-cam" accept="image/*" capture="environment" hidden>
    <div class="row" style="justify-content:space-between;align-items:baseline"><h3 class="h3">${n === 1 ? 'Foto da súmula' : n + ' páginas fotografadas'}</h3><span class="note">Confira se a folha inteira saiu nítida</span></div>
    <div class="cam-pages">${S.cam.map((c, i) => `<figure><img src="${esc(c.url)}" alt="Página ${i + 1} da súmula"><figcaption>Página ${i + 1}</figcaption><button class="icon-btn cam-x" data-act="cam-del" data-i="${i}" aria-label="Apagar a página ${i + 1}">×</button></figure>`).join('')}</div>
    <div class="row cam-acts"><button class="btn btn-primary" data-act="cam-ler">Ler súmula${n > 1 ? ` (${n} páginas)` : ''}</button>${n < 4 ? `<button class="btn" data-act="pick-cam">${icon('camera')}${n === 1 ? 'Fotografar o verso ou outra página' : 'Fotografar outra página'}</button>` : ''}<button class="btn btn-ghost" data-act="cam-cancel">Descartar</button></div>
  </div>`;
}
async function camAdd(files) {
  for (const f of files) {
    if ((S.cam || []).length >= 4) { toast('No máximo 4 páginas por súmula.', 'err'); break; }
    try { await conferirArquivo(f, 'sumula'); } catch (e) { toast(e.msg || 'Foto não aceita.', 'err'); continue; }
    (S.cam = S.cam || []).push({ file: f, url: URL.createObjectURL(f) });
  }
  renderAdm();
}
function camLimpar() { for (const c of S.cam || []) { try { URL.revokeObjectURL(c.url); } catch { /* ok */ } } S.cam = []; }
async function lerSumula(files) {
  files = [...files].slice(0, 4);
  if (!files.length) return;
  try { for (const f of files) await conferirArquivo(f, 'sumula'); } catch (e) { toast(e.msg || 'Arquivo não aceito.', 'err'); return; }
  S.reading = { steps: [{ t: 'Preparando as imagens', s: 'run' }, { t: 'Guardando a súmula no portal', s: 'wait' }, { t: 'Lendo com IA', s: 'wait' }], ctl: null, done: false };
  renderAdm();
  const st = S.reading;
  try {
    const pages = [];
    for (const f of files) { if (pages.length >= 4) break; if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) pages.push(...await pdfToPages(f, 4 - pages.length)); else pages.push(await imageToPage(f)); }
    if (!pages.length) throw { msg: 'Nenhuma imagem utilizável nos arquivos enviados.' };
    setStep(0, 'ok', `${pages.length} página${pages.length > 1 ? 's' : ''}`); setStep(1, 'run');
    const arquivos = [];
    if (S.cap.assets) for (const pg of pages) { try { const up = await S.cap.assets.upload(pg.blob, { type: 'image/jpeg' }); arquivos.push({ id: up.id }); } catch (e) { console.warn('upload', e); } }
    const sid = newId('s'); const base = { criadoEm: nowISO(), criadoPor: S.uid, arquivos, nomes: files.map((f) => f.name).slice(0, 4) };
    await dbSet('sumulas/' + sid, { ...base, status: 'lendo' });
    setStep(1, arquivos.length === pages.length ? 'ok' : 'warn', arquivos.length === pages.length ? '' : 'A imagem não pôde ser guardada; a conferência segue sem ela depois que você sair da tela.');
    let draft = null, bruto = null;
    if (S.cap.sample) {
      setStep(2, 'run', 'Pode levar até 2 minutos. O primeiro uso pede autorização.');
      try {
        const lim = await S.cap.sample.limits().catch(() => null);
        if (!lim || !lim.images) throw { code: 'images_unavailable' };
        const { blobs, desc } = await buildTiles(pages, Math.min(lim.images.maxCount || 1, 8));
        st.ctl = new AbortController(); renderAdm();
        bruto = await S.cap.sample.json(buildPrompt(desc), { images: blobs, modelTier: 'complex', signal: st.ctl.signal, cache: false });
        draft = draftFromAI(bruto);
        setStep(2, 'ok', `${draft.jogos.length} racha${draft.jogos.length > 1 ? 's' : ''}, ${draft.presentes.length} na lista de chegada, ${draft.assist.length} assistência${draft.assist.length === 1 ? '' : 's'}`);
      } catch (e) { setStep(2, 'err', sampleErrMsg(e)); }
    } else setStep(2, 'err', 'Leitura automática indisponível nesta visualização. Preencha a súmula na conferência.');
    st.ctl = null;
    if (!draft) draft = emptyDraft();
    await dbSet('sumulas/' + sid, { ...base, status: 'pendente', lidoPorIA: !!bruto, bruto: bruto ? JSON.stringify(bruto).slice(0, 60000) : null, rascunho: draft });
    await audit('Súmula enviada', 'sumula', sid, [`${pages.length} página(s)`, bruto ? 'Lida automaticamente; aguardando conferência' : 'Sem leitura automática; aguardando preenchimento'], null, null);
    S.reading = null;
    openEditor({ kind: 'sumula', sid, draft, arquivos, imgs: pages.map((p) => p.url) });
  } catch (e) {
    console.error(e); st.done = true; st.ctl = null;
    const i = st.steps.findIndex((s) => s.s === 'run'); if (i >= 0) st.steps[i].s = 'err';
    st.steps.push({ t: dbErr(e), s: 'err' }); renderAdm();
  }
}
/* ---------- conferência / edição de súmula ---------- */
function normRow(r, extra = {}) { return { key: r.key || newId('r'), pid: r.pid || null, nomeLido: r.nomeLido || '', match: r.match || (r.pid ? 'ok' : 'desconhecido'), duvida: !!r.duvida, nota: r.nota || '', incluido: !!r.incluido, ...extra }; }
function openEditor({ kind, sid = null, diaId = null, draft, arquivos = [], imgs = [], sbase = null }) {
  const d = Object.assign(emptyDraft(), clone(draft) || {});
  d.jogos = arr(d.jogos).map((j, i) => ({ ...emptyRacha(i + 1), ...j, placarA: intOrNull(j.placarA), placarB: intOrNull(j.placarB), contraA: nonneg(j.contraA), contraB: nonneg(j.contraB), placarCalc: arr(j.placarCalc), linhas: arr(j.linhas).map((r) => normRow(r, { time: r.time === 'B' ? 'B' : 'A', g: nonneg(r.g), gk: !!r.gk, gs: intOrNull(r.gs) })) }));
  if (!d.jogos.length) d.jogos = [emptyRacha(1)];
  d.presentes = arr(d.presentes).map((r) => normRow(r));
  d.filhos = [...new Set(arr(d.filhos).filter(isFilho))]; d.filhosLidos = arr(d.filhosLidos).map(String).slice(0, 20);
  d.assist = arr(d.assist).map((r) => normRow(r, { n: Math.max(1, nonneg(r.n)) }));
  d.cartoes = arr(d.cartoes).map((r) => normRow(r, { c: ['ca', 'cz', 'cv'].includes(r.c) ? r.c : 'ca' }));
  S.ed = { ...d, kind, sid, diaId, arquivos: arr(arquivos), imgs: imgs.length ? imgs : arr(arquivos).map((a) => '/_blob/' + a.id), sbase, tab: 0, avisosOk: false, saving: false, dirty: false, confirmRm: false, confirmClose: false };
  S.route = 'diretoria'; S.adm.tab = 'sumulas';
  if (!$('#adm-body')) renderAll(); else renderAdm();
  window.scrollTo(0, 0);
}
function openEditorSumula(sid) { const s = S.L.sumulas[sid]; if (!s) return; openEditor({ kind: 'sumula', sid, draft: s.rascunho || emptyDraft(), arquivos: arr(s.arquivos) }); }
function openEditorDia(id) {
  const d = S.L.dias[id]; if (!d) return;
  const ms = arr(d.matchIds).map((m) => [m, S.L.matches[m]]).filter((x) => x[1]).sort((a, b) => num(a[1].ordem) - num(b[1].ordem));
  const draft = {
    data: d.data, local: d.local || '', obs: d.obs || '', publica: !!d.sumula?.publica,
    presentes: arr(d.presentes).filter((pid) => !isFilho(pid)).map((pid) => ({ pid, match: 'ok' })), filhos: arr(d.filhos),
    assist: arr(d.assist).map((x) => ({ pid: x.pid, n: num(x.n), match: 'ok' })),
    cartoes: arr(d.cartoes).map((c) => ({ pid: c.pid, c: c.c, match: 'ok' })),
    jogos: ms.map(([mid, m], i) => ({ ...emptyRacha(i + 1), mid, hora: m.hora || '', tipo: m.tipo || 'racha', timeA: m.timeA, timeB: m.timeB, placarA: num(m.placarA), placarB: num(m.placarB), contraA: num(m.contraA), contraB: num(m.contraB), linhas: arr(m.jogadores).map((r) => ({ pid: r.pid, time: r.time, g: num(r.g), gk: !!r.gk, gs: r.gs ?? null, match: 'ok' })) })),
    ilegiveis: [], avisosIA: [],
  };
  openEditor({ kind: 'edicao', diaId: id, draft, arquivos: arr(d.sumula?.assetIds).map((a) => ({ id: a })) });
}
function draftOf(ed) { const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k]])); return clone(pick(ed, ['data', 'local', 'presentes', 'filhos', 'filhosLidos', 'assist', 'cartoes', 'obs', 'jogos', 'ilegiveis', 'avisosIA', 'publica'])); }
const tn = (j, t) => (t === 'A' ? j.timeA : j.timeB) || (t === 'A' ? 'Time A' : 'Time B');
function edIssues(ed) {
  const out = []; const err = (msg, ref) => out.push({ lvl: 'err', msg, ref }); const warn = (msg, ref) => out.push({ lvl: 'warn', msg, ref });
  if (!ed.data) err('Informe a data da súmula.', null);
  const jogaram = new Set(ed.jogos.flatMap((j) => j.linhas.map((r) => r.pid)).filter(Boolean));
  const seenP = new Set();
  for (const r of ed.presentes) {
    if (!r.pid) { err(`Lista de chegada: “${r.nomeLido || '(em branco)'}” não foi reconhecido. Escolha o jogador ou cadastre.${/\bfilh[oa]\b/i.test(r.nomeLido || '') ? ' Se for filho de jogador, tire da lista e cadastre em “Filhos dos jogadores presentes”.' : ''}`, { tab: 'dia', row: r.key }); continue; }
    if (isFilho(r.pid)) { err(`Lista de chegada: ${lp(r.pid)} é filho de jogador; tire da lista (ele fica em “Filhos dos jogadores presentes”).`, { tab: 'dia', row: r.key }); continue; }
    if (seenP.has(r.pid)) warn(`Lista de chegada: ${lp(r.pid)} aparece duas vezes.`, { tab: 'dia', row: r.key }); seenP.add(r.pid);
    if (r.match === 'sugerido') warn(`Lista de chegada: confira se “${r.nomeLido}” é ${lp(r.pid)}.`, { tab: 'dia', row: r.key });
  }
  if (!ed.jogos.length) err('A súmula precisa de pelo menos um racha.', null);
  ed.jogos.forEach((j, ji) => {
    const pre = `Racha ${ji + 1}: `; const tab = ji;
    if (j.placarA === null || j.placarB === null) err(pre + 'informe o placar dos dois times.', { tab });
    const ext = externo(j.tipo); const seen = new Map();
    for (const r of j.linhas) {
      if (!r.pid) { err(pre + `“${r.nomeLido || '(em branco)'}” não foi reconhecido. Escolha o jogador ou cadastre.`, { tab, row: r.key }); continue; }
      const nm = lp(r.pid);
      if (seen.has(r.pid)) { const o = seen.get(r.pid); err(pre + (o.time === r.time ? `${nm} aparece duas vezes no ${tn(j, r.time)}.` : `${nm} está nos dois times.`), { tab, row: r.key }); } else seen.set(r.pid, r);
      if (r.match === 'sugerido') warn(pre + `confira se “${r.nomeLido}” é ${nm}.`, { tab, row: r.key });
      if (r.duvida) warn(pre + `leitura duvidosa em ${nm}${r.nota ? ': ' + r.nota.replace(/[.\s]+$/, '') : ''}.`, { tab, row: r.key });
      if (S.L.players[r.pid] && S.L.players[r.pid].ativo === false) warn(pre + `${nm} está como inativo no cadastro.`, { tab, row: r.key });
      if (isFilho(r.pid) && j.tipo !== 'comemorativo') err(pre + `${nm} é filho de jogador: só pode ser escalado com o tipo “Comemorativo”.`, { tab, row: r.key });
    }
    if (j.tipo === 'comemorativo') { if (!j.linhas.length) warn(pre + 'racha comemorativo sem ninguém escalado.', { tab }); return; }
    for (const t of ['A', 'B']) {
      if (ext && t === 'B') { if (j.linhas.some((r) => r.time === 'B')) warn(pre + 'em amistoso ou torneio o lado B é o adversário; jogadores listados nele contam nas estatísticas.', { tab }); continue; }
      const rows = j.linhas.filter((r) => r.time === t); const pl = j['placar' + t]; const opp = t === 'A' ? j.placarB : j.placarA;
      if (!rows.length) { err(pre + `${tn(j, t)} sem jogadores.`, { tab }); continue; }
      const g = rows.reduce((s, r) => s + num(r.g), 0) + num(j['contra' + t]);
      if (pl !== null && g !== pl) warn(pre + `${tn(j, t)}: gols anotados (${g}) diferentes do placar (${pl}).`, { tab });
      const gks = rows.filter((r) => r.gk);
      if (!gks.length) warn(pre + `${tn(j, t)} sem goleiro marcado.`, { tab });
      else if (gks.length > 1) {
        if (gks.some((r) => r.gs === null)) warn(pre + `${tn(j, t)} tem ${gks.length} goleiros: informe quantos gols cada um sofreu.`, { tab });
        else if (opp !== null && gks.reduce((s, r) => s + num(r.gs), 0) !== opp) warn(pre + `${tn(j, t)}: gols sofridos pelos goleiros não somam ${opp}.`, { tab });
      }
      if (rows.length < 5 || rows.length > 13) warn(pre + `${tn(j, t)} com ${rows.length} jogadores (o estatuto prevê 8 por time, goleiro incluído).`, { tab });
    }
    if (j.placarCalc.length) warn(pre + 'o placar não estava legível e foi calculado pela soma dos gols.', { tab });
  });
  const totG = ed.jogos.reduce((s, j) => s + num(j.placarA) + num(j.placarB), 0); const totA = ed.assist.reduce((s, x) => s + num(x.n), 0);
  const seenA = new Set();
  for (const x of ed.assist) {
    if (!x.pid) { err(`Assistências: “${x.nomeLido || '(em branco)'}” não foi reconhecido.`, { tab: 'dia', row: x.key }); continue; }
    if (isFilho(x.pid)) { err(`Assistências: ${lp(x.pid)} é filho de jogador; assistências do comemorativo não contam.`, { tab: 'dia', row: x.key }); continue; }
    if (seenA.has(x.pid)) warn(`Assistências: ${lp(x.pid)} aparece duas vezes; as quantidades serão somadas.`, { tab: 'dia', row: x.key }); seenA.add(x.pid);
    if (x.match === 'sugerido') warn(`Assistências: confira se “${x.nomeLido}” é ${lp(x.pid)}.`, { tab: 'dia', row: x.key });
    if (x.duvida) warn(`Assistências: leitura duvidosa em ${lp(x.pid)}${x.nota ? ': ' + x.nota.replace(/[.\s]+$/, '') : ''}.`, { tab: 'dia', row: x.key });
    if (!jogaram.has(x.pid)) warn(`Assistências: ${lp(x.pid)} não aparece em nenhum racha deste dia.`, { tab: 'dia', row: x.key });
  }
  if (totA > totG) warn(`Há ${totA} assistências para ${totG} gols no dia.`, { tab: 'dia' });
  for (const c of ed.cartoes) if (!c.pid) err(`Cartões: “${c.nomeLido || '(em branco)'}” não foi reconhecido.`, { tab: 'dia', row: c.key });
  for (const t of arr(ed.ilegiveis)) warn('Trecho ilegível na leitura: ' + t, null);
  for (const t of arr(ed.avisosIA)) warn('Leitura: ' + t, null);
  if (ed.data) { const dup = Object.entries(S.L.dias || {}).find(([id, d]) => d.data === ed.data && id !== ed.diaId); if (dup) warn(`Já existe súmula validada em ${fmtDate(ed.data)}. Confira se não é a mesma folha.`, null); }
  return out;
}
function issuesHTML() {
  const iss = edIssues(S.ed); const e = iss.filter((i) => i.lvl === 'err').length, w = iss.length - e;
  if (!iss.length) return '<div class="issues"><h4 style="color:var(--ok)">Nenhuma inconsistência encontrada</h4></div>';
  return `<div class="issues ${e ? 'has-err' : ''}"><h4>${[e ? `${e} erro${e > 1 ? 's' : ''} para corrigir` : '', w ? `${w} aviso${w > 1 ? 's' : ''} para conferir` : ''].filter(Boolean).join(' · ')}</h4>${iss.map((i) => `<div class="issue ${i.lvl}"><span class="badge">${i.lvl === 'err' ? 'Erro' : 'Aviso'}</span><span class="grow">${esc(i.msg)}</span>${i.ref ? `<button class="link" data-act="ed-goto" data-tab="${i.ref.tab}" data-row="${esc(i.ref.row || '')}">ver</button>` : ''}</div>`).join('')}</div>`;
}
function edActionsHTML() {
  const ed = S.ed; const iss = edIssues(ed); const ne = iss.filter((i) => i.lvl === 'err').length, nw = iss.length - ne;
  const ok = !ne && (!nw || ed.avisosOk) && !ed.saving;
  if (ed.confirmClose) return `<span class="grow">Sair sem salvar as alterações?</span><button class="btn btn-danger" data-act="ed-close-yes">Sair sem salvar</button><button class="btn" data-act="ed-close-no">Continuar editando</button>`;
  return `${nw ? `<label class="check"><input type="checkbox" id="ed-ok" data-ef="avisosOk" ${ed.avisosOk ? 'checked' : ''}> Conferi os avisos com a súmula</label>` : '<span class="grow"></span>'}
    ${ed.arquivos.length ? `<label class="check" style="margin-right:0"><input type="checkbox" id="ed-publica" data-ef="publica" ${ed.publica ? 'checked' : ''}> Foto visível aos integrantes</label>` : ''}
    ${ed.kind === 'sumula' ? `<button class="btn" data-act="ed-draft" ${ed.saving ? 'disabled' : ''}>Salvar conferência</button>` : ''}
    <button class="btn" data-act="ed-save" data-pub="0" ${ok ? '' : 'disabled'}>${ed.kind === 'edicao' ? 'Salvar' : 'Validar'}</button>
    <button class="btn btn-primary" data-act="ed-save" data-pub="1" ${ok ? '' : 'disabled'}>${ed.saving ? 'Salvando…' : ed.kind === 'edicao' ? 'Salvar e publicar' : 'Validar e publicar'}</button>`;
}
function stepperHTML(a, v, label) { const at = Object.entries(a).map(([k, x]) => `data-${k}="${esc(x)}"`).join(' '); return `<span class="stepper"><button type="button" ${at} data-d="-1" aria-label="Diminuir ${esc(label || '')}">−</button><b>${v}</b><button type="button" ${at} data-d="1" aria-label="Aumentar ${esc(label || '')}">+</button>${label ? `<small>${esc(label)}</small>` : ''}</span>`; }
function playerOptions(sel, exclude, comFilhos) {
  const ps = livePlayersList().sort((a, b) => a.apelido.localeCompare(b.apelido, 'pt'));
  const keep = (p) => !exclude || !exclude.has(p.id) || p.id === sel;
  const o = (p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.apelido)}${p.posicao === 'Goleiro' ? ' (goleiro)' : ''}</option>`;
  const at = ps.filter((p) => p.ativo && keep(p)), ina = ps.filter((p) => !p.ativo && keep(p));
  const fs = comFilhos || isFilho(sel) ? filhosList().filter((f) => keep(f) && (comFilhos || f.id === sel)) : [];
  return `${sel === undefined ? '' : `<option value="" ${!sel ? 'selected' : ''}>— escolher jogador —</option>`}${fs.length ? `<optgroup label="Filhos dos jogadores">${fs.map((f) => `<option value="${esc(f.id)}" ${f.id === sel ? 'selected' : ''}>${esc(lp(f.id))}</option>`).join('')}</optgroup>` : ''}${at.map(o).join('')}${ina.length ? `<optgroup label="Inativos">${ina.map(o).join('')}</optgroup>` : ''}`;
}
function paiOptions(sel) { return `<option value="">— filho de quem? —</option>${livePlayersList().filter((p) => p.ativo).sort((a, b) => a.apelido.localeCompare(b.apelido, 'pt')).map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.apelido)}</option>`).join('')}`; }
async function criarFilho(nome, pai) {
  nome = titleCase(str(nome)).slice(0, 40); if (!nome) throw { msg: 'Digite o nome do filho.' }; if (!pai || !S.L.players?.[pai]) throw { msg: 'Escolha de quem é filho.' };
  const ex = filhosList().find((f) => norm(f.nome) === norm(nome) && f.pai === pai); if (ex) return ex.id;
  const id = 'f_' + (norm(nome).replace(/[^a-z0-9]/g, '') || 'filho').slice(0, 30) + '_' + Math.random().toString(36).slice(2, 5);
  const doc = { nome, pai, ativo: true, criadoEm: nowISO() };
  await dbSet('filhos/' + id, doc); S.L.filhos = { ...(S.L.filhos || {}), [id]: doc };
  await audit('Filho de jogador cadastrado', 'filho', id, [`${nome}, filho do ${lp(pai)}`], null, doc); await markChanged();
  return id;
}
function rowExtras(r, list) {
  const show = r.nomeLido && (r.match !== 'ok' || norm(r.nomeLido) !== norm(lp(r.pid)));
  return `${show ? `<span class="lido">na súmula: “${esc(r.nomeLido)}”</span>` : ''}${!r.pid && r.nomeLido ? `<button class="link" data-act="ed-cad" data-list="${list}" data-row="${r.key}">Cadastrar “${esc(titleCase(r.nomeLido))}”</button>` : ''}${r.nota ? `<span class="nota">${esc(r.nota)}</span>` : ''}`;
}
function teamEd(j, t) {
  const rows = j.linhas.filter((r) => r.time === t); const contra = num(j['contra' + t]);
  const g = rows.reduce((s, r) => s + num(r.g), 0) + contra; const gkN = rows.filter((r) => r.gk).length;
  return `<section class="team-ed ${t === 'A' ? 'a' : 'b'}">
    <div class="team-head"><input class="team-name" id="ed-nome-${t}" data-jf="time${t}" value="${esc(j['time' + t])}" aria-label="Nome do time"><label class="placar"><span>Placar</span><input type="number" min="0" max="99" inputmode="numeric" id="ed-placar-${t}" data-jf="placar${t}" value="${j['placar' + t] ?? ''}"></label></div>
    <p class="team-sum" id="ed-sum-${t}">${rows.length} jogador${rows.length === 1 ? '' : 'es'} · gols anotados: <b>${g}</b>${contra ? ` (${contra} contra)` : ''}</p>
    <div class="prows">${rows.map((r) => `<div class="prow m-${r.match} ${r.duvida ? 'duv' : ''}" id="row-${r.key}">
      <div class="prow-name"><select id="ed-p-${r.key}" data-rf="pid" data-list="linhas" data-row="${r.key}" aria-label="Jogador">${playerOptions(r.pid, undefined, j.tipo === 'comemorativo')}</select>${rowExtras(r, 'linhas')}</div>
      <div class="prow-stats">${stepperHTML({ act: 'ed-step', list: 'linhas', row: r.key, f: 'g' }, r.g, 'gols')}
        <button type="button" class="gkbtn ${r.gk ? 'on' : ''}" data-act="ed-gk" data-row="${r.key}" aria-pressed="${r.gk}">Goleiro</button>
        ${r.gk && gkN > 1 ? `<label class="gs"><span>Sofreu</span><input type="number" min="0" id="ed-gs-${r.key}" data-rf="gs" data-list="linhas" data-row="${r.key}" value="${r.gs ?? ''}"></label>` : ''}
        <button type="button" class="icon-btn" data-act="ed-rm" data-list="linhas" data-row="${r.key}" aria-label="Remover do time">×</button></div></div>`).join('') || '<p class="note">Nenhum jogador neste time.</p>'}</div>
    <select class="inp" id="ed-add-${t}" data-chg="ed-add" data-team="${t}" aria-label="Adicionar jogador"><option value="">+ Adicionar ${j.tipo === 'comemorativo' ? 'jogador ou filho' : 'jogador'}…</option>${playerOptions(undefined, new Set(j.linhas.map((r) => r.pid)), j.tipo === 'comemorativo')}</select>
    ${j.tipo === 'comemorativo' ? `<div class="row filho-add"><input class="inp grow" id="ed-fnome-${t}" placeholder="Filho novo: nome" maxlength="40" style="width:auto"><select class="inp" id="ed-fpai-${t}" aria-label="Filho de quem">${paiOptions()}</select><button type="button" class="btn btn-sm" data-act="ed-filho-novo" data-team="${t}">Cadastrar filho e incluir</button></div>` : ''}
    <div class="row"><input class="inp grow" id="ed-new-${t}" placeholder="Não está no cadastro? Digite o apelido" style="width:auto"><button type="button" class="btn btn-sm" data-act="ed-new" data-team="${t}">Cadastrar e incluir</button></div>
    <div class="row small" style="justify-content:space-between"><span class="muted">Gol contra a favor do ${esc(tn(j, t))}</span>${stepperHTML({ act: 'ed-contra', team: t }, contra, '')}</div>
  </section>`;
}
function edRachaHTML(j) {
  return `<div class="row" style="align-items:flex-end"><label class="field" style="width:210px"><span>Tipo</span><select id="ed-tipo" data-jf="tipo">${[['racha', 'Racha (interno)'], ['comemorativo', 'Comemorativo, com os filhos (não conta)'], ['amistoso', 'Amistoso'], ['torneio', 'Torneio / campeonato']].map(([v, l]) => `<option value="${v}" ${j.tipo === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field" style="width:120px"><span>Hora (opcional)</span><input type="time" id="ed-hora" data-jf="hora" value="${esc(j.hora || '')}"></label>
    ${S.ed.jogos.length > 1 ? (S.ed.confirmRm ? `<span class="confirm" style="flex-basis:auto;margin-left:auto">Remover este racha?<button class="btn btn-sm btn-danger" data-act="ed-rm-racha-yes">Remover</button><button class="btn btn-sm" data-act="ed-rm-racha-no">Cancelar</button></span>` : '<button class="btn btn-sm btn-ghost" style="margin-left:auto" data-act="ed-rm-racha">Remover este racha</button>') : ''}</div>
    <div class="ed-teams">${teamEd(j, 'A')}${teamEd(j, 'B')}</div>`;
}
function edDiaHTML() {
  const ed = S.ed; const jogaram = new Set(ed.jogos.flatMap((j) => j.linhas.map((r) => r.pid)).filter(Boolean)); const naLista = new Set(ed.presentes.map((r) => r.pid));
  const faltam = [...jogaram].filter((p) => !naLista.has(p) && !isFilho(p));
  const filhosJogaram = [...new Set(ed.jogos.filter((j) => j.tipo === 'comemorativo').flatMap((j) => j.linhas.map((r) => r.pid)).filter(isFilho))];
  const filhosDia = [...new Set([...ed.filhos, ...filhosJogaram])];
  return `<section class="card stack"><div class="card-head" style="margin:0"><h3 class="h3">Presença por ordem de chegada</h3><span class="note">${ed.presentes.length} na lista</span></div>
    <div class="prows">${ed.presentes.map((r, i) => `<div class="prow m-${r.match}" id="row-${r.key}"><div class="prow-name"><b class="num" style="min-width:24px">${String(i + 1).padStart(2, '0')}</b><select id="ed-p-${r.key}" data-rf="pid" data-list="presentes" data-row="${r.key}" aria-label="Atleta ${i + 1}">${playerOptions(r.pid)}</select>${rowExtras(r, 'presentes')}<span class="row" style="gap:0;margin-left:auto"><button type="button" class="icon-btn" data-act="ed-move" data-row="${r.key}" data-d="-1" aria-label="Subir">↑</button><button type="button" class="icon-btn" data-act="ed-move" data-row="${r.key}" data-d="1" aria-label="Descer">↓</button><button type="button" class="icon-btn" data-act="ed-rm" data-list="presentes" data-row="${r.key}" aria-label="Remover da lista">×</button></span></div></div>`).join('') || '<p class="note">Lista de chegada vazia.</p>'}</div>
    <select class="inp" id="ed-add-pres" data-chg="ed-add-list" data-list="presentes" aria-label="Adicionar à lista de chegada"><option value="">+ Adicionar à lista de chegada…</option>${playerOptions(undefined, naLista)}</select>
    ${faltam.length ? `<div class="callout">${faltam.length} jogador${faltam.length > 1 ? 'es jogaram e não estão' : ' jogou e não está'} na lista (em geral goleiros e quem chegou depois): ${esc(faltam.map(lp).join(', '))}. A presença conta do mesmo jeito.</div>` : ''}
  </section>
  <section class="card stack filhos-ed"><div class="card-head" style="margin:0"><h3 class="h3">Filhos dos jogadores presentes</h3><span class="note">${filhosDia.length} · não contam nos rankings</span></div>
    <p class="note">Para o racha comemorativo (dia dos pais, último do ano). Os filhos ficam fora da lista de chegada e do cadastro de jogadores.</p>
    ${filhosDia.length ? `<div class="chips">${filhosDia.map((fid) => `<span class="chip">${esc(lp(fid))}${filhosJogaram.includes(fid) ? ' · jogou' : `<button type="button" class="chip-x" data-act="ed-filho-rm" data-id="${esc(fid)}" aria-label="Tirar ${esc(lp(fid))}">×</button>`}</span>`).join('')}</div>` : ''}
    ${ed.filhosLidos.length ? `<div class="callout warn">Lidos na súmula e ainda sem cadastro: ${ed.filhosLidos.map((n) => `<b>${esc(n)}</b> <button type="button" class="link" data-act="ed-filho-lido-ok" data-lido="${esc(n)}">ignorar</button>`).join(' · ')}. Cadastre abaixo com o nome e o pai.</div>` : ''}
    <select class="inp" id="ed-add-filho" data-chg="ed-add-filho" aria-label="Adicionar filho presente"><option value="">+ Adicionar filho presente…</option>${filhosList().filter((f) => !filhosDia.includes(f.id)).map((f) => `<option value="${esc(f.id)}">${esc(lp(f.id))}</option>`).join('')}</select>
    <div class="row filho-add"><input class="inp grow" id="ed-fdnome" placeholder="Filho novo: nome" maxlength="40" style="width:auto"><select class="inp" id="ed-fdpai" aria-label="Filho de quem">${paiOptions()}</select><button type="button" class="btn btn-sm" data-act="ed-filho-dia" data-lido="${esc(ed.filhosLidos[0] || '')}">Cadastrar filho</button></div>
  </section>
  <section class="card stack"><h3 class="h3">Assistências do dia</h3>
    <div class="prows">${ed.assist.map((x) => `<div class="prow m-${x.match} ${x.duvida ? 'duv' : ''}" id="row-${x.key}"><div class="prow-name"><select id="ed-p-${x.key}" data-rf="pid" data-list="assist" data-row="${x.key}" aria-label="Jogador">${playerOptions(x.pid)}</select>${rowExtras(x, 'assist')}</div><div class="prow-stats">${stepperHTML({ act: 'ed-step', list: 'assist', row: x.key, f: 'n' }, x.n, 'assist.')}<button type="button" class="icon-btn" data-act="ed-rm" data-list="assist" data-row="${x.key}" aria-label="Remover assistência">×</button></div></div>`).join('') || '<p class="note">Nenhuma assistência anotada.</p>'}</div>
    <select class="inp" id="ed-add-ast" data-chg="ed-add-list" data-list="assist" aria-label="Adicionar assistência"><option value="">+ Adicionar assistência…</option>${playerOptions(undefined, new Set(ed.assist.map((x) => x.pid)))}</select>
  </section>
  <section class="card stack"><h3 class="h3">Cartões</h3>
    <div class="prows">${ed.cartoes.map((c) => `<div class="prow m-${c.match}" id="row-${c.key}"><div class="prow-name"><select id="ed-p-${c.key}" data-rf="pid" data-list="cartoes" data-row="${c.key}" aria-label="Jogador">${playerOptions(c.pid)}</select><select id="ed-c-${c.key}" data-rf="c" data-list="cartoes" data-row="${c.key}" aria-label="Cartão" style="flex:0 1 200px">${Object.entries(CARD_NOMES).map(([k, l]) => `<option value="${k}" ${c.c === k ? 'selected' : ''}>${l}</option>`).join('')}</select>${rowExtras(c, 'cartoes')}<button type="button" class="icon-btn" data-act="ed-rm" data-list="cartoes" data-row="${c.key}" aria-label="Remover cartão">×</button></div></div>`).join('') || '<p class="note">Nenhum cartão.</p>'}</div>
    <select class="inp" id="ed-add-card" data-chg="ed-add-list" data-list="cartoes" aria-label="Adicionar cartão"><option value="">+ Adicionar cartão…</option>${playerOptions(undefined)}</select>
  </section>
  <label class="field"><span>Observações do árbitro e da diretoria</span><textarea id="ed-obs" data-ef="obs" rows="3">${esc(ed.obs)}</textarea></label>`;
}
function edTabsHTML() {
  const ed = S.ed;
  return ed.jogos.map((j, i) => `<button class="chip" data-act="ed-tab" data-k="${i}" aria-pressed="${ed.tab === i}">Racha ${i + 1}${j.placarA !== null && j.placarB !== null ? ` · ${j.placarA}×${j.placarB}` : ''}</button>`).join('')
    + `<button class="chip" data-act="ed-tab" data-k="dia" aria-pressed="${ed.tab === 'dia'}">Presença, assistências e cartões</button><button class="chip" data-act="ed-add-racha">+ Racha</button>`;
}
function edHTML() {
  const ed = S.ed;
  const title = ed.kind === 'edicao' ? 'Editar súmula' : ed.kind === 'nova' ? 'Lançar súmula' : 'Conferir súmula';
  const sub = ed.kind === 'sumula' ? 'Compare com a foto. Nada entra nos rankings antes da validação.' : ed.kind === 'edicao' ? 'Cada alteração fica no histórico, com o valor anterior e o novo.' : 'Preencha a partir da súmula em papel.';
  if (typeof ed.tab === 'number' && !ed.jogos[ed.tab]) ed.tab = 0;
  return `<div class="ed stack" id="ed">
    <div class="ed-top"><button class="btn btn-ghost" data-act="ed-close">← Voltar</button><div class="grow"><h2 class="sec-title" style="font-size:28px">${title}</h2><span class="note">${sub}</span></div></div>
    <div class="ed-grid ${ed.imgs.length ? '' : 'noimg'}">
      ${ed.imgs.length ? `<aside class="imgpane" aria-label="Foto da súmula">${ed.imgs.map((u, i) => `<button class="imgthumb" data-act="zoom-src" data-src="${esc(u)}"><img src="${esc(u)}" alt="Súmula, página ${i + 1}" data-fallback></button>`).join('')}<p class="note">Toque na foto para ampliar.</p></aside>` : ''}
      <div class="ed-main">
        <div class="ed-meta" style="grid-template-columns:170px minmax(0,1fr)"><label class="field"><span>Data da súmula</span><input type="date" id="ed-data" data-ef="data" value="${esc(ed.data)}"></label><label class="field"><span>Local</span><input id="ed-local" data-ef="local" value="${esc(ed.local)}"></label></div>
        <div class="jtabs" id="ed-tabs">${edTabsHTML()}</div>
        <div id="ed-issues">${issuesHTML()}</div>
        <div id="ed-body" class="stack">${ed.tab === 'dia' ? edDiaHTML() : edRachaHTML(ed.jogos[ed.tab])}</div>
        <div class="ed-actions" id="ed-actions">${edActionsHTML()}</div>
      </div>
    </div></div>`;
}
function refreshEd(full) {
  if (!S.ed) return;
  if (full) { const b = $('#ed-body'); if (b) b.innerHTML = S.ed.tab === 'dia' ? edDiaHTML() : edRachaHTML(S.ed.jogos[S.ed.tab]); }
  const i = $('#ed-issues'); if (i) i.innerHTML = issuesHTML();
  const a = $('#ed-actions'); if (a) a.innerHTML = edActionsHTML();
  const t = $('#ed-tabs'); if (t) t.innerHTML = edTabsHTML();
  if (!full && typeof S.ed.tab === 'number') { const j = S.ed.jogos[S.ed.tab]; for (const tm of ['A', 'B']) { const el = $('#ed-sum-' + tm); if (el && j) { const rows = j.linhas.filter((r) => r.time === tm); const c = num(j['contra' + tm]); el.innerHTML = `${rows.length} jogador${rows.length === 1 ? '' : 'es'} · gols anotados: <b>${rows.reduce((s, r) => s + num(r.g), 0) + c}</b>${c ? ` (${c} contra)` : ''}`; } } }
}
function edList(list) { const ed = S.ed; return list === 'linhas' ? (ed.jogos[ed.tab]?.linhas || []) : ed[list]; }
function edFind(list, key) { if (list === 'linhas') { for (const j of S.ed.jogos) { const r = j.linhas.find((x) => x.key === key); if (r) return r; } return null; } return arr(S.ed[list]).find((x) => x.key === key) || null; }
async function edCreatePlayer(apelido) {
  apelido = titleCase(str(apelido)); if (!apelido) throw { msg: 'Digite o apelido do jogador.' };
  const ex = livePlayersList().find((p) => norm(p.apelido) === norm(apelido)); if (ex) return ex.id;
  const id = pidDe(apelido);
  const doc = { apelido, nome: '', camisa: '', posicao: '', ingresso: '', ativo: true, aliases: [], foto: '', criadoEm: nowISO() };
  await dbSet('players/' + id, doc); S.L.players[id] = doc;
  await audit('Jogador cadastrado', 'jogador', id, [`${apelido} (cadastrado durante a conferência de súmula)`], null, doc);
  return id;
}
function mergeAssist(list) { const m = new Map(); for (const x of list) if (x.pid) m.set(x.pid, (m.get(x.pid) || 0) + Math.max(1, num(x.n))); return [...m.entries()].map(([pid, n]) => ({ pid, n })); }
function diffMatch(a, b) {
  const out = []; const f = (k, l) => { if (String(a[k] ?? '') !== String(b[k] ?? '')) out.push(`${l}: ${a[k] || '—'} → ${b[k] || '—'}`); };
  f('tipo', 'Tipo'); f('timeA', 'Nome do time A'); f('timeB', 'Nome do time B'); f('hora', 'Hora');
  if (num(a.placarA) !== num(b.placarA) || num(a.placarB) !== num(b.placarB)) out.push(`Placar: ${num(a.placarA)}×${num(a.placarB)} → ${num(b.placarA)}×${num(b.placarB)}`);
  if (num(a.contraA) !== num(b.contraA) || num(a.contraB) !== num(b.contraB)) out.push(`Gols contra: ${num(a.contraA)}/${num(a.contraB)} → ${num(b.contraA)}/${num(b.contraB)}`);
  const key = (r) => r.pid + '|' + r.time; const ma = new Map(arr(a.jogadores).map((r) => [key(r), r])), mb = new Map(arr(b.jogadores).map((r) => [key(r), r]));
  for (const [k, r] of mb) if (!ma.has(k)) out.push(`Entrou: ${lp(r.pid)} (${r.time === 'A' ? b.timeA : b.timeB})${num(r.g) ? `, ${num(r.g)} gol(s)` : ''}`);
  for (const [k, r] of ma) if (!mb.has(k)) out.push(`Saiu: ${lp(r.pid)} (${r.time === 'A' ? a.timeA : a.timeB})`);
  for (const [k, r] of mb) { const o = ma.get(k); if (!o) continue; if (num(o.g) !== num(r.g)) out.push(`${lp(r.pid)}: gols ${num(o.g)} → ${num(r.g)}`); if (!!o.gk !== !!r.gk) out.push(`${lp(r.pid)}: ${r.gk ? 'marcado' : 'desmarcado'} como goleiro`); if ((o.gs ?? null) !== (r.gs ?? null)) out.push(`${lp(r.pid)}: gols sofridos ${o.gs ?? 'automático'} → ${r.gs ?? 'automático'}`); }
  return out;
}
function diffDia(a, b) {
  const out = [];
  if (a.data !== b.data) out.push(`Data: ${fmtDate(a.data)} → ${fmtDate(b.data)}`);
  if ((a.local || '') !== (b.local || '')) out.push(`Local: ${a.local || '—'} → ${b.local || '—'}`);
  const pa = arr(a.presentes), pb = arr(b.presentes);
  for (const p of pb) if (!pa.includes(p)) out.push(`Presença incluída: ${lp(p)}`);
  for (const p of pa) if (!pb.includes(p)) out.push(`Presença removida: ${lp(p)}`);
  if (pa.length === pb.length && pa.some((p, i) => pb[i] !== p) && pa.every((p) => pb.includes(p))) out.push('Ordem de chegada alterada');
  const am = new Map(arr(a.assist).map((x) => [x.pid, num(x.n)])), bm = new Map(arr(b.assist).map((x) => [x.pid, num(x.n)]));
  for (const pid of new Set([...am.keys(), ...bm.keys()])) { const x = am.get(pid) || 0, y = bm.get(pid) || 0; if (x !== y) out.push(`${lp(pid)}: assistências ${x} → ${y}`); }
  const ck = (c) => c.pid + '|' + c.c; const ca = arr(a.cartoes).map(ck), cb = arr(b.cartoes).map(ck);
  for (const k of cb) if (!ca.includes(k)) out.push(`Cartão incluído: ${lp(k.split('|')[0])} (${CARD_NOMES[k.split('|')[1]]})`);
  for (const k of ca) if (!cb.includes(k)) out.push(`Cartão removido: ${lp(k.split('|')[0])} (${CARD_NOMES[k.split('|')[1]]})`);
  if ((a.obs || '') !== (b.obs || '')) out.push('Observações alteradas');
  if (!!a.sumula?.publica !== !!b.sumula?.publica) out.push(b.sumula?.publica ? 'Foto liberada para os integrantes' : 'Foto escondida dos integrantes');
  return out;
}
async function learnAliases(ed) {
  const add = {};
  const consider = (r) => { if (!r.pid || !r.nomeLido || !['manual', 'sugerido'].includes(r.match)) return; const p = S.L.players[r.pid]; if (!p) return; const names = [p.apelido, p.nome, ...arr(p.aliases)].map(norm); const n = norm(r.nomeLido); if (!n || names.includes(n)) return; (add[r.pid] ||= new Set()).add(str(r.nomeLido)); };
  ed.jogos.forEach((j) => j.linhas.forEach(consider)); ed.presentes.forEach(consider); ed.assist.forEach(consider); ed.cartoes.forEach(consider);
  const lines = [];
  for (const [pid, set] of Object.entries(add)) { const p = clone(S.L.players[pid]); p.aliases = [...new Set([...arr(p.aliases), ...set])].slice(0, 24); await dbSet('players/' + pid, p); lines.push(`${p.apelido}: ${[...set].join(', ')}`); }
  if (lines.length) await audit('Grafias aprendidas na conferência', 'jogador', '', lines, null, null);
}
async function edSaveDraft(silent) {
  const ed = S.ed; if (!ed || ed.kind !== 'sumula') return;
  const cur = S.L.sumulas[ed.sid] ? clone(S.L.sumulas[ed.sid]) : clone(ed.sbase || {});
  await dbSet('sumulas/' + ed.sid, { ...cur, status: 'pendente', rascunho: draftOf(ed), conferidoEm: nowISO() });
  ed.dirty = false; if (!silent) toast('Conferência salva. A súmula continua na fila até ser validada.');
}
async function edSave(publicar) {
  const ed = S.ed; const iss = edIssues(ed);
  if (iss.some((i) => i.lvl === 'err')) return toast('Corrija os itens marcados como erro antes de validar.', 'err');
  if (iss.some((i) => i.lvl === 'warn') && !ed.avisosOk) return toast('Marque “Conferi os avisos com a súmula” para validar.', 'err');
  ed.saving = true; refreshEd();
  try {
    const diaId = ed.diaId || ('d_' + ed.data.replace(/-/g, '') + '_' + Math.random().toString(36).slice(2, 6));
    const beforeDia = ed.diaId ? clone(S.L.dias[ed.diaId]) : null;
    const beforeIds = arr(beforeDia?.matchIds);
    const matchIds = []; const resumo = [];
    for (let i = 0; i < ed.jogos.length; i++) {
      const j = ed.jogos[i]; const id = j.mid || newId('m'); const before = j.mid ? clone(S.L.matches[j.mid]) : null;
      const doc = {
        dia: diaId, data: ed.data, hora: j.hora || '', ordem: i + 1, local: ed.local || '', tipo: j.tipo || 'racha', timeA: str(j.timeA) || 'Azul', timeB: str(j.timeB) || 'Vermelho',
        placarA: num(j.placarA), placarB: num(j.placarB), contraA: num(j.contraA), contraB: num(j.contraB),
        jogadores: j.linhas.filter((r) => r.pid).map((r) => ({ pid: r.pid, time: r.time, g: num(r.g), a: 0, gk: !!r.gk, gs: r.gk && r.gs !== null ? num(r.gs) : null })),
        criadoEm: before?.criadoEm || nowISO(), criadoPor: before?.criadoPor || S.uid, atualizadoEm: nowISO(), atualizadoPor: S.uid,
      };
      await dbSet('matches/' + id, doc); matchIds.push(id);
      if (before) { const dif = diffMatch(before, doc); if (dif.length) await audit('Racha editado', 'racha', id, [`${fmtDate(ed.data)} · Racha ${i + 1}`, ...dif], before, doc); }
      resumo.push(`Racha ${i + 1}: ${doc.timeA} ${doc.placarA} × ${doc.placarB} ${doc.timeB}`);
    }
    for (const id of beforeIds) if (!matchIds.includes(id) && S.L.matches[id]) { const m = clone(S.L.matches[id]); await dbDel('matches/' + id); await audit('Racha removido', 'racha', id, [`${fmtDate(m.data)} · ${m.timeA} ${num(m.placarA)} × ${num(m.placarB)} ${m.timeB}`], m, null); }
    const dia = {
      data: ed.data, local: ed.local || '', presentes: [...new Set(ed.presentes.map((r) => r.pid).filter((p) => p && !isFilho(p)))], filhos: [...new Set([...arr(ed.filhos), ...ed.jogos.filter((j) => j.tipo === 'comemorativo').flatMap((j) => j.linhas.map((r) => r.pid))].filter(isFilho))], assist: mergeAssist(ed.assist),
      cartoes: ed.cartoes.filter((c) => c.pid).map((c) => ({ pid: c.pid, c: c.c })), obs: ed.obs || '',
      sumula: { assetIds: ed.arquivos.map((a) => a.id), publica: !!ed.publica }, matchIds,
      origem: beforeDia?.origem || (ed.sid ? { sumula: ed.sid } : { manual: true }),
      criadoEm: beforeDia?.criadoEm || nowISO(), criadoPor: beforeDia?.criadoPor || S.uid, atualizadoEm: nowISO(), atualizadoPor: S.uid,
    };
    await dbSet('dias/' + diaId, dia);
    const notas = [...ed.assist, ...ed.presentes, ...ed.cartoes, ...ed.jogos.flatMap((j) => j.linhas)].filter((r) => r.incluido && r.pid).map((r) => `${lp(r.pid)}: ${r.nota || 'inclusão manual'}`);
    if (beforeDia) { const dif = diffDia(beforeDia, dia); if (dif.length) await audit('Súmula editada', 'sumula', diaId, [fmtDate(ed.data), ...dif], beforeDia, dia); }
    else await audit(ed.sid ? 'Súmula validada' : 'Súmula lançada sem foto', 'sumula', diaId, [`${fmtDate(ed.data)} · ${matchIds.length} racha(s) · ${dia.presentes.length} na lista de chegada · ${dia.assist.reduce((s, x) => s + x.n, 0)} assistência(s)`, ...resumo, ...notas.map((n) => 'Inclusão manual: ' + n)], null, dia);
    await learnAliases(ed);
    if (ed.sid) { const cur = S.L.sumulas[ed.sid] ? clone(S.L.sumulas[ed.sid]) : clone(ed.sbase || {}); await dbSet('sumulas/' + ed.sid, { ...cur, status: 'validada', diaId, validadaEm: nowISO(), validadaPor: S.uid, rascunho: draftOf(ed) }); }
    await markChanged();
    const data = ed.data; S.ed = null;
    if (publicar) { renderAdm(); await publishPortal(`Súmula de ${fmtDate(data)} validada e publicada. Os rankings já foram recalculados.`); }
    else { toast('Súmula salva. Os integrantes só veem depois que você publicar o portal.'); renderAdm(); }
  } catch (e) { console.error(e); if (S.ed) { S.ed.saving = false; refreshEd(); } toast(dbErr(e), 'err'); }
}
async function deleteDia(id) {
  const d = clone(S.L.dias[id]); if (!d) return;
  for (const m of arr(d.matchIds)) if (S.L.matches[m]) await dbDel('matches/' + m);
  await dbDel('dias/' + id);
  await audit('Súmula excluída', 'sumula', id, [`${fmtDate(d.data)} · ${arr(d.matchIds).length} racha(s) removido(s)`], d, null);
  await markChanged(); S.confirm = null; toast('Súmula excluída. Publique o portal para atualizar os integrantes.'); renderAdm();
}
async function discardSumula(id) {
  const s = clone(S.L.sumulas[id]); if (!s) return;
  await dbSet('sumulas/' + id, { ...s, status: 'descartada', descartadaEm: nowISO(), descartadaPor: S.uid });
  await audit('Súmula descartada', 'sumula', id, [s.rascunho?.data ? 'Súmula de ' + fmtDate(s.rascunho.data) : 'Súmula sem data'], null, null);
  S.confirm = null; toast('Súmula descartada.'); renderAdm();
}
function edOnClick(act, el) {
  const ed = S.ed; if (!ed) return false;
  const row = el.dataset.row, list = el.dataset.list;
  switch (act) {
    case 'ed-tab': ed.tab = el.dataset.k === 'dia' ? 'dia' : +el.dataset.k; ed.confirmRm = false; refreshEd(true); return true;
    case 'ed-add-racha': ed.jogos.push(emptyRacha(ed.jogos.length + 1)); ed.tab = ed.jogos.length - 1; ed.dirty = true; refreshEd(true); return true;
    case 'ed-rm-racha': ed.confirmRm = true; refreshEd(true); return true;
    case 'ed-rm-racha-no': ed.confirmRm = false; refreshEd(true); return true;
    case 'ed-rm-racha-yes': if (typeof ed.tab === 'number' && ed.jogos.length > 1) { ed.jogos.splice(ed.tab, 1); ed.tab = 0; ed.dirty = true; } ed.confirmRm = false; refreshEd(true); return true;
    case 'ed-step': { const r = edFind(list, row); if (!r) return true; const f = el.dataset.f; const min = f === 'n' ? 1 : 0; r[f] = Math.max(min, Math.min(99, num(r[f]) + num(el.dataset.d))); ed.dirty = true; refreshEd(true); return true; }
    case 'ed-contra': { const j = ed.jogos[ed.tab]; const k = 'contra' + el.dataset.team; j[k] = Math.max(0, Math.min(20, num(j[k]) + num(el.dataset.d))); ed.dirty = true; refreshEd(true); return true; }
    case 'ed-gk': { const r = edFind('linhas', row); if (r) { r.gk = !r.gk; if (!r.gk) r.gs = null; ed.dirty = true; } refreshEd(true); return true; }
    case 'ed-rm': { const L = edList(list); const i = L.findIndex((x) => x.key === row); if (i >= 0) L.splice(i, 1); ed.dirty = true; refreshEd(true); return true; }
    case 'ed-move': { const L = ed.presentes; const i = L.findIndex((x) => x.key === row); const k = i + num(el.dataset.d); if (i >= 0 && k >= 0 && k < L.length) { [L[i], L[k]] = [L[k], L[i]]; ed.dirty = true; } refreshEd(true); return true; }
    case 'ed-goto': { const t = el.dataset.tab; ed.tab = t === 'dia' ? 'dia' : +t; refreshEd(true); const r = el.dataset.row && $('#row-' + el.dataset.row); if (r) { r.scrollIntoView({ block: 'center', behavior: 'smooth' }); r.classList.add('flash'); setTimeout(() => r.classList.remove('flash'), 1600); } return true; }
    case 'ed-cad': act0(async () => { const r = edFind(list, row); if (!r) return; r.pid = await edCreatePlayer(r.nomeLido); r.match = 'ok'; ed.dirty = true; refreshEd(true); toast(`${lp(r.pid)} cadastrado.`); }); return true;
    case 'ed-filho-novo': act0(async () => { const t = el.dataset.team; const fid = await criarFilho($('#ed-fnome-' + t)?.value, $('#ed-fpai-' + t)?.value); const j = ed.jogos[ed.tab]; if (!j.linhas.some((r) => r.pid === fid)) j.linhas.push(normRow({ pid: fid, match: 'ok' }, { time: t, g: 0, gk: false, gs: null })); if (!ed.filhos.includes(fid)) ed.filhos.push(fid); ed.dirty = true; refreshEd(true); }); return true;
    case 'ed-filho-dia': act0(async () => { const fid = await criarFilho($('#ed-fdnome')?.value, $('#ed-fdpai')?.value); if (!ed.filhos.includes(fid)) ed.filhos.push(fid); const lido = el.dataset.lido; if (lido) ed.filhosLidos = ed.filhosLidos.filter((x) => x !== lido); ed.dirty = true; refreshEd(true); }); return true;
    case 'ed-filho-rm': ed.filhos = ed.filhos.filter((x) => x !== el.dataset.id); ed.dirty = true; refreshEd(true); return true;
    case 'ed-filho-lido-ok': ed.filhosLidos = ed.filhosLidos.filter((x) => x !== el.dataset.lido); ed.dirty = true; refreshEd(true); return true;
    case 'ed-new': act0(async () => { const t = el.dataset.team; const inp = $('#ed-new-' + t); const pid = await edCreatePlayer(inp?.value); const j = ed.jogos[ed.tab]; if (!j.linhas.some((r) => r.pid === pid)) j.linhas.push(normRow({ pid, match: 'ok' }, { time: t, g: 0, gk: false, gs: null })); ed.dirty = true; refreshEd(true); }); return true;
    case 'ed-draft': act0(() => edSaveDraft(false)); return true;
    case 'ed-save': edSave(el.dataset.pub === '1'); return true;
    case 'ed-close':
      if (ed.kind === 'sumula') { act0(async () => { if (ed.dirty) await edSaveDraft(true); S.ed = null; renderAdm(); }); return true; }
      if (ed.dirty) { ed.confirmClose = true; refreshEd(); return true; }
      S.ed = null; renderAdm(); return true;
    case 'ed-close-yes': S.ed = null; renderAdm(); return true;
    case 'ed-close-no': ed.confirmClose = false; refreshEd(); return true;
  }
  return false;
}
async function act0(fn) { try { await fn(); } catch (e) { console.error(e); toast(dbErr(e), 'err'); } }
function edOnInput(el) {
  const ed = S.ed; if (!ed) return false;
  if (el.dataset.ef) {
    const f = el.dataset.ef;
    if (el.type === 'checkbox') ed[f] = el.checked; else ed[f] = el.value;
    if (f !== 'avisosOk') ed.dirty = true;
    refreshEd(); return true;
  }
  if (el.dataset.jf) {
    const j = ed.jogos[ed.tab]; if (!j) return true; const f = el.dataset.jf;
    if (f === 'placarA' || f === 'placarB') { j[f] = intOrNull(el.value); j.placarCalc = j.placarCalc.filter((t) => t !== f.slice(-1)); }
    else j[f] = el.value;
    if (f === 'tipo' && externo(el.value) && j.timeA === 'Azul') j.timeA = 'Senadinho FC';
    ed.dirty = true; refreshEd(f === 'tipo'); return true;
  }
  return false;
}
function edOnChange(el) {
  const ed = S.ed; if (!ed) return false;
  if (el.dataset.rf) {
    const r = edFind(el.dataset.list, el.dataset.row); if (!r) return true; const f = el.dataset.rf;
    if (f === 'pid') { r.pid = el.value || null; r.match = r.pid ? (r.nomeLido && norm(r.nomeLido) !== norm(lp(r.pid)) ? 'manual' : 'ok') : 'desconhecido'; r.duvida = false; }
    else if (f === 'gs') r.gs = intOrNull(el.value);
    else r[f] = el.value;
    ed.dirty = true; refreshEd(f !== 'gs'); return true;
  }
  if (el.dataset.chg === 'ed-add') { if (!el.value) return true; const j = ed.jogos[ed.tab]; j.linhas.push(normRow({ pid: el.value, match: 'ok' }, { time: el.dataset.team, g: 0, gk: false, gs: null })); ed.dirty = true; refreshEd(true); return true; }
  if (el.dataset.chg === 'ed-add-filho') { if (el.value && !ed.filhos.includes(el.value)) ed.filhos.push(el.value); ed.dirty = true; refreshEd(true); return true; }
  if (el.dataset.chg === 'ed-add-list') {
    if (!el.value) return true; const list = el.dataset.list;
    const extra = list === 'assist' ? { n: 1, incluido: ed.kind === 'edicao' } : list === 'cartoes' ? { c: 'ca' } : {};
    ed[list].push(normRow({ pid: el.value, match: 'ok' }, extra)); ed.dirty = true; refreshEd(true); return true;
  }
  return edOnInput(el);
}
/* ---------- Jogadores ---------- */
async function fileToDataURL(file, size, square, q = 0.8) {
  const bmp = await decodeImage(file); const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight;
  let sx = 0, sy = 0, sw = w0, sh = h0;
  if (square) { const m = Math.min(w0, h0); sx = (w0 - m) / 2; sy = (h0 - m) / 2; sw = sh = m; }
  const k = Math.min(1, size / Math.max(sw, sh)); const c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}
function admJogadores() {
  const ps = Object.entries(S.L.players || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.apelido || '').localeCompare(b.apelido || '', 'pt'));
  return `<div class="adm-head"><h2>Jogadores</h2><p>${ps.filter((p) => p.ativo !== false).length} ativos de ${ps.length} cadastrados. As outras grafias ajudam a leitura automática a reconhecer o nome escrito na súmula. Para tirar alguém das listas, marque como inativo: o histórico dele continua nos rankings.</p></div>
  ${S.pf ? playerForm() : `<div class="row" style="align-items:flex-end"><button class="btn btn-primary" data-act="pf-new">Novo jogador</button><label class="field grow" style="max-width:320px"><span>Buscar</span><input type="search" id="adm-q" data-q="adm" value="${esc(S.admQ || '')}" placeholder="Apelido, nome ou grafia"></label></div>`}
  <div class="tablewrap"><table class="t adm-pl"><thead><tr><th>Jogador</th><th>Nome completo</th><th>Posição</th><th>Outras grafias</th><th>Situação</th><th></th></tr></thead><tbody id="adm-pl">${admPlayerRows(ps)}</tbody></table></div>
  ${admFilhosHTML()}`;
}
/* filhos dos jogadores: cadastro separado, usado só no racha comemorativo */
function admFilhosHTML() {
  const fs = Object.entries(S.L.filhos || {}).filter(([, f]) => f && f.ativo !== false).map(([id, f]) => ({ id, ...f })).sort((a, b) => str(a.nome).localeCompare(str(b.nome), 'pt'));
  return `<section class="card stack filhos-adm" id="filhos"><div class="card-head" style="margin:0"><h3 class="h3">Filhos dos jogadores</h3><span class="note">${fs.length} cadastrado${fs.length === 1 ? '' : 's'}</span></div>
    <p class="note">Os filhos jogam só o racha comemorativo (dia dos pais, último racha do ano). Ficam fora da lista de jogadores, da lista de chegada e dos rankings. Na súmula, escolha o tipo “Comemorativo” para escalar os filhos.</p>
    ${fs.length ? `<div class="list">${fs.map((f) => `<div class="li"><span class="grow"><b>${esc(f.nome)}</b> <span class="note">filho do ${esc(S.L.players?.[f.pai]?.apelido || 'jogador removido')}</span></span>${S.confirm === 'fi-' + f.id ? `<span class="confirm" style="flex-basis:auto">Remover ${esc(f.nome)}?<button class="btn btn-sm btn-danger" data-act="fi-rm-sim" data-id="${esc(f.id)}">Remover</button><button class="btn btn-sm" data-act="confirm-cancel">Cancelar</button></span>` : `<button class="btn btn-sm btn-ghost" data-act="fi-rm" data-id="${esc(f.id)}">Remover</button>`}</div>`).join('')}</div>` : '<p class="note">Nenhum filho cadastrado ainda.</p>'}
    <div class="row filho-add"><input class="inp grow" id="fi-nome" placeholder="Nome do filho" maxlength="40" style="width:auto"><select class="inp" id="fi-pai" aria-label="Filho de quem">${paiOptions()}</select><button type="button" class="btn btn-primary btn-sm" data-act="fi-add">Cadastrar filho</button></div>
  </section>`;
}
function admPlayerRows(ps) {
  ps = ps || Object.entries(S.L.players || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.apelido || '').localeCompare(b.apelido || '', 'pt'));
  const q = norm(S.admQ || ''); if (q) ps = ps.filter((p) => norm(p.apelido + ' ' + (p.nome || '') + ' ' + arr(p.aliases).join(' ')).includes(q));
  return ps.map((p) => `<tr><td><span class="pname">${avatar(p, 'sm')}<span><b>${esc(p.apelido)}</b><span class="rk-m">${esc([p.nome, p.posicao].filter(Boolean).join(' · ') || 'Sem nome completo')}</span></span></span></td><td>${esc(p.nome || '—')}</td><td>${esc(p.posicao || '—')}</td><td class="small">${esc(arr(p.aliases).join(', ') || '—')}</td><td>${p.ativo === false ? '<span class="chip">Inativo</span>' : '<span class="chip ok">Ativo</span>'}</td><td class="n"><button class="btn btn-sm" data-act="pf-edit" data-id="${esc(p.id)}">Editar</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nenhum jogador encontrado.</td></tr>';
}
function playerForm() {
  const f = S.pf;
  return `<section class="card stack"><h3 class="h3">${f.id ? 'Editar jogador' : 'Novo jogador'}</h3>
  <div class="row" style="align-items:flex-start;gap:18px">
    <div class="stack" style="align-items:center">${avatar({ apelido: f.apelido || '?', foto: f.foto }, 'xl')}<input type="file" id="pf-file" accept="image/*" hidden><button class="btn btn-sm" data-act="pf-foto">${f.foto ? 'Trocar foto' : 'Incluir foto'}</button>${f.foto ? '<button class="link" data-act="pf-foto-rm">Remover foto</button>' : ''}</div>
    <div class="formgrid grow">
      <label class="field"><span>Apelido no futebol *</span><input id="pf-apelido" data-pf="apelido" value="${esc(f.apelido)}"></label>
      <label class="field"><span>Nome completo</span><input id="pf-nome" data-pf="nome" value="${esc(f.nome)}"></label>
      <label class="field"><span>Número da camisa</span><input id="pf-camisa" data-pf="camisa" value="${esc(f.camisa)}" inputmode="numeric"></label>
      <label class="field"><span>Posição preferencial</span><select id="pf-posicao" data-pf="posicao"><option value="">—</option>${POSICOES.map((p) => `<option ${f.posicao === p ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label class="field"><span>Data de ingresso no clube</span><input type="date" id="pf-ingresso" data-pf="ingresso" value="${esc(f.ingresso)}"></label>
      <label class="field"><span>Situação</span><select id="pf-ativo" data-pf="ativo"><option value="1" ${f.ativo ? 'selected' : ''}>Ativo</option><option value="0" ${f.ativo ? '' : 'selected'}>Inativo</option></select></label>
      <label class="field full"><span>Outras grafias na súmula (separe por vírgula)</span><input id="pf-aliases" data-pf="aliases" value="${esc(f.aliases)}" placeholder="Ex.: Davi, Davy"></label>
    </div></div>
  <div class="row" style="justify-content:flex-end"><button class="btn" data-act="pf-cancel">Cancelar</button><button class="btn btn-primary" data-act="pf-save">Salvar jogador</button></div></section>`;
}
function pfOpen(id) {
  const p = id ? S.L.players[id] : null;
  S.pf = { id: id || null, apelido: p?.apelido || '', nome: p?.nome || '', camisa: p?.camisa || '', posicao: p?.posicao || '', ingresso: p?.ingresso || '', ativo: p ? p.ativo !== false : true, aliases: arr(p?.aliases).join(', '), foto: p?.foto || '' };
  renderAdm(); window.scrollTo(0, 0);
}
async function pfSave() {
  const f = S.pf; const apelido = str(f.apelido);
  if (!apelido) throw { msg: 'Informe o apelido do jogador.' };
  const dup = livePlayersList().find((p) => p.id !== f.id && norm(p.apelido) === norm(apelido)); if (dup) throw { msg: `Já existe um jogador com o apelido ${dup.apelido}.` };
  const id = f.id || pidDe(apelido);
  const before = f.id ? clone(S.L.players[f.id]) : null;
  const doc = { ...(before || {}), apelido, nome: str(f.nome), camisa: str(f.camisa), posicao: f.posicao || '', ingresso: validDate(f.ingresso), ativo: f.ativo === true || f.ativo === '1', aliases: str(f.aliases).split(',').map(str).filter(Boolean).slice(0, 24), foto: f.foto || '', atualizadoEm: nowISO() };
  if (!before) doc.criadoEm = nowISO();
  await dbSet('players/' + id, doc);
  const lbl = { apelido: 'Apelido', nome: 'Nome', camisa: 'Camisa', posicao: 'Posição', ingresso: 'Ingresso', ativo: 'Situação', aliases: 'Grafias', foto: 'Foto' };
  const dif = before ? Object.keys(lbl).filter((k) => JSON.stringify(before[k] ?? '') !== JSON.stringify(doc[k] ?? '')).map((k) => k === 'foto' ? 'Foto alterada' : `${lbl[k]}: ${Array.isArray(before[k]) ? before[k].join(', ') : String(before[k] ?? '—')} → ${Array.isArray(doc[k]) ? doc[k].join(', ') : String(doc[k])}`) : [`${apelido} cadastrado`];
  await audit(before ? 'Jogador editado' : 'Jogador cadastrado', 'jogador', id, dif, before, doc);
  await markChanged(); S.pf = null; toast('Jogador salvo.'); renderAdm();
}

/* ---------- Saldo importado ---------- */
function admSaldo() {
  const ys = [...new Set([...Object.keys(S.L.baselines || {}), String(new Date().getFullYear())])].sort().reverse();
  const y = S.saldoY && ys.includes(S.saldoY) ? S.saldoY : ys[0]; S.saldoY = y;
  const b = S.L.baselines?.[y] || { temporada: y, descricao: '', refs: {}, linhas: {} };
  const ps = livePlayersList().sort((a, c) => (b.linhas?.[c.id] ? 1 : 0) - (b.linhas?.[a.id] ? 1 : 0) || a.apelido.localeCompare(c.apelido, 'pt'));
  const F = [['j', 'Jogos'], ['v', 'Vitórias'], ['e', 'Empates'], ['d', 'Derrotas'], ['g', 'Gols'], ['a', 'Assist.'], ['gj', 'Jogos no gol'], ['gs', 'Gols sofridos'], ['sg', 'Sem sofrer gol']];
  return `<div class="adm-head"><h2>Saldo importado</h2><p>Números que já existiam antes das súmulas entrarem no portal (os quadros que a diretoria divulgava). Eles somam com as súmulas. Partidas com data até a data de corte de cada grupo não somam de novo naquele grupo.</p></div>
  <div class="row" style="align-items:flex-end"><label class="field" style="width:150px"><span>Temporada</span><select id="sb-y" data-chg="saldo-y">${ys.map((x) => `<option ${x === y ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  <label class="field grow"><span>Descrição</span><input id="sb-desc" data-form value="${esc(b.descricao || '')}"></label></div>
  <div class="formgrid">${REF_GRUPOS.map(([k, l]) => `<label class="field"><span>Corte: ${l.toLowerCase()}</span><input type="date" id="sb-ref-${k}" data-form value="${esc(b.refs?.[k] || '')}"></label>`).join('')}</div>
  <div class="tablewrap"><table class="t inptable"><thead><tr><th>Jogador</th>${F.map(([, l]) => `<th class="n">${l}</th>`).join('')}</tr></thead><tbody>${ps.map((p) => `<tr><td><b>${esc(p.apelido)}</b></td>${F.map(([k]) => `<td class="n"><input type="number" min="0" id="sb-${esc(p.id)}-${k}" data-form value="${b.linhas?.[p.id]?.[k] ?? ''}" aria-label="${esc(p.apelido)}: ${k}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
  <div class="row" style="justify-content:flex-end"><button class="btn btn-primary" data-act="saldo-save">Salvar saldo de ${y}</button></div>`;
}
async function saldoSave() {
  const y = S.saldoY; const before = clone(S.L.baselines?.[y]) || null;
  const linhas = {};
  for (const p of livePlayersList()) { const l = {}; for (const k of ['j', 'v', 'e', 'd', 'g', 'a', 'gj', 'gs', 'sg']) { const el = $(`#sb-${CSS.escape(p.id)}-${k}`); const v = el && el.value !== '' ? Math.max(0, parseInt(el.value, 10) || 0) : null; if (v !== null && v > 0) l[k] = v; } if (Object.keys(l).length) linhas[p.id] = l; }
  const refs = {}; for (const [k] of REF_GRUPOS) { const v = $('#sb-ref-' + k)?.value; if (validDate(v)) refs[k] = v; }
  const doc = { temporada: y, descricao: str($('#sb-desc')?.value), refs, linhas, atualizadoEm: nowISO() };
  await dbSet('baselines/' + y, doc);
  const dif = []; const ids = new Set([...Object.keys(before?.linhas || {}), ...Object.keys(linhas)]);
  for (const id of ids) { const a = before?.linhas?.[id] || {}, c = linhas[id] || {}; for (const k of new Set([...Object.keys(a), ...Object.keys(c)])) if ((a[k] || 0) !== (c[k] || 0)) dif.push(`${lp(id)}: ${k} ${a[k] || 0} → ${c[k] || 0}`); }
  for (const [k, l] of REF_GRUPOS) if ((before?.refs?.[k] || '') !== (refs[k] || '')) dif.push(`Corte de ${l.toLowerCase()}: ${fmtDate(before?.refs?.[k])} → ${fmtDate(refs[k])}`);
  await audit('Saldo importado alterado', 'saldo', y, dif.length ? dif : ['Sem alteração de números'], before, doc);
  await markChanged(); S.editing = false; toast('Saldo salvo.'); renderAdm();
}

/* ---------- Galeria ---------- */
function admGaleria() {
  const als = Object.entries(S.L.albums || {}).sort((a, b) => String(b[1].data || '').localeCompare(String(a[1].data || '')));
  const sel = S.albSel && S.L.albums[S.albSel] ? S.albSel : null;
  if (sel) {
    const a = S.L.albums[sel]; const fotos = Object.entries(S.L.photos || {}).filter(([, p]) => p.album === sel).sort((x, y) => num(x[1].ordem) - num(y[1].ordem));
    return `<div class="ed-top"><button class="btn btn-ghost" data-act="alb-back">← Álbuns</button><div class="grow"><h2 class="sec-title" style="font-size:28px">${esc(a.titulo)}</h2><span class="note">${fmtDate(a.data)} · ${esc(a.categoria || '')} · ${fotos.length} foto${fotos.length === 1 ? '' : 's'}</span></div></div>
    <section class="card stack"><div class="formgrid"><label class="field"><span>Título</span><input id="alb-titulo" data-form value="${esc(a.titulo)}"></label><label class="field"><span>Data</span><input type="date" id="alb-data" data-form value="${esc(a.data || '')}"></label><label class="field"><span>Categoria</span><select id="alb-cat" data-form>${CATS_GALERIA.map((c) => `<option ${a.categoria === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label><label class="field full"><span>Descrição</span><input id="alb-desc" data-form value="${esc(a.descricao || '')}"></label></div>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="alb-save" data-id="${esc(sel)}">Salvar álbum</button></div></section>
    <div class="row"><input type="file" id="alb-files" accept="image/*" multiple hidden><button class="btn btn-primary" data-act="alb-upload" ${S.cap.assets ? '' : 'disabled'}>${icon('upload')}Enviar fotos</button>${S.uploading ? `<span class="note">${esc(S.uploading)}</span>` : ''}${fotos.length ? '' : `<button class="btn btn-ghost" data-act="ask-confirm" data-id="${esc(sel)}">Excluir álbum</button>`}</div>
    ${confirmRow(sel, 'Excluir este álbum vazio?', 'alb-delete')}
    <div class="thumbs" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr))">${fotos.map(([id, p]) => `<div class="stack" style="gap:6px"><button class="thumb" data-act="zoom-src" data-src="${p.asset ? '/_blob/' + esc(p.asset) : esc(p.thumb)}"><img src="${esc(p.thumb)}" alt="${esc(p.legenda || '')}"></button><input class="inp" id="cap-${esc(id)}" data-cap="${esc(id)}" value="${esc(p.legenda || '')}" placeholder="Legenda"><div class="row" style="justify-content:space-between"><button class="link" data-act="cap-save" data-id="${esc(id)}">Salvar legenda</button><button class="link" style="color:var(--err)" data-act="ask-confirm" data-id="${esc(id)}">Excluir</button></div>${confirmRow(id, 'Excluir esta foto?', 'photo-delete')}</div>`).join('') || '<div class="empty"><strong>Álbum vazio</strong>Envie as fotos do evento.</div>'}</div>`;
  }
  return `<div class="adm-head"><h2>Galeria</h2><p>Organize as fotos por álbum, data e evento. Só a diretoria publica; os integrantes veem.</p></div>
  <section class="card stack"><h3 class="h3">Novo álbum</h3><div class="formgrid"><label class="field"><span>Título</span><input id="nalb-titulo" data-form placeholder="Ex.: Confraternização de fim de ano"></label><label class="field"><span>Data</span><input type="date" id="nalb-data" data-form value="${todayISO()}"></label><label class="field"><span>Categoria</span><select id="nalb-cat" data-form>${CATS_GALERIA.map((c) => `<option>${c}</option>`).join('')}</select></label></div><div class="row" style="justify-content:flex-end"><button class="btn btn-primary" data-act="alb-new">Criar álbum</button></div></section>
  ${als.length ? `<div class="list">${als.map(([id, a]) => `<div class="li"><div class="grow"><b>${esc(a.titulo)}</b><span class="note">${fmtDate(a.data)} · ${esc(a.categoria || '')} · ${Object.values(S.L.photos || {}).filter((p) => p.album === id).length} fotos</span></div><button class="btn btn-sm" data-act="alb-open" data-id="${esc(id)}">Abrir</button></div>`).join('')}</div>` : '<div class="empty"><strong>Nenhum álbum ainda</strong>Crie o primeiro álbum acima.</div>'}`;
}
async function albumUpload(files) {
  const id = S.albSel; if (!id || !S.cap.assets) return; files = [...files].slice(0, 30);
  let n = Object.values(S.L.photos || {}).filter((p) => p.album === id).length; let ok = 0;
  for (let i = 0; i < files.length; i++) {
    S.uploading = `Enviando ${i + 1} de ${files.length}…`; renderAdm();
    try {
      const pg = await imageToPage(files[i], 2000); const up = await S.cap.assets.upload(pg.blob, { type: 'image/jpeg' });
      const thumb = await fileToDataURL(files[i], 480, false, 0.7);
      await dbSet('photos/' + newId('f'), { album: id, asset: up.id, thumb, legenda: '', ordem: ++n, criadoEm: nowISO() }); ok++;
    } catch (e) { console.warn(e); toast(`Não foi possível enviar ${files[i].name}.`, 'err'); }
  }
  S.uploading = null;
  if (ok) { await audit('Fotos publicadas', 'galeria', id, [`${ok} foto(s) no álbum ${S.L.albums[id]?.titulo || ''}`], null, null); await markChanged(); toast(`${ok} foto${ok > 1 ? 's enviadas' : ' enviada'}.`); }
  renderAdm();
}

/* ---------- Comunicados ---------- */
function admComunicados() {
  const ns = Object.entries(S.L.news || {}).sort((a, b) => String(b[1].data || '').localeCompare(String(a[1].data || '')));
  const f = S.nf || { id: null, titulo: '', texto: '', data: todayISO(), fixado: false };
  return `<div class="adm-head"><h2>Comunicados</h2><p>Avisos oficiais da diretoria. Os fixados aparecem primeiro na página inicial.</p></div>
  <section class="card stack"><h3 class="h3">${f.id ? 'Editar comunicado' : 'Novo comunicado'}</h3>
    <div class="formgrid"><label class="field full"><span>Título</span><input id="nf-titulo" data-form value="${esc(f.titulo)}"></label><label class="field"><span>Data</span><input type="date" id="nf-data" data-form value="${esc(f.data)}"></label><label class="check" style="align-self:end"><input type="checkbox" id="nf-fixado" data-form ${f.fixado ? 'checked' : ''}> Fixar no topo</label><label class="field full"><span>Texto</span><textarea id="nf-texto" data-form rows="4">${esc(f.texto)}</textarea></label></div>
    <div class="row" style="justify-content:flex-end">${f.id ? '<button class="btn" data-act="nf-cancel">Cancelar</button>' : ''}<button class="btn btn-primary" data-act="nf-save">${f.id ? 'Salvar comunicado' : 'Publicar comunicado'}</button></div></section>
  ${ns.length ? `<div class="list">${ns.map(([id, n]) => `<div class="li"><div class="grow"><b>${esc(n.titulo)}</b>${n.fixado ? ' <span class="chip red">Fixado</span>' : ''}<span class="note">${fmtDate(n.data)}</span></div><button class="btn btn-sm" data-act="nf-edit" data-id="${esc(id)}">Editar</button><button class="btn btn-sm btn-ghost" data-act="ask-confirm" data-id="${esc(id)}">Excluir</button>${confirmRow(id, 'Excluir este comunicado?', 'nf-delete')}</div>`).join('')}</div>` : ''}`;
}

/* ---------- Financeiro ---------- */
function admFinanceiro() {
  const pix = S.L.config?.pix || {};
  const sems = computeSemestres(Object.entries(S.L.fin_lanc || {}).map(([id, l]) => ({ id, ...l })), S.L.fin_sem || {});
  const curKey = semKey(todayISO()); if (!sems.find((s) => s.id === curKey)) sems.push({ id: curKey, saldoInicial: sems.length ? sems[sems.length - 1].saldoFinal : 0, receitas: 0, despesas: 0, saldoFinal: sems.length ? sems[sems.length - 1].saldoFinal : 0, publicado: false, lancamentos: [], obs: '', saldoManual: false });
  const k = S.finAdm && sems.find((s) => s.id === S.finAdm) ? S.finAdm : curKey; S.finAdm = k; const sem = sems.find((s) => s.id === k);
  const lf = S.lf || { id: null, data: todayISO(), tipo: 'receita', categoria: '', descricao: '', valor: '', comprovante: '', comprovantePublico: false };
  const semDoc = S.L.fin_sem?.[k] || {};
  return `<div class="adm-head"><h2>Financeiro</h2><p>Pix oficial, receitas e despesas e a prestação de contas semestral. Os integrantes só veem os semestres publicados; comprovantes aparecem apenas quando marcados como públicos.</p></div>
  <section class="card stack"><h3 class="h3">Pix do racha</h3>
    <div class="formgrid">
      <label class="field"><span>Tipo de chave</span><select id="px-tipo" data-form>${[['aleatoria', 'Chave aleatória'], ['email', 'E-mail'], ['telefone', 'Telefone'], ['cnpj', 'CNPJ'], ['cpf', 'CPF']].map(([v, l]) => `<option value="${v}" ${pix.tipo === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span>Chave Pix</span><input id="px-chave" data-form value="${esc(pix.chave || '')}"></label>
      <label class="field"><span>Nome do favorecido</span><input id="px-fav" data-form value="${esc(pix.favorecido || '')}"></label>
      <label class="field"><span>Banco</span><input id="px-banco" data-form value="${esc(pix.banco || '')}" placeholder="Ex.: 99Pay"></label>
      <label class="field"><span>Cidade do favorecido</span><input id="px-cidade" data-form value="${esc(pix.cidade || 'Marechal Deodoro')}"></label>
      <label class="field"><span>Valor da contribuição (R$)</span><input type="number" step="0.01" min="0" id="px-valor" data-form value="${pix.valor ?? ''}"></label>
      <label class="field"><span>Vencimento ou prazo</span><input id="px-venc" data-form value="${esc(pix.vencimento || '')}" placeholder="Ex.: até o dia 10 de cada mês"></label>
      <label class="field full"><span>Instruções</span><textarea id="px-instr" data-form rows="2">${esc(pix.instrucoes || '')}</textarea></label>
    </div>
    <p class="note">Prefira chave aleatória ou e-mail: a chave fica visível para todos que abrem o portal.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn btn-primary" data-act="pix-save">Salvar Pix</button></div></section>
  <section class="stack"><div class="card-head" style="margin:0"><h3 class="h3">Prestação de contas</h3><div class="chips">${sems.slice().reverse().map((s) => `<button class="chip" data-act="fin-adm" data-k="${s.id}" aria-pressed="${s.id === k}">${semLabel(s.id)}${s.publicado ? ' · publicado' : ''}</button>`).join('')}</div></div>
    <div class="card stack"><h4 class="h3" style="font-size:18px">${lf.id ? 'Editar lançamento' : 'Novo lançamento'}</h4>
      <div class="formgrid">
        <label class="field"><span>Data</span><input type="date" id="lf-data" data-form value="${esc(lf.data)}"></label>
        <label class="field"><span>Tipo</span><select id="lf-tipo" data-form><option value="receita" ${lf.tipo === 'receita' ? 'selected' : ''}>Receita</option><option value="despesa" ${lf.tipo === 'despesa' ? 'selected' : ''}>Despesa</option></select></label>
        <label class="field"><span>Categoria</span><input id="lf-cat" data-form list="lf-cats" value="${esc(lf.categoria)}"><datalist id="lf-cats">${[...CATS_REC, ...CATS_DES].map((c) => `<option value="${c}">`).join('')}</datalist></label>
        <label class="field"><span>Valor (R$)</span><input type="number" step="0.01" min="0" id="lf-valor" data-form value="${esc(lf.valor)}"></label>
        <label class="field full"><span>Descrição</span><input id="lf-desc" data-form value="${esc(lf.descricao)}" placeholder="Ex.: Mensalidades de outubro (18 associados)"></label>
      </div>
      <div class="row"><input type="file" id="lf-file" accept="image/*,application/pdf" hidden><button class="btn btn-sm" data-act="lf-comp" ${S.cap.assets ? '' : 'disabled'}>${lf.comprovante ? 'Trocar comprovante' : 'Anexar comprovante'}</button>${lf.comprovante ? '<span class="chip ok">Comprovante anexado</span>' : ''}<label class="check"><input type="checkbox" id="lf-pub" data-form ${lf.comprovantePublico ? 'checked' : ''}> Comprovante visível aos integrantes</label></div>
      <div class="row" style="justify-content:flex-end">${lf.id ? '<button class="btn" data-act="lf-cancel">Cancelar</button>' : ''}<button class="btn btn-primary" data-act="lf-save">${lf.id ? 'Salvar lançamento' : 'Lançar'}</button></div></div>
    ${sem.lancamentos.length ? `<div class="tablewrap"><table class="t"><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th class="n">Valor</th><th></th></tr></thead><tbody>${sem.lancamentos.map((l) => `<tr><td class="num">${fmtDate(l.data)}</td><td>${esc(l.descricao)}${l.comprovante ? ` <span class="chip ${l.comprovantePublico ? 'ok' : ''}">comprovante${l.comprovantePublico ? ' público' : ''}</span>` : ''}</td><td>${esc(l.categoria || '')}</td><td class="n ${l.tipo === 'receita' ? 'pos' : 'neg'}">${l.tipo === 'receita' ? '+' : '−'} ${brl(l.valor)}</td><td class="n"><button class="btn btn-sm" data-act="lf-edit" data-id="${esc(l.id)}">Editar</button> <button class="btn btn-sm btn-ghost" data-act="ask-confirm" data-id="${esc(l.id)}">Excluir</button></td></tr>${S.confirm === l.id ? `<tr><td colspan="5">${confirmRow(l.id, 'Excluir este lançamento?', 'lf-delete')}</td></tr>` : ''}`).join('')}</tbody></table></div>` : '<div class="empty"><strong>Nenhum lançamento neste semestre</strong>Use o formulário acima.</div>'}
    <div class="card stack"><h4 class="h3" style="font-size:18px">Demonstrativo do ${semLabel(k)}</h4>
      <div class="formgrid"><label class="field"><span>Saldo inicial (deixe vazio para usar o saldo final do semestre anterior)</span><input type="number" step="0.01" id="fs-ini" data-form value="${semDoc.saldoInicial ?? ''}"></label><label class="field full"><span>Observações para os integrantes</span><textarea id="fs-obs" data-form rows="2">${esc(semDoc.obs || '')}</textarea></label></div>
      ${semDetail(sem, true)}
      <div class="row" style="justify-content:flex-end">${S.cap.downloads ? `<button class="btn btn-sm" data-act="export" data-k="financeiro-adm" data-f="xlsx">${icon('sheet')}Excel</button><button class="btn btn-sm" data-act="export" data-k="financeiro-adm" data-f="pdf">${icon('download')}PDF</button>` : ''}<button class="btn" data-act="fs-save" data-pub="${sem.publicado ? '1' : '0'}">Salvar</button>${sem.publicado ? '<button class="btn btn-danger" data-act="fs-unpub">Tirar do portal</button>' : '<button class="btn btn-primary" data-act="fs-pub">Publicar demonstrativo</button>'}</div>
    </div></section>
  <section>${pixCard(buildSnapshotFromLive().financeiro.pix, true)}</section>`;
}

/* ---------- Estatuto ---------- */
function parseEstatutoTexto(txt) {
  const lines = String(txt || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean); const out = []; let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; let m;
    if ((m = /^CAP[IÍ]TULO\s+([IVXLC]+)\s*[-–—:.]?\s*(.*)$/i.exec(l))) { let t = m[2]; if (!t && lines[i + 1] && !/^(Art|SE[CÇ][AÃ]O)/i.test(lines[i + 1])) t = lines[++i]; out.push({ t: 'cap', n: 'CAPÍTULO ' + m[1].toUpperCase(), titulo: t }); cur = null; continue; }
    if ((m = /^SE[CÇ][AÃ]O\s+([IVXLC]+)\s*[-–—:.]?\s*(.*)$/i.exec(l))) { let t = m[2]; if (!t && lines[i + 1] && !/^(Art|CAP)/i.test(lines[i + 1])) t = lines[++i]; out.push({ t: 'sec', n: 'SEÇÃO ' + m[1].toUpperCase(), titulo: t }); cur = null; continue; }
    if ((m = /^Art\.?\s*(\d+)\s*[º°o]?\.?\s*[-–—]?\s*(.*)$/i.exec(l))) { cur = { t: 'art', n: 'Art. ' + m[1], texto: m[2], itens: [] }; out.push(cur); continue; }
    if (cur && /^([IVXLC]+\s*[-–.)]|§|Par[aá]grafo|[a-z]\))/i.test(l)) { cur.itens.push(l); continue; }
    if (cur) { if (cur.itens.length) cur.itens[cur.itens.length - 1] += ' ' + l; else cur.texto += ' ' + l; }
  }
  return out;
}
function admEstatuto() {
  const e = S.L.config?.estatuto || {};
  return `<div class="adm-head"><h2>Estatuto</h2><p>Versão vigente, PDF para download e o texto usado na busca do portal. Ao enviar um PDF novo, a versão anterior vai para o histórico.</p></div>
  <section class="card stack"><div class="formgrid">
    <label class="field"><span>Versão vigente</span><input id="es-versao" data-form value="${esc(e.versao || '')}"></label>
    <label class="field"><span>Aprovado em</span><input type="date" id="es-aprov" data-form value="${esc(e.aprovadoEm || '')}"></label>
    <label class="field"><span>Última atualização</span><input type="date" id="es-atual" data-form value="${esc(e.atualizadoEm || '')}"></label>
  </div>
  <div class="row"><input type="file" id="es-file" accept="application/pdf,.pdf" hidden><button class="btn" data-act="es-pdf" ${S.cap.assets ? '' : 'disabled'}>${icon('upload')}Enviar PDF da nova versão</button>${e.pdf ? '<span class="chip ok">PDF vigente anexado</span>' : '<span class="chip warn">Sem PDF anexado</span>'}</div>
  <div class="row" style="justify-content:flex-end"><button class="btn btn-primary" data-act="es-save">Salvar dados da versão</button></div></section>
  <section class="card stack"><h3 class="h3">Texto para consulta</h3><p class="note">${arr(e.blocos).filter((b) => b.t === 'art').length} artigos cadastrados. Para trocar, cole o texto completo do novo estatuto (uma linha por capítulo, seção, artigo ou inciso).</p>
    <textarea class="inp" id="es-texto" data-form rows="6" placeholder="CAPÍTULO I&#10;DISPOSIÇÃO PRELIMINAR&#10;Art. 1 O presente Estatuto..."></textarea>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="es-texto">Substituir o texto</button></div></section>
  ${arr(e.historico).length ? `<section class="card"><h3 class="h3" style="margin-bottom:8px">Versões anteriores</h3><div class="list">${e.historico.map((h) => `<div class="li"><div class="grow"><b>${esc(h.versao)}</b><span class="note">${fmtDate(h.data)}${h.obs ? ' · ' + esc(h.obs) : ''}</span></div></div>`).join('')}</div></section>` : ''}`;
}

/* ---------- Configurações, clube e papéis ---------- */
function admConfig() {
  const g = S.L.config?.geral || {}; const px = g.proxima || {};
  const clube = S.L.config?.clube || { sobre: '', diretoria: [] };
  if (!S.cl) S.cl = clone(clube);
  const vistos = Object.keys(S.L.config?.acessos?.vistos || {}); const roles = S.L.config?.roles?.membros || {};
  return `<div class="adm-head"><h2>Configurações</h2></div>
  <section class="card stack"><h3 class="h3">Regras e próxima partida</h3>
    <p class="note">A próxima partida aparece sozinha como o próximo sábado, no horário e local padrão. Preencha a data abaixo só quando o jogo mudar de dia, horário ou local (feriado, torneio); depois dessa data o sábado automático volta.</p>
    <div class="formgrid">
      <label class="field"><span>Mínimo de jogos para o ranking de goleiros</span><input type="number" min="1" id="cf-min" data-form value="${num(g.minJogosGoleiro) || 3}"></label>
      <label class="field"><span>Goleiro menos vazado: peso da defesa (%)</span><input type="number" min="0" max="100" step="5" id="cf-gkpeso" data-form value="${golPeso(g)}"><small class="note">O restante (${100 - golPeso(g)}%) é a presença nos rachas.</small></label>
      <label class="field"><span>Local padrão</span><input id="cf-local" data-form value="${esc(g.localPadrao || 'Barra Nova')}"></label>
      <label class="field"><span>Horário padrão do sábado</span><input type="time" id="cf-hora" data-form value="${esc(g.horaPadrao || '06:30')}"></label>
      <label class="field"><span>Jogo fora do sábado: data</span><input type="date" id="cf-px-data" data-form value="${esc(px.data || '')}"></label>
      <label class="field"><span>Hora</span><input type="time" id="cf-px-hora" data-form value="${esc(px.hora || g.horaPadrao || '06:30')}"></label>
      <label class="field"><span>Local</span><input id="cf-px-local" data-form value="${esc(px.local || '')}"></label>
      <label class="field full"><span>Observação</span><input id="cf-px-obs" data-form value="${esc(px.obs || '')}" placeholder="Ex.: trazer colete azul e vermelho"></label>
      <label class="field"><span>Recesso: o racha volta em</span><input type="date" id="cf-rec-volta" data-form value="${esc(g.recesso?.volta || '')}"><small class="note">Até essa data, a próxima partida mostra o dia da volta.</small></label>
      <label class="field"><span>Último racha antes do recesso</span><input type="date" id="cf-rec-ultimo" data-form value="${esc(g.recesso?.ultimo || '')}"></label>
      <label class="field full"><span>Motivo do recesso</span><input id="cf-rec-motivo" data-form maxlength="80" value="${esc(g.recesso?.motivo || '')}" placeholder="Ex.: Recesso de fim de ano"></label>
    </div><div class="row" style="justify-content:flex-end"><button class="btn btn-primary" data-act="cf-save">Salvar</button></div></section>
  <section class="card stack"><h3 class="h3">Versão site no HUB</h3>
    <p class="note">O site do HUB (lucaswernercabral.github.io/Werner/senadinho-fc) funciona até sem sinal. Para levar para lá o que já está publicado aqui, baixe o arquivo abaixo e envie para a pasta senadinho-fc no GitHub, no lugar do dados.json antigo.</p>
    <div class="row">${S.cap.downloads ? `<button class="btn" data-act="baixar-dados-site">${icon('download')}Baixar dados.json</button>` : ''}<span class="note">Retrato publicado em ${esc(fmtDateTime(S.snap.geradoEm))}</span></div></section>
  <section class="card stack"><h3 class="h3">Sobre o clube e diretoria</h3>
    <label class="field"><span>Texto de apresentação</span><textarea id="cl-sobre" data-cl="sobre" rows="4">${esc(S.cl.sobre || '')}</textarea></label>
    <div class="list">${arr(S.cl.diretoria).map((c, i) => `<div class="li" style="align-items:flex-start"><div class="stack grow" style="gap:6px"><input class="inp" id="cl-cargo-${i}" data-cl-cargo="${i}" value="${esc(c.cargo)}" aria-label="Cargo"><div class="chips">${arr(c.membros).map((m, k) => `<span class="chip brand">${esc(m.pid ? lp(m.pid) : m.nome)}${m.pid && m.nome && norm(m.nome) !== norm(lp(m.pid)) ? ` (${esc(m.nome)})` : ''}<button class="link" style="color:inherit;text-decoration:none" data-act="cl-rm-m" data-i="${i}" data-k="${k}" aria-label="Remover">×</button></span>`).join('')}</div><select class="inp" id="cl-add-${i}" data-chg="cl-add-m" data-i="${i}"><option value="">+ Incluir membro…</option>${playerOptions(undefined)}</select></div><button class="icon-btn" data-act="cl-rm" data-i="${i}" aria-label="Remover cargo">×</button></div>`).join('')}</div>
    <div class="row"><button class="btn btn-sm" data-act="cl-add">+ Cargo</button><span class="grow"></span><button class="btn btn-primary" data-act="cl-save">Salvar diretoria</button></div></section>
  ${canDo('papeis') ? `<section class="card stack"><h3 class="h3">Papéis no painel</h3>
    <p class="note">Quem pode editar o portal aparece aqui depois de abrir o painel uma vez. Os papéis organizam o que cada pessoa vê no painel; quem tem acesso de edição ao portal pode gravar dados, então conceda esse acesso só a quem é da diretoria. Com o link público ativado, apenas a conta dona do portal grava.</p>
    ${vistos.length ? `<div class="list">${vistos.map((id) => `<div class="li"><span class="grow"><b data-uid="${esc(id)}">${id === S.uid ? 'Você' : 'Pessoa da diretoria'}</b>${id === S.uid && S.owner ? '<span class="note">Dona do portal: acesso completo</span>' : ''}</span>${['presidente', 'diretoria', 'tesoureiro'].map((r) => `<label class="check"><input type="checkbox" id="rl-${esc(id)}-${r}" data-role="${r}" data-uid2="${esc(id)}" ${(roles[id] || ['diretoria']).includes(r) ? 'checked' : ''} ${id === S.uid && S.owner ? 'disabled checked' : ''}> ${r[0].toUpperCase() + r.slice(1)}</label>`).join('')}</div>`).join('')}</div><div class="row" style="justify-content:flex-end"><button class="btn" data-act="roles-save">Salvar papéis</button></div>` : '<p class="note">Ninguém além de você abriu o painel ainda.</p>'}</section>` : ''}`;
}

/* ---------- Histórico de alterações ---------- */
function admAuditoria() {
  const ents = [...new Set(S.audit.map((a) => a.entidade).filter(Boolean))];
  const list = S.audit.filter((a) => !S.audF || a.entidade === S.audF);
  const ENT = { sorteio: 'Sorteios', sumula: 'Súmulas', racha: 'Rachas', jogador: 'Jogadores', saldo: 'Saldo importado', galeria: 'Galeria', comunicado: 'Comunicados', financeiro: 'Financeiro', estatuto: 'Estatuto', config: 'Configurações' };
  return `<div class="adm-head"><h2>Histórico de alterações</h2><p>Quem alterou, quando, o que havia antes e o que ficou. As últimas 300 alterações aparecem aqui.</p></div>
  <div class="row" style="align-items:flex-end"><div class="chips"><button class="chip" data-act="aud-f" data-k="" aria-pressed="${!S.audF}">Tudo</button>${ents.map((e) => `<button class="chip" data-act="aud-f" data-k="${esc(e)}" aria-pressed="${S.audF === e}">${esc(ENT[e] || e)}</button>`).join('')}</div><span class="grow"></span>${S.cap.downloads ? `<button class="btn btn-sm" data-act="export" data-k="auditoria" data-f="xlsx">${icon('sheet')}Excel</button>` : ''}</div>
  ${list.length ? `<div class="list">${list.map((a) => `<div class="audit-li"><div><b>${fmtDateTime(a.em)}</b><span class="note" style="display:block" data-uid="${esc(a.por || '')}">${a.por === S.uid ? 'Você' : a.por ? 'Diretoria' : 'Sistema'}</span></div><div><b>${esc(a.acao)}</b>${arr(a.resumo).length ? `<ul>${a.resumo.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}${a.antes || a.depois ? `<details><summary class="small muted">Ver antes e depois</summary><pre>${esc(JSON.stringify({ antes: a.antes, depois: a.depois }, null, 1).slice(0, 6000))}</pre></details>` : ''}</div></div>`).join('')}</div>` : '<div class="empty"><strong>Nenhuma alteração registrada</strong></div>'}`;
}
async function fillNames() {
  const els = $$('[data-uid]'); if (!els.length || !S.cap.user) return;
  const ids = [...new Set(els.map((e) => e.dataset.uid).filter(Boolean))]; if (!ids.length) return;
  try { const ps = await S.cap.user.profiles(ids); for (const e of els) { const p = ps[e.dataset.uid]; if (p && p.name) e.textContent = p.isMe ? `Você (${p.name})` : p.name; } } catch { /* nomes indisponíveis */ }
}

/* ---------- página pública "O clube" ---------- */
function viewClube() {
  const snap = V(); const c = snap.clube || { sobre: '', diretoria: [] };
  const e = snap.estatuto;
  return `<div class="sec-head"><div><h1 class="sec-title">O clube</h1><p class="sec-sub">Associação Senadinho Futebol Clube</p></div></div>
  <section class="card club-card"><img src="${LOGO}" alt="Escudo do Senadinho FC" width="120" height="120"><div class="stack">
    <div class="row" style="gap:6px"><span class="chip red">Fundado em 31/07/2004</span><span class="chip brand">Barra Nova · Marechal Deodoro – AL</span><span class="chip"><span class="cardmark cv"></span><span class="cardmark cz"></span> Vermelho e azul</span></div>
    <p style="white-space:pre-line;max-width:70ch">${esc(c.sobre || '')}</p></div></section>
  <section class="stack"><h2 class="h3">Diretoria</h2>
  ${arr(c.diretoria).length ? `<div class="grid3" style="align-items:start">${c.diretoria.map((d) => `<div class="card stack" style="gap:10px"><span class="eyebrow">${esc(d.cargo)}</span>${arr(d.membros).map((m) => { const p = m.pid ? player(snap, m.pid) : null; return p ? `<button class="leader-who link" style="text-decoration:none;color:inherit" data-act="profile" data-id="${esc(m.pid)}">${avatar(p)}<span class="leader-name">${esc(m.nome || p.apelido)}</span></button>` : `<span class="leader-who"><span class="av">${esc(initials(m.nome))}</span><span class="leader-name">${esc(m.nome)}</span></span>`; }).join('')}</div>`).join('')}</div>` : '<div class="empty"><strong>Diretoria não informada</strong></div>'}
  <p class="note">Pelo estatuto (Art. 3), a diretoria é eleita pelos associados e o mandato do presidente é de dois anos, com eleição em dezembro (Art. 4).</p></section>
  ${e ? `<section class="card row" style="justify-content:space-between"><div><b>Estatuto do clube</b><p class="note">${esc(e.versao || '')} · ${arr(e.blocos).filter((b) => b.t === 'art').length} artigos</p></div><button class="btn" data-route="estatuto">Ler o estatuto</button></section>` : ''}`;
}

/* ====================== exportação ====================== */
function exportBtns(kind, id) {
  if (!S.cap.downloads) return '';
  const suf = S.det && (kind === 'ranking' || kind === 'sumulas') ? ' com datas' : ''; const at = id ? ` data-id="${esc(id)}"` : '';
  return `<div class="row"><button class="btn btn-sm" data-act="export" data-k="${kind}"${at} data-f="xlsx">${icon('sheet')}Excel${suf}</button><button class="btn btn-sm" data-act="export" data-k="${kind}"${at} data-f="pdf">${icon('download')}PDF${suf}</button></div>`;
}
/* planilhas longas (uma linha por jogador e data) para conferir na premiação: a soma de cada jogador bate com o ranking */
function detSheets(snap, st, f) {
  const nome = (pid) => pname(snap, pid);
  const origemB = (b, k) => 'Quadro da diretoria' + (b.refs?.[k] ? ' (até ' + fmtDate(b.refs[k]) + ')' : '');
  const dataB = (b, k) => b.refs?.[k] ? 'até ' + fmtDate(b.refs[k]) : 'temporada ' + b.temporada;
  const rachasDe = (x, campo) => x.rachas.filter((r) => r[campo]).map((r) => `${r.tipo && r.tipo !== 'racha' ? TIPO_TXT[r.tipo] : 'Racha ' + (r.ordem || '')}: ${r[campo]}`).concat(campo === 'a' && x.aDia ? [`anotadas na súmula: ${x.aDia}`] : []).join(' · ');
  const out = [];
  const gols = [], assist = [], vit = [], gk = [], pres = [];
  for (const s of rankList(st, 'gols', snap)) {
    for (const b of arr(s.saldoDet)) if (num(b.l.g)) gols.push([nome(s.pid), dataB(b, 'g'), num(b.l.g), origemB(b, 'g'), '']);
    for (const x of arr(s.det)) if (x.g && x.conta.g) gols.push([nome(s.pid), fmtDate(x.d), x.g, 'Súmula', rachasDe(x, 'g')]);
  }
  for (const s of rankList(st, 'assist', snap)) {
    for (const b of arr(s.saldoDet)) if (num(b.l.a)) assist.push([nome(s.pid), dataB(b, 'a'), num(b.l.a), origemB(b, 'a'), '']);
    for (const x of arr(s.det)) if (x.a && x.conta.a) assist.push([nome(s.pid), fmtDate(x.d), x.a, 'Súmula', rachasDe(x, 'a')]);
  }
  for (const s of rankList(st, 'vitorias', snap)) {
    for (const b of arr(s.saldoDet)) if (num(b.l.v) || num(b.l.e) || num(b.l.d)) vit.push([nome(s.pid), dataB(b, 'v'), num(b.l.v), num(b.l.e), num(b.l.d), origemB(b, 'v')]);
    for (const x of arr(s.det)) if (x.j && x.conta.v) vit.push([nome(s.pid), fmtDate(x.d), x.v, x.e, x.der, 'Súmula']);
  }
  for (const s of rankList(st, 'goleiros', snap)) {
    for (const b of arr(s.saldoDet)) if (num(b.l.gj)) gk.push([nome(s.pid), dataB(b, 'gk'), num(b.l.gj), num(b.l.gs), num(b.l.sg), origemB(b, 'gk')]);
    for (const x of arr(s.det)) if (x.gj && x.conta.gk) gk.push([nome(s.pid), fmtDate(x.d), x.gj, x.gs, x.sg, 'Súmula']);
  }
  for (const s of rankList(st, 'presenca', snap)) {
    const ds = arr(s.det).filter((x) => x.pres).map((x) => [x.d, 'Presente']).concat(arr(s.faltas).map((x) => [x.d, 'Faltou'])).sort((a, b) => a[0].localeCompare(b[0]));
    for (const [d, sit] of ds) pres.push([nome(s.pid), fmtDate(d), sit]);
  }
  out.push({ nome: 'Gols por data', soXlsx: true, cab: ['Jogador', 'Data', 'Gols', 'Origem', 'Rachas'], linhas: gols });
  out.push({ nome: 'Assist. por data', soXlsx: true, cab: ['Jogador', 'Data', 'Assistências', 'Origem', 'Detalhe'], linhas: assist });
  out.push({ nome: 'Vitórias por data', soXlsx: true, cab: ['Jogador', 'Data', 'Vitórias', 'Empates', 'Derrotas', 'Origem'], linhas: vit });
  out.push({ nome: 'Goleiros por data', soXlsx: true, cab: ['Goleiro', 'Data', 'Jogos no gol', 'Gols sofridos', 'Sem sofrer gol', 'Origem'], linhas: gk });
  out.push({ nome: 'Presenças por data', soXlsx: true, cab: ['Jogador', 'Data', 'Situação'], linhas: pres });
  return out;
}
function exportData(kind, id) {
  const snap = V(), f = S.filter; const per = periodLabel(f);
  if (kind === 'ranking') {
    const det = !!S.det; const st = computeStats(snap, f, { det });
    const tabelas = Object.keys(RANKS).map((k) => { const { head, rows } = rankingRows(snap, st, k); return { nome: RANKS[k].label, det, cab: det ? [...head, 'Datas (quadro e súmulas)'] : head, linhas: rows.map(({ s, p, cells }) => [s.rank ? s.rank + 'º' : '—', p.apelido, ...cells.map(String), ...(det ? [detTexto(s, k, f)] : [])]) }; });
    if (det) tabelas.push(...detSheets(snap, st, f));
    return { arquivo: `senadinho-rankings-${tempTag(f)}${det ? '-com-datas' : ''}`, titulo: det ? 'Rankings com datas' : 'Rankings', sub: per, tabelas };
  }
  if (kind === 'extrato') {
    const st = computeStats(snap, f, { det: true }); const s = st.P.get(id); const p = player(snap, id); if (!s) return null;
    const { gk, linhas } = extratoLinhas(snap, s, f);
    const pv = (n, ok) => n === '' ? '' : ok ? n : `(${n})`;
    const resumo = [['Jogos (rachas)', s.j], ['Vitórias', s.v], ['Empates', s.e], ['Derrotas', s.d], ['Aproveitamento', pct(s.aprov)], ['Gols', s.g], ['Assistências', s.a], ['Presenças', s.presencas], ['Faltas', arr(s.faltas).length]];
    if (gk) resumo.push(['Jogos no gol', s.gj], ['Gols sofridos', s.gs], ['Sem sofrer gol', s.sg]);
    const cab = ['Data', 'Rachas', 'V', 'E', 'D', 'Gols', 'Assist.', ...(gk ? ['No gol', 'Sofridos'] : []), 'Detalhe'];
    const rows = linhas.map((x) => [x.data + (x.wd ? ' (' + x.wd + ')' : ''), pv(x.j, x.ok.j), pv(x.v, x.ok.v), pv(x.e, x.ok.v), pv(x.der, x.ok.v), pv(x.g, x.ok.g), pv(x.a, x.ok.a), ...(gk ? [pv(x.gj || '', x.ok.gk), pv(x.gj ? x.gs : '', x.ok.gk)] : []), x.sub || '']);
    const tabs = [
      { nome: 'Resumo', cab: ['Item', 'Total'], linhas: resumo.map(([a, b]) => [a, b]) },
      { nome: 'Extrato por data', det: true, cab, linhas: rows },
    ];
    if (arr(s.faltas).length) tabs.push({ nome: 'Faltas', cab: ['Data', 'Dia'], linhas: s.faltas.map((x) => [fmtDate(x.d), weekday(x.d)]) });
    const nota = linhas.some((x) => x.tipo === 'data' && Object.values(x.ok).some((o) => !o)) ? 'Valores entre parênteses já estão no quadro da diretoria e não somam de novo.' : '';
    return { arquivo: `senadinho-extrato-${norm(p.apelido).replace(/[^a-z0-9]+/g, '-')}-${tempTag(f)}`, titulo: 'Extrato de ' + p.apelido, sub: per, nota, tabelas: tabs };
  }
  if (kind === 'sumulas') {
    const st = computeStats(snap, f, { semSaldo: true, det: !!S.det });
    const rows = [...st.P.values()].filter((s) => pIndex(snap).has(s.pid) && (s.presencas || s.j || s.g || s.a)).sort((a, b) => b.g - a.g || b.a - a.a || b.v - a.v);
    const days = allDays(snap, f);
    return { arquivo: `senadinho-sumulas-${tempTag(f)}${S.det ? '-com-datas' : ''}`, titulo: S.det ? 'Súmulas com datas' : 'Súmulas', sub: per, tabelas: [
      { nome: 'Compilado', cab: ['Jogador', 'Presenças', 'Rachas', 'V', 'E', 'D', 'Gols', 'Assist.'], linhas: rows.map((s) => [pname(snap, s.pid), s.presencas, s.j, s.v, s.e, s.d, s.g, s.a].map(String)) },
      { nome: 'Rachas', cab: ['Data', 'Racha', 'Time A', 'Placar', 'Time B', 'Gols'], linhas: days.slice().reverse().flatMap((d) => d.rachas.map((m, i) => [fmtDate(d.data), String(m.ordem || i + 1), m.timeA, `${num(m.placarA)} × ${num(m.placarB)}`, m.timeB, arr(m.jogadores).filter((r) => num(r.g)).map((r) => pname(snap, r.pid) + (num(r.g) > 1 ? ` (${num(r.g)})` : '')).join(', ')])) },
      { nome: 'Assistências e presença', cab: ['Data', 'Presentes', 'Assistências'], linhas: days.slice().reverse().map((d) => [fmtDate(d.data), String(dayTotals(snap, d).presentes), arr(d.assist).map((x) => pname(snap, x.pid) + (num(x.n) > 1 ? ` (${num(x.n)})` : '')).join(', ')]) },
      ...(S.det ? [{ nome: 'Jogador por data', grupo: true, cab: ['Jogador', 'Data', 'Presente', 'Rachas', 'V', 'E', 'D', 'Gols', 'Assist.', 'Detalhe'], linhas: rows.slice().sort((a, b) => pname(snap, a.pid).localeCompare(pname(snap, b.pid), 'pt')).flatMap((s) => arr(s.det).map((x) => [pname(snap, s.pid), fmtDate(x.d), x.pres ? 'Sim' : 'Não consta', x.j, x.v, x.e, x.der, x.g, x.a, linhaTxt(x)]).concat(arr(s.faltas).map((x) => [pname(snap, s.pid), fmtDate(x.d), 'Faltou', '', '', '', '', '', '', ''])).sort((a, b) => a[0].localeCompare(b[0], 'pt') || a[1].split('/').reverse().join('').localeCompare(b[1].split('/').reverse().join('')))) }] : []),
    ] };
  }
  if (kind === 'financeiro' || kind === 'financeiro-adm') {
    let sem;
    if (kind === 'financeiro') sem = arr(snap.financeiro.semestres).find((s) => s.id === S.fin.sem);
    else sem = computeSemestres(Object.entries(S.L.fin_lanc || {}).map(([id, l]) => ({ id, ...l })), S.L.fin_sem || {}).find((s) => s.id === S.finAdm);
    if (!sem) return null;
    return { arquivo: `senadinho-financeiro-${sem.id}`, titulo: 'Prestação de contas · ' + semLabel(sem.id), sub: kind === 'financeiro' ? 'Demonstrativo publicado' : 'Relatório interno da diretoria', tabelas: [
      { nome: 'Resumo', cab: ['Saldo inicial', 'Receitas', 'Despesas', 'Saldo final'], linhas: [[brl(sem.saldoInicial), brl(sem.receitas), brl(sem.despesas), brl(sem.saldoFinal)]] },
      { nome: 'Movimentações', cab: ['Data', 'Tipo', 'Categoria', 'Descrição', 'Valor'], linhas: sem.lancamentos.map((l) => [fmtDate(l.data), l.tipo === 'receita' ? 'Receita' : 'Despesa', l.categoria || '', l.descricao || '', (l.tipo === 'receita' ? '' : '-') + brl(l.valor)]) },
    ] };
  }
  if (kind === 'auditoria') return { arquivo: 'senadinho-historico-alteracoes', titulo: 'Histórico de alterações', sub: 'Últimas 300 alterações', tabelas: [{ nome: 'Alterações', cab: ['Quando', 'Ação', 'Detalhes'], linhas: S.audit.map((a) => [fmtDateTime(a.em), a.acao, arr(a.resumo).join(' | ')]) }] };
  return null;
}
async function doExport(kind, fmt, id) {
  const dl = S.cap.downloads; if (!dl) return;
  const d = exportData(kind, id); if (!d) return toast('Nada para exportar.', 'err');
  try {
    let data;
    if (fmt === 'xlsx') {
      await loadScript(LIB.xlsx); const X = window.XLSX; const wb = X.utils.book_new();
      for (const t of d.tabelas) { const ws = X.utils.aoa_to_sheet([t.cab, ...t.linhas, ...(d.nota && t.det ? [[], [d.nota]] : [])]); ws['!cols'] = t.cab.map((_, i) => ({ wch: Math.min(t.det && i === t.cab.length - 1 ? 90 : 48, Math.max(8, ...[t.cab, ...t.linhas].map((r) => String(r[i] ?? '').length + 2))) })); if (t.linhas.length) ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: t.linhas.length, c: t.cab.length - 1 } }) }; X.utils.book_append_sheet(wb, ws, t.nome.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ')); }
      data = new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })]);
    } else {
      await loadScript(LIB.jspdf).catch(() => loadScript(LIB.jspdfFull)); await loadScript(LIB.autotable);
      const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
      doc.setFillColor(11, 34, 99); doc.rect(0, 0, 595, 64, 'F'); doc.setTextColor(255, 255, 255); doc.setFontSize(18); doc.text('SENADINHO FC', 40, 32); doc.setFontSize(10); doc.text(d.titulo + ' · ' + d.sub, 40, 50);
      doc.setTextColor(13, 23, 51); let y = 90;
      if (d.nota) { doc.setFontSize(9); doc.setTextColor(95, 106, 138); doc.text(d.nota, 40, y - 10); doc.setTextColor(13, 23, 51); y += 6; }
      for (const t of d.tabelas) {
        if (t.soXlsx) continue;
        if (y > 740) { doc.addPage(); y = 50; }
        doc.setFontSize(12); doc.text(t.nome, 40, y);
        const last = t.cab.length - 1;
        const colSt = t.det ? Object.fromEntries(t.cab.map((_, i) => [i, i === last ? { cellWidth: 'auto', fontSize: 7.5 } : { cellWidth: 'wrap' }])) : {};
        let body = t.linhas.map((r) => r.map((c) => (c === null || c === undefined) ? '' : String(c)));
        if (t.grupo) body = body.map((r, i) => (i && body[i - 1][0] === r[0]) ? ['', ...r.slice(1)] : r);
        doc.autoTable({ head: [t.cab], body, startY: y + 8, margin: { left: 40, right: 40 }, styles: { fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' }, columnStyles: colSt, headStyles: { fillColor: [11, 34, 99] }, alternateRowStyles: { fillColor: [243, 246, 252] } });
        y = doc.lastAutoTable.finalY + 26;
      }
      const pages = doc.getNumberOfPages(); for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(95, 106, 138); doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')} · página ${i} de ${pages}`, 40, 820); }
      data = new Blob([doc.output('arraybuffer')]);
    }
    await dl.save({ filename: `${d.arquivo}.${fmt}`, data });
  } catch (e) {
    if (e && e.code === 'declined') return;
    console.error(e); toast(e && e.message === 'lib' ? 'Não foi possível carregar o gerador de arquivos. Tente de novo.' : 'Não foi possível gerar o arquivo.', 'err');
  }
}
async function downloadEstatutoPDF() {
  const e = V().estatuto; if (!e || !e.pdf) return;
  if (!S.cap.downloads) { zoomPdfFallback(e.pdf); return; }
  try { if (!blobURL(e.pdf)) throw new Error('sem arquivo'); const r = await fetch(blobURL(e.pdf)); if (!r.ok) throw new Error('http'); const b = await r.blob(); await S.cap.downloads.save({ filename: 'Estatuto Senadinho FC.pdf', data: b }); }
  catch (err) { if (err && err.code === 'declined') return; zoomPdfFallback(e.pdf); }
}
function zoomPdfFallback(id) { openModal(`<div class="modal-head"><h3 class="h3">Estatuto em PDF</h3><button class="icon-btn" data-act="close-modal" aria-label="Fechar">×</button></div><div class="modal-body"><p>O download direto não está disponível nesta visualização. Abra o PDF pelo link abaixo:</p><p>${blobURL(id) ? `<a href="${esc(blobURL(id))}" target="_blank" rel="noopener">Abrir o estatuto em PDF</a>` : SITE ? `O PDF está no <a href="${esc(SITE.portal)}" target="_blank" rel="noopener">portal ao vivo</a>.` : ''}</p></div>`); }
/* ====================== SORTEADOR DE TIMES ====================== */
const SR_POS = { goleiro: 'Goleiro', zagueiro: 'Zagueiro', lateral: 'Lateral', meio: 'Meio-campo', atacante: 'Atacante' };
const SR_POS_C = { goleiro: 'GOL', zagueiro: 'ZAG', lateral: 'LAT', meio: 'MEI', atacante: 'ATA' };
const SR_CAR = { defensivo: 'Defensivo', equilibrado: 'Equilibrado', ofensivo: 'Ofensivo' };
const SR_MET = ['tecnico', 'defesa', 'ataque', 'fisico', 'disciplina'];
const SR_MET_TXT = { tecnico: 'Técnico', defesa: 'Defesa', ataque: 'Ataque', fisico: 'Físico', disciplina: 'Disciplina' };
const SR_PESOS_TXT = { tecnico: 'Nível técnico', defesa: 'Capacidade defensiva', ataque: 'Capacidade ofensiva', fisico: 'Condicionamento físico', disciplina: 'Disciplina tática', posicoes: 'Distribuição das posições', referencias: 'Zagueiros fixos em times diferentes' };
const SR_PADRAO = { linha: 7, tolerancia: 5, variedade: 8, refSeparadas: true, nomes: ['Azul', 'Vermelho'], pesos: { tecnico: 10, defesa: 8, ataque: 7, fisico: 4, disciplina: 4, posicoes: 6, referencias: 10 } };
const SR_POS_DEF = { goleiro: 0, zagueiro: 1, lateral: 0.8, meio: 0.6, atacante: 0.3 };
const SR_POS_OFF = { goleiro: 0, zagueiro: 0.35, lateral: 0.55, meio: 0.7, atacante: 1 };
const SR_CAR_DEF = { defensivo: 1.15, equilibrado: 1, ofensivo: 0.85 };
const SR_CAR_OFF = { defensivo: 0.85, equilibrado: 1, ofensivo: 1.1 };
const DIAS_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const diaLongo = (iso) => { const d = new Date(iso + 'T12:00:00'); return isNaN(d) ? '' : DIAS_LONGO[d.getDay()]; };
const clamp15 = (v, d = 3) => { const n = parseInt(v, 10); return n >= 1 && n <= 5 ? n : d; };
S.sr = { tab: 'dia', res: null, sel: null, ign: [], conflito: null, colar: false, colarTxt: '', colarRes: null, subst: null, confirm: null, perfEd: null, perfMud: new Set(), perfQ: '', perfPadrao: false, ch: null, chTimer: null, chDirty: false, img: null, histAberto: null };

/* ---------- configuração ---------- */
function srRegras(src) {
  const r = src || S.L.sorteio?.regras || {};
  const pesos = { ...SR_PADRAO.pesos };
  for (const k in pesos) if (r.pesos && r.pesos[k] !== undefined && r.pesos[k] !== '' && Number.isFinite(+r.pesos[k])) pesos[k] = Math.max(0, Math.min(10, +r.pesos[k]));
  return {
    linha: Math.max(3, Math.min(11, parseInt(r.linha, 10) || SR_PADRAO.linha)),
    tolerancia: Math.max(1, Math.min(30, +r.tolerancia || SR_PADRAO.tolerancia)),
    variedade: Math.max(1, Math.min(30, parseInt(r.variedade, 10) || SR_PADRAO.variedade)),
    refSeparadas: r.refSeparadas !== false,
    nomes: [str(r.nomes?.[0]) || 'Azul', str(r.nomes?.[1]) || 'Vermelho'],
    pesos,
    restricoes: arr(r.restricoes).filter((x) => x && x.a && x.b && x.a !== x.b),
    goleirosFixos: arr(r.goleirosFixos).filter((pid, i, all) => pid && all.indexOf(pid) === i),
  };
}
function srPerfisDoc() { return S.L.sorteio?.perfis?.jogadores || {}; }
function srPerfil(pid, src) {
  const raw = (src || srPerfisDoc())[pid];
  if (!raw) { const gk = norm(S.L.players?.[pid]?.posicao) === 'goleiro'; return { pos: gk ? 'goleiro' : 'meio', pos2: '', tec: 3, fis: 3, car: 'equilibrado', disc: 3, fixo: false, padrao: true }; }
  const pos = SR_POS[raw.pos] ? raw.pos : 'meio';
  return { pos, pos2: SR_POS[raw.pos2] && raw.pos2 !== pos && raw.pos2 !== 'goleiro' ? raw.pos2 : '', tec: clamp15(raw.tec), fis: clamp15(raw.fis), car: SR_CAR[raw.car] ? raw.car : 'equilibrado', disc: clamp15(raw.disc), fixo: !!raw.fixo, padrao: false };
}
const srNome = (pid) => S.L.players?.[pid]?.apelido || pname(V(), pid);
const srRegraTxt = (r) => `${srNome(r.a)} × ${srNome(r.b)}`;

/* ---------- motor de balanceamento ---------- */
function srVet(pf, comoGoleiro) {
  if (comoGoleiro) return [pf.tec, pf.tec, 0, pf.fis, pf.disc];
  const mix = (t) => pf.pos2 ? 0.8 * t[pf.pos] + 0.2 * t[pf.pos2] : t[pf.pos];
  const def = pf.tec * mix(SR_POS_DEF) * SR_CAR_DEF[pf.car] * (0.6 + 0.4 * pf.disc / 5) * (pf.fixo ? 1.2 : 1);
  const off = pf.tec * mix(SR_POS_OFF) * SR_CAR_OFF[pf.car];
  return [pf.tec, def, off, pf.fis, pf.disc];
}
function srForca(t, w) { let s = 0, ws = 0; for (const k of SR_MET) { s += (w[k] || 0) * t[k]; ws += w[k] || 0; } return ws ? s / ws : 0; }
function srTotais(lin, gk, perfil, pesos) {
  const t = { tecnico: 0, defesa: 0, ataque: 0, fisico: 0, disciplina: 0, pos: { zagueiro: 0, lateral: 0, meio: 0, atacante: 0, goleiro: 0 }, refs: 0, n: lin.length };
  const add = (v) => SR_MET.forEach((k, i) => { t[k] += v[i]; });
  for (const pid of lin) { const pf = perfil(pid); add(srVet(pf, false)); t.pos[pf.pos]++; if (pf.fixo) t.refs++; }
  /* goleiros não entram no equilíbrio: jogam por ordem de chegada */
  t.forca = srForca(t, pesos);
  return t;
}
function srDiff(A, B) { const m = Math.max(A.forca, B.forca); return m > 0 ? Math.abs(A.forca - B.forca) / m * 100 : 0; }
function* srCombos(n, k) {
  if (k <= 0 || k > n) { if (k === 0) yield 0; return; }
  let x = (1 << k) - 1; const lim = 1 << n;
  while (x < lim) { yield x; const c = x & -x, r = x + c; x = (((r ^ x) >>> 2) / c) | r; }
}
const srKey = (a, b) => [[...a].sort().join(','), [...b].sort().join(',')].sort().join('|');
function srViavel(n, kA, pares) {
  const fix = n % 2 === 0;
  for (const mask of srCombos(n, kA)) {
    if (fix && !(mask & 1)) continue;
    let ok = true; for (const [i, j] of pares) if (((mask >> i) & 1) === ((mask >> j) & 1)) { ok = false; break; }
    if (ok) return true;
  }
  return false;
}
function srDiagnostico(n, kA, regras, idx) {
  const P = (list) => list.map((r) => [idx.get(r.a), idx.get(r.b)]);
  const sozinhas = regras.filter((r) => srViavel(n, kA, P(regras.filter((x) => x !== r))));
  if (sozinhas.length) return { envolvidas: sozinhas, combos: sozinhas.map((r) => [r]) };
  const duplas = [];
  for (let i = 0; i < regras.length; i++) for (let j = i + 1; j < regras.length; j++) if (srViavel(n, kA, P(regras.filter((x, k) => k !== i && k !== j)))) duplas.push([regras[i], regras[j]]);
  if (duplas.length) return { envolvidas: [...new Set(duplas.flat())], combos: duplas };
  return { envolvidas: regras, combos: [] };
}
/* ids: jogadores de linha (na ordem de chegada); gks: goleiros do dia, na ordem de chegada (1º → time 1, 2º → time 2, fora do equilíbrio) */
function srSortear({ ids, gks, perfil, regras, ignorar = [], evitar = [], rand = Math.random }) {
  const n = ids.length, kA = Math.floor(n / 2);
  const w = regras.pesos, wRef = regras.refSeparadas ? (w.referencias || 0) : 0;
  const V = ids.map((pid) => { const pf = perfil(pid); return { v: srVet(pf, false), pos: pf.pos, fixo: pf.fixo }; });
  const idx = new Map(ids.map((p, i) => [p, i]));
  const ativas = regras.restricoes.filter((r) => r.ativa !== false && idx.has(r.a) && idx.has(r.b));
  const valem = ativas.filter((r) => !ignorar.includes(r.id));
  const pares = valem.map((r) => [idx.get(r.a), idx.get(r.b)]);
  const totalRefs = V.filter((x) => x.fixo).length;
  const tot = [0, 0, 0, 0, 0]; for (const x of V) for (let k = 0; k < 5; k++) tot[k] += x.v[k];
  const fix = n % 2 === 0;
  const validas = []; let total = 0;
  for (const mask of srCombos(n, kA)) {
    if (fix && !(mask & 1)) continue;
    total++;
    let ok = true; for (const [i, j] of pares) if (((mask >> i) & 1) === ((mask >> j) & 1)) { ok = false; break; }
    if (!ok) continue;
    const a = [0, 0, 0, 0, 0]; const pa = { zagueiro: 0, lateral: 0, meio: 0, atacante: 0, goleiro: 0 }, pb = { zagueiro: 0, lateral: 0, meio: 0, atacante: 0, goleiro: 0 }; let ra = 0;
    for (let i = 0; i < n; i++) {
      if ((mask >> i) & 1) { const v = V[i].v; for (let k = 0; k < 5; k++) a[k] += v[k]; pa[V[i].pos]++; if (V[i].fixo) ra++; } else pb[V[i].pos]++;
    }
    let pd = 0; for (const p of ['zagueiro', 'lateral', 'meio', 'atacante']) pd += Math.abs(pa[p] - pb[p]);
    const refPen = Math.max(0, Math.abs(2 * ra - totalRefs) - (totalRefs % 2));
    const base = (w.posicoes || 0) * pd * 0.05 + wRef * refPen * 0.5;
    let c = base;
    for (let k = 0; k < 5; k++) { const A = a[k], B = tot[k] - a[k]; const m = (A + B) / 2; if (m > 0) c += (w[SR_MET[k]] || 0) * Math.abs(A - B) / m; }
    validas.push({ mask, c });
  }
  if (!validas.length) return { ok: false, total, ativas, diag: srDiagnostico(n, kA, valem, idx) };
  for (let i = validas.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [validas[i], validas[j]] = [validas[j], validas[i]]; }
  validas.sort((x, y) => x.c - y.c);
  const melhor = validas[0].c, lim = melhor + Math.max(0.12, melhor * 0.25);
  let pool = validas.filter((x) => x.c <= lim).slice(0, regras.variedade);
  const ladoA = (mask) => ids.filter((_, i) => (mask >> i) & 1), ladoB = (mask) => ids.filter((_, i) => !((mask >> i) & 1));
  const evit = new Set(evitar);
  const novos = pool.filter((x) => !evit.has(srKey(ladoA(x.mask), ladoB(x.mask))));
  if (novos.length) pool = novos;
  const pick = pool[Math.floor(rand() * pool.length)];
  let times = [{ jogadores: ladoA(pick.mask) }, { jogadores: ladoB(pick.mask) }];
  if (rand() < 0.5) times = [times[1], times[0]];
  times.forEach((t, i) => { t.nome = regras.nomes[i]; t.gk = gks[i] || null; });
  return { ok: true, times, ignoradas: ativas.filter((r) => ignorar.includes(r.id)), analise: { total, validas: validas.length, pool: pool.length, melhor, escolhido: pick.c } };
}
function srViolacoes(R, rg) {
  const out = []; const ign = new Set(arr(R.ignoradas).map((r) => r.id));
  const timeDe = new Map(); R.times.forEach((t, i) => t.jogadores.forEach((p) => timeDe.set(p, i)));
  for (const r of rg.restricoes) if (r.ativa !== false && !ign.has(r.id) && timeDe.has(r.a) && timeDe.get(r.a) === timeDe.get(r.b)) out.push({ r, txt: `${srRegraTxt(r)} estão no mesmo time (${R.times[timeDe.get(r.a)].nome}).` });
  return out;
}

/* ---------- lista de chegada ---------- */
function srCh() {
  if (!S.sr.ch) {
    const d = S.L.sorteio?.chegada || {}; const ok = (pid) => !!S.L.players?.[pid];
    S.sr.ch = { data: validDate(d.data) || proximaPartida(V()).data, racha: [1, 2].includes(+d.racha) ? +d.racha : 1, ordem: [...new Set(arr(d.ordem).filter(ok))], goleiros: [...new Set(arr(d.goleiros).filter(ok))], lados: Array.isArray(d.lados) && d.lados.length === 2 ? d.lados.map((x) => (x && ok(x) ? x : null)) : null, ladosEm: d.ladosEm || null };
    const antes = JSON.stringify(S.sr.ch.lados); srLados(S.sr.ch);
    if (JSON.stringify(S.sr.ch.lados) !== antes) setTimeout(() => srChMudou(true), 0);
  }
  return S.sr.ch;
}
/* os 2 primeiros goleiros a chegar jogam; o lado de cada um é sorteado assim que chegam (e de novo só se a dupla mudar) */
function srLados(ch, forcar) {
  const g = ch.goleiros.slice(0, 2);
  if (!g.length) { ch.lados = null; return [null, null]; }
  const atual = Array.isArray(ch.lados) ? ch.lados : null;
  const mesma = atual && atual.filter(Boolean).sort().join() === [...g].sort().join();
  if (!mesma || forcar) {
    const sorte = srRand() < 0.5;
    ch.lados = g.length === 2 ? (sorte ? [g[0], g[1]] : [g[1], g[0]]) : (sorte ? [g[0], null] : [null, g[0]]);
    ch.ladosEm = nowISO();
  }
  return ch.lados;
}
function srChMudou(soGoleiros) {
  S.sr.chDirty = true; srLados(S.sr.ch);
  if (soGoleiros) {
    /* goleiros não entram no equilíbrio: o resultado só troca quem está no gol, sem novo sorteio dos times */
    const R = S.sr.res, L = S.sr.ch.lados || [null, null], g = S.sr.ch.goleiros;
    if (R && (R.times[0].gk !== (L[0] || null) || R.times[1].gk !== (L[1] || null) || R.goleiros.join() !== g.join())) { R.times[0].gk = L[0] || null; R.times[1].gk = L[1] || null; R.goleiros = g.slice(); R.salvoId = null; R.publicado = false; }
  } else { S.sr.ign = []; if (S.sr.res) S.sr.res.desatualizado = true; S.sr.conflito = null; }
  clearTimeout(S.sr.chTimer);
  S.sr.chTimer = setTimeout(async () => {
    try { await dbSet('sorteio/chegada', { ...S.sr.ch, atualizadoEm: nowISO(), por: S.uid || null }); } catch (e) { toast(dbErr(e), 'err'); }
    S.sr.chDirty = false;
  }, 700);
}
function srAdd(pid, comoGoleiro) {
  const ch = srCh(); if (!pid || ch.ordem.includes(pid) || ch.goleiros.includes(pid)) return false;
  if (comoGoleiro ?? (srGkFixos().includes(pid) || srPerfil(pid).pos === 'goleiro')) ch.goleiros.push(pid); else ch.ordem.push(pid);
  return true;
}
function srParseLista(txt) {
  const out = [];
  for (let l of String(txt || '').split(/\r?\n/)) {
    const gk = /🧤|goleir|\(gol\)/i.test(l);
    l = l.replace(/\p{Extended_Pictographic}/gu, ' ').replace(/\(.*?\)/g, ' ').replace(/^[\s>*•·\-–—]*\d{1,3}\s*[-–.)ºª°:]?\s*/, '').replace(/^[\s\-–—*•·:]+/, '').replace(/[*_~]/g, '').replace(/\s{2,}/g, ' ').trim();
    if (!l || l.length > 40 || /^(times?|espera|goleiros?|linha)\s*:?$/i.test(l) || /\b(lista|racha|sorteio|senadinho)\b/i.test(l) || /\d{1,2}\s*\/\s*\d{1,2}/.test(l)) continue;
    out.push({ nome: l, gk });
  }
  return out;
}

/* ---------- vista pública ---------- */
function srTeamCard(t, i, o = {}) {
  const nm = o.nome || ((pid) => pname(V(), pid));
  const item = (pid, pos, k, gk) => {
    const cls = `sr-p ${o.sel && o.sel.pid === pid ? 'sel' : ''} ${o.viol && o.viol.has(pid) ? 'viol' : ''}`;
    const inner = `<span class="pos-tag ${gk ? 'goleiro' : esc(pos)}">${gk ? 'GOL' : esc(SR_POS_C[pos] || '—')}</span><span class="nm">${esc(nm(pid))}</span>${o.admin && !gk && srPerfil(pid).fixo ? '<span class="ref" title="Zagueiro fixo, referência defensiva">REF</span>' : ''}`;
    return `<li>${o.admin ? `<button class="${cls}" data-act="sr-tap" data-t="${gk ? 'g' + i : i}" data-pid="${esc(pid)}" aria-pressed="${!!(o.sel && o.sel.pid === pid)}">${inner}</button>` : `<div class="${cls} static">${inner}</div>`}</li>`;
  };
  const jog = t.jogadores.map((j) => typeof j === 'string' ? { pid: j, pos: srPerfil(j).pos } : j);
  return `<div class="sr-team ${i ? 'b' : 'a'}"><header>${o.admin ? `<input class="tn" id="sr-tn-${i}" data-srf="tn" data-i="${i}" value="${esc(t.nome)}" aria-label="Nome do time ${i + 1}">` : `<span class="tn">${esc(t.nome)}</span>`}${o.metr ? `<span class="forca">Força ${dec(o.metr.forca, 2)}</span>` : `<span class="forca">${jog.length} na linha</span>`}</header>
    <ul>${t.gk ? item(t.gk, 'goleiro', -1, true) : ''}${jog.map((j, k) => item(j.pid, j.pos, k, false)).join('')}</ul>
    ${o.metr ? `<div class="sr-met">${SR_MET.map((k) => `<div><b>${dec(o.metr[k], k === 'defesa' || k === 'ataque' ? 1 : 0)}</b><span>${SR_MET_TXT[k]}</span></div>`).join('')}</div>` : ''}</div>`;
}
function srEqChip(eq, tol) { const d = 100 - eq; const cls = d <= tol ? 'ok' : d <= 2 * tol ? 'warn' : 'err'; const txt = d <= tol ? 'Equilibrado' : d <= 2 * tol ? 'Aceitável' : 'Desequilibrado'; return `<span class="chip ${cls}">${txt} · ${dec(eq, 0)}%</span>`; }
function srPublicHTML(snap) {
  const ss = arr(snap.sorteios);
  const como = `<section class="card stack"><h2 class="h3">Como o sorteio funciona</h2>
    <ul class="sr-como"><li>Entram os <b>16 primeiros</b> pela ordem de chegada: <b>14 de linha</b>, em dois times de 7, e <b>2 goleiros</b>. Quem chega depois fica na lista de espera.</li>
    <li>Os goleiros não têm critério de nível: jogam os 2 primeiros a chegar, e o lado de cada um é sorteado.</li>
    <li>Para os jogadores de linha, o sistema analisa todas as divisões possíveis e escolhe, entre as mais equilibradas, uma por sorteio. Pesam o nível técnico, a defesa, o ataque, o físico, a disciplina tática e as posições.</li>
    <li>Os zagueiros de referência ficam em times diferentes sempre que possível, e as restrições definidas pela diretoria são respeitadas.</li></ul></section>`;
  if (!ss.length) return `<div class="sec-head"><div><h1 class="sec-title">Sorteio dos times</h1><p class="sec-sub">Times equilibrados a partir da ordem de chegada</p></div></div>
    <div class="empty"><strong>Nenhum sorteio publicado ainda</strong>Os times do sábado aparecem aqui assim que a diretoria fizer o sorteio.</div>${como}`;
  const ult = ss[0].data; const doDia = ss.filter((s) => s.data === ult).sort((a, b) => a.racha - b.racha);
  const datas = [...new Set(ss.map((s) => s.data))].filter((d) => d !== ult);
  return `<div class="sec-head"><div><h1 class="sec-title">Sorteio dos times</h1><p class="sec-sub">${esc(diaLongo(ult))}, ${fmtDate(ult)}</p></div></div>
  ${doDia.map((s) => `<section class="card stack"><div class="card-head" style="margin:0"><h2 class="h3">Racha ${s.racha}</h2>${srEqChip(s.equilibrio, s.tol || 5)}</div>
    <div class="sr-teams">${s.times.map((t, i) => srTeamCard(t, i)).join('')}</div>
    ${arr(s.espera).length ? `<p class="note"><b>Lista de espera:</b> ${s.espera.map((p) => esc(pname(snap, p))).join(', ')}</p>` : ''}</section>`).join('')}
  ${como}
  ${datas.length ? `<section class="stack"><h2 class="h3">Sorteios anteriores</h2><div class="list">${datas.map((d) => `<button class="li" style="cursor:pointer;color:inherit;text-align:left" data-act="sr-pub-dia" data-k="${esc(d)}"><span class="grow"><b>${esc(diaLongo(d))}, ${fmtDate(d)}</b><span class="note">${ss.filter((s) => s.data === d).length} racha(s)</span></span><span class="chip">Ver times</span></button>`).join('')}</div></section>` : ''}`;
}
function srPubDiaModal(data) {
  const snap = V(); const ss = arr(snap.sorteios).filter((s) => s.data === data).sort((a, b) => a.racha - b.racha); if (!ss.length) return;
  openModal(`<div class="modal-head"><div class="grow"><span class="eyebrow" style="color:var(--band-muted)">Sorteio dos times</span><h3 class="h3">${esc(diaLongo(data))}, ${fmtDate(data)}</h3></div><button class="icon-btn" data-act="close-modal" aria-label="Fechar">×</button></div>
  <div class="modal-body">${ss.map((s) => `<div class="stack"><div class="row"><b>Racha ${s.racha}</b>${srEqChip(s.equilibrio, 5)}</div><div class="sr-teams">${s.times.map((t, i) => srTeamCard(t, i)).join('')}</div></div>`).join('')}</div>`, { wide: true });
}

/* ---------- vista da diretoria ---------- */
const SR_TABS = [['dia', 'Sorteio do dia'], ['perfis', 'Jogadores e notas'], ['restricoes', 'Restrições'], ['pesos', 'Pesos e regras'], ['historico', 'Histórico']];
function viewSorteio() {
  if (!S.campo && (!S.admin || S.view === 'pub' || !canDo('sorteio'))) return campoCardHTML() + srPublicHTML(V());
  if (S.loaded.size < COLS.length) return '<div class="sec-head"><h1 class="sec-title">Sorteio dos times</h1></div><div class="empty"><strong>Carregando os dados do sorteador…</strong></div>';
  const nPad = livePlayersList().filter((p) => p.ativo && !srPerfisDoc()[p.id] && srPerfil(p.id).pos !== 'goleiro').length;
  const body = { dia: srDiaHTML, perfis: srPerfisHTML, restricoes: srRestricoesHTML, pesos: srPesosHTML, historico: srHistoricoHTML }[S.sr.tab] || srDiaHTML;
  return `<div class="sec-head"><div><h1 class="sec-title">Sorteio dos times</h1><p class="sec-sub">${S.campo ? 'Sorteio do campo · funciona sem internet e fica salvo só neste aparelho' : 'Área da diretoria · os integrantes veem só os times publicados'}</p></div>${S.campo ? '<button class="btn" data-act="campo-sair">Sair do sorteio do campo</button>' : ''}</div>
  <div class="seg sr-sub" role="group" aria-label="Seções do sorteador">${SR_TABS.filter(([k]) => !S.campo || ['dia', 'historico'].includes(k)).map(([k, l]) => `<button data-act="sr-tab" data-k="${k}" aria-pressed="${S.sr.tab === k}">${l}${k === 'perfis' && nPad ? ` <span class="chip warn" style="padding:0 6px">${nPad}</span>` : ''}</button>`).join('')}</div>
  <div id="sr" class="stack">${body()}</div>`;
}
function srResAtual() {
  if (S.sr.res) return S.sr.res;
  const ch = srCh();
  const salvo = Object.entries(S.L.sorteios || {}).filter(([, s]) => s.data === ch.data && num(s.racha) === ch.racha).sort((a, b) => String(b[1].criadoEm).localeCompare(String(a[1].criadoEm)))[0];
  if (!salvo) return null;
  const [id, s] = salvo;
  return (S.sr.res = { ok: true, salvoId: id, publicado: !!s.publicado, data: s.data, racha: num(s.racha) || 1, ordem: arr(s.ordem), goleiros: arr(s.goleiros), espera: arr(s.espera), times: arr(s.times).map((t) => ({ nome: t.nome, gk: t.gk || null, jogadores: arr(t.jogadores).map((j) => j.pid) })), ignoradas: arr(s.regrasFlexIds).map((rid) => srRegras().restricoes.find((r) => r.id === rid)).filter(Boolean), analise: s.analise || null, manual: !!s.ajusteManual });
}
function srGkFixos(rg) {
  const r = rg || srRegras(); const ok = (pid) => S.L.players?.[pid] && S.L.players[pid].ativo !== false;
  const l = r.goleirosFixos.filter(ok);
  return l.length ? l : livePlayersList().filter((p) => p.ativo && srPerfil(p.id).pos === 'goleiro').map((p) => p.id);
}
function srAvisoLados(ch) { const L = ch.lados || []; const n = srRegras().nomes; const t = [0, 1].filter((k) => L[k]).map((k) => `${srNome(L[k])} no ${n[k]}`); if (t.length) toast('Lados sorteados: ' + t.join(' e ') + '.'); }
function srGoleirosHTML(ch, rg, fixos, usados) {
  const todos = [...fixos, ...ch.goleiros.filter((g) => !fixos.includes(g))];
  const L = Array.isArray(ch.lados) ? ch.lados : [null, null];
  const btn = (pid) => {
    const i = ch.goleiros.indexOf(pid); const on = i >= 0; const extra = !fixos.includes(pid); const t = on ? L.indexOf(pid) : -1;
    const tag = !on ? 'Não chegou' : t >= 0 ? `${i + 1}º · sorteado: ${rg.nomes[t]}` : `${i + 1}º · reserva`;
    return `<button class="sr-gk ${on ? 'on t' + (t >= 0 ? t : 2) : ''}" data-act="sr-gk-tog" data-pid="${esc(pid)}" aria-pressed="${on}"><b>${esc(srNome(pid))}</b><small>${esc(tag)}${extra ? ' · avulso' : ''}</small></button>`;
  };
  return `<div class="stack" style="gap:8px"><div class="row" style="justify-content:space-between"><span class="eyebrow">Goleiros · toque na ordem de chegada</span>${ch.goleiros.length ? '<button class="link small" data-act="sr-gk-sortear">Sortear lados de novo</button>' : ''}</div>
    <div class="sr-gks" role="group" aria-label="Goleiros">${todos.map(btn).join('')}</div>
    ${L[0] || L[1] ? `<p class="small" style="font-weight:600">Lados sorteados: ${[0, 1].filter((k) => L[k]).map((k) => `${esc(srNome(L[k]))} no ${esc(rg.nomes[k])}`).join(' e ')}.</p>` : ''}
    <p class="note">Sem critério de nível: jogam os 2 primeiros a chegar, e o lado de cada um é sorteado assim que o 2º é marcado. Os outros ficam de reserva. Toque de novo para desmarcar.</p>
    <select class="inp" id="sr-gk-outro" data-srchg="gk-outro" aria-label="Outro jogador no gol" style="font-size:13px"><option value="">+ Outro jogador no gol hoje…</option>${playerOptions(undefined, usados)}</select></div>`;
}
function srDiaHTML() {
  const ch = srCh(); const rg = srRegras(); const cap = 2 * rg.linha;
  const hoje = todayISO(); const antiga = ch.data < hoje && (ch.ordem.length || ch.goleiros.length);
  const fixos = srGkFixos(rg);
  const usados = new Set([...ch.ordem, ...ch.goleiros, ...fixos]);
  const R = srResAtual();
  return `<div class="sr-grid">
  <section class="card stack" aria-label="Ordem de chegada">
    <div class="card-head" style="margin:0"><h2 class="h3">Ordem de chegada</h2><span class="chip ${ch.ordem.length >= cap && ch.goleiros.length >= 2 ? 'ok' : ''}">${Math.min(ch.ordem.length, cap) + Math.min(ch.goleiros.length, 2)} de ${cap + 2}</span></div>
    <p class="note">Os ${cap + 2} primeiros jogam: ${cap} de linha (${rg.linha} por time) e 2 goleiros, por ordem de chegada.</p>
    <div class="row" style="align-items:flex-end"><label class="field" style="width:160px"><span>Data</span><input type="date" id="sr-data" data-srf="data" value="${esc(ch.data)}"></label>
      <div class="field"><span>Racha</span><div class="seg" role="group" aria-label="Racha">${[1, 2].map((n) => `<button data-act="sr-racha" data-k="${n}" aria-pressed="${ch.racha === n}">Racha ${n}</button>`).join('')}</div></div></div>
    ${antiga ? `<div class="callout warn row"><span class="grow">Esta lista é de ${fmtDate(ch.data)}.</span><button class="btn btn-sm" data-act="sr-nova-lista">Começar a lista de ${fmtDate(proximaPartida(V()).data)}</button></div>` : ''}
    ${srGoleirosHTML(ch, rg, fixos, usados)}
    <div class="stack" style="gap:6px;border-top:1px solid var(--line);padding-top:12px"><span class="eyebrow">Jogadores de linha · ${cap} primeiros jogam</span>
    <select class="inp" id="sr-add" data-srchg="add" aria-label="Adicionar jogador de linha pela ordem de chegada"><option value="">+ Chegou: escolher jogador…</option>${playerOptions(undefined, usados)}</select></div>
    <div class="row"><button class="btn btn-sm" data-act="sr-colar">${S.sr.colar ? 'Fechar colagem' : 'Colar lista do WhatsApp'}</button>${ch.ordem.length || ch.goleiros.length ? (S.sr.confirm === 'limpar' ? '<span class="confirm" style="flex-basis:auto">Apagar a lista inteira?<button class="btn btn-sm btn-danger" data-act="sr-limpar-sim">Apagar</button><button class="btn btn-sm" data-act="sr-confirm-nao">Cancelar</button></span>' : '<button class="btn btn-sm btn-ghost" data-act="sr-limpar">Limpar lista</button>') : ''}</div>
    ${S.sr.colar ? srColarHTML() : ''}
    ${ch.ordem.length ? `<ol class="sr-list" aria-label="Jogadores de linha">${ch.ordem.map((pid, i) => `${i === cap ? `<li class="sr-cut" aria-hidden="true">Lista de espera · a partir do ${cap + 1}º</li>` : ''}<li class="sr-row ${i >= cap ? 'espera' : ''}">
        <b class="num">${String(i + 1).padStart(2, '0')}</b><span class="pos-tag ${srPerfil(pid).pos}">${SR_POS_C[srPerfil(pid).pos]}</span><span class="nm">${esc(srNome(pid))}</span>
        ${S.sr.subst === pid ? `<select class="inp" style="width:auto;flex:1 1 140px" id="sr-sub-${esc(pid)}" data-srchg="subst" data-pid="${esc(pid)}" aria-label="Substituir ${esc(srNome(pid))} por"><option value="">Substituir por…</option>${playerOptions(undefined, usados)}</select>` : ''}
        <span class="sr-acts"><button class="icon-btn" data-act="sr-move" data-pid="${esc(pid)}" data-d="-1" aria-label="Subir ${esc(srNome(pid))}">↑</button><button class="icon-btn" data-act="sr-move" data-pid="${esc(pid)}" data-d="1" aria-label="Descer ${esc(srNome(pid))}">↓</button><button class="icon-btn" data-act="sr-subst" data-pid="${esc(pid)}" aria-label="Substituir ${esc(srNome(pid))}">⇄</button><button class="icon-btn paragol" data-act="sr-paragol" data-pid="${esc(pid)}" aria-label="Passar ${esc(srNome(pid))} para goleiros" title="Passar para goleiros">🧤</button><button class="icon-btn" data-act="sr-rm" data-pid="${esc(pid)}" aria-label="Tirar ${esc(srNome(pid))} da lista">×</button></span></li>`).join('')}</ol>`
      : `<div class="empty"><strong>Lista vazia</strong>Inclua os jogadores na ordem em que chegaram, um a um ou colando a lista do grupo. Os ${cap} primeiros de linha vão para o sorteio.</div>`}
    <button class="btn btn-primary" data-act="sr-sortear" ${ch.ordem.length >= 4 ? '' : 'disabled'}>${R && !R.desatualizado ? 'Sortear de novo' : 'Sortear times'}</button>
    ${ch.ordem.length && ch.ordem.length < cap ? `<p class="note">Só ${ch.ordem.length} de linha: os times ficam com ${Math.floor(ch.ordem.length / 2)}${ch.ordem.length % 2 ? ' e ' + Math.ceil(ch.ordem.length / 2) : ''}.</p>` : ''}
  </section>
  <section class="stack" id="sr-res" aria-live="polite">${S.sr.conflito ? srConflitoHTML() : R ? srResultadoHTML(R) : `<div class="empty sr-espera-res"><strong>Os times aparecem aqui</strong>Monte a ordem de chegada e toque em “Sortear times”. O sorteio analisa todas as divisões possíveis e escolhe uma das mais equilibradas.</div>`}</section>
  </div>`;
}
function srColarHTML() {
  const res = S.sr.colarRes;
  return `<div class="stack sr-colar"><label class="field"><span>Cole a lista (um nome por linha; numeração e emojis são ignorados)</span><textarea id="sr-colar-txt" data-srf="colarTxt" rows="6" placeholder="1. Jasson&#10;2. Del&#10;3. Davi&#10;🧤 Rodrigo">${esc(S.sr.colarTxt)}</textarea></label>
    <div class="row"><button class="btn btn-sm" data-act="sr-colar-ler">Ler nomes</button>${res ? `<span class="note">${res.filter((r) => r.pid).length} reconhecidos de ${res.length}</span>` : ''}</div>
    ${res ? `<div class="prows">${res.map((r) => `<div class="prow m-${r.match}"><div class="prow-name"><span class="lido" style="min-width:90px">“${esc(r.nomeLido)}”${r.gk ? ' · goleiro' : ''}</span><select id="sr-cr-${r.key}" data-srchg="colar-pid" data-key="${r.key}" aria-label="Jogador para ${esc(r.nomeLido)}">${playerOptions(r.pid)}</select>${!r.pid ? `<button class="link" data-act="sr-colar-cad" data-key="${r.key}">Cadastrar “${esc(titleCase(r.nomeLido))}”</button>` : ''}</div></div>`).join('')}</div>
      <button class="btn btn-primary btn-sm" data-act="sr-colar-add" ${res.some((r) => r.pid) ? '' : 'disabled'}>Adicionar à ordem de chegada</button>` : ''}</div>`;
}
function srConflitoHTML() {
  const c = S.sr.conflito; const d = c.diag;
  return `<div class="card stack" style="border-color:var(--err)"><h2 class="h3">Não há divisão possível</h2>
    <p>Com dois times, não existe forma de separar todos estes pares ao mesmo tempo entre os jogadores de hoje:</p>
    <ul class="sr-como">${d.envolvidas.map((r) => `<li><b>${esc(srRegraTxt(r))}</b>${r.motivo ? ` <span class="note">(${esc(r.motivo)})</span>` : ''}</li>`).join('')}</ul>
    ${d.combos.length ? `<p class="note">${d.combos[0].length === 1 ? 'Flexibilizar qualquer uma delas resolve.' : 'É preciso flexibilizar duas delas.'} A flexibilização vale só para este sorteio e fica registrada.</p>` : '<p class="note">Nem flexibilizando duas regras há solução; revise as restrições ou a lista.</p>'}
    <fieldset class="stack" style="border:0;padding:0;margin:0;gap:6px"><legend class="eyebrow" style="margin-bottom:6px">Autorizar flexibilização de</legend>${d.envolvidas.map((r) => `<label class="check"><input type="checkbox" id="sr-flex-${esc(r.id)}" data-flex="${esc(r.id)}"> ${esc(srRegraTxt(r))}</label>`).join('')}</fieldset>
    <div class="row"><button class="btn btn-primary" data-act="sr-flex">Autorizar e sortear</button><button class="btn" data-act="sr-conf-fechar">Cancelar</button></div></div>`;
}
function srResultadoHTML(R) {
  const rg = srRegras(); const pf = (pid) => srPerfil(pid);
  const M = R.times.map((t) => srTotais(t.jogadores, t.gk, pf, rg.pesos));
  const diff = srDiff(M[0], M[1]); const eq = 100 - diff;
  const viol = srViolacoes(R, rg); const violSet = new Set(viol.flatMap((v) => [v.r.a, v.r.b]));
  const refsJuntas = rg.refSeparadas && (M[0].refs + M[1].refs) >= 2 && (M[0].refs === 0 || M[1].refs === 0);
  const share = M[0].forca + M[1].forca > 0 ? M[0].forca / (M[0].forca + M[1].forca) * 100 : 50;
  const reservas = R.goleiros.filter((g) => !R.times.some((t) => t.gk === g));
  const txt = srTexto(R, eq, diff);
  const salvo = !!R.salvoId;
  return `${R.desatualizado ? '<div class="callout warn">A ordem de chegada mudou depois deste sorteio. Toque em “Sortear de novo” para usar a lista atual.</div>' : ''}
  <div class="card stack sr-result">
    <div class="card-head" style="margin:0"><div><span class="eyebrow">${esc(diaLongo(R.data))}, ${fmtDate(R.data)} · Racha ${R.racha}</span><h2 class="h3">Times sorteados</h2></div>${srEqChip(eq, rg.tolerancia)}</div>
    <div class="sr-bal"><div class="sr-bal-l"><span>${esc(R.times[0].nome)} ${dec(M[0].forca, 2)}</span><span>${dec(M[1].forca, 2)} ${esc(R.times[1].nome)}</span></div>
      <div class="sr-bar" role="img" aria-label="Força: ${esc(R.times[0].nome)} ${dec(M[0].forca, 2)}, ${esc(R.times[1].nome)} ${dec(M[1].forca, 2)}"><i class="a" style="width:${share.toFixed(1)}%"></i><i class="b"></i></div>
      <span class="note" style="text-align:center">Diferença de força entre os times: ${dec(diff, 1)}%</span></div>
    ${viol.length ? `<div class="callout err"><b>Restrição desrespeitada:</b> ${viol.map((v) => esc(v.txt)).join(' ')}</div>` : ''}
    ${refsJuntas ? '<div class="callout warn">Os zagueiros fixos ficaram no mesmo time.</div>' : ''}
    ${diff > rg.tolerancia ? `<div class="callout warn">A diferença de força passou de ${rg.tolerancia}%. ${R.manual ? 'Ela veio da troca manual.' : 'Com os jogadores de hoje não houve divisão mais próxima.'}</div>` : ''}
    ${arr(R.ignoradas).length ? `<div class="callout">Regras flexibilizadas neste sorteio, com autorização: ${R.ignoradas.map((r) => esc(srRegraTxt(r))).join(', ')}.</div>` : ''}
    <div class="sr-teams">${R.times.map((t, i) => srTeamCard(t, i, { admin: true, metr: M[i], sel: S.sr.sel, viol: violSet, nome: srNome })).join('')}</div>
    ${R.espera.length || reservas.length ? `<div class="stack" style="gap:6px"><span class="eyebrow">Lista de espera</span><div class="chips">${R.espera.map((pid) => `<button class="chip ${S.sr.sel?.pid === pid ? 'brand' : ''}" data-act="sr-tap" data-t="e" data-pid="${esc(pid)}" aria-pressed="${S.sr.sel?.pid === pid}">${esc(srNome(pid))}</button>`).join('')}${reservas.map((pid) => `<button class="chip ${S.sr.sel?.pid === pid ? 'brand' : ''}" data-act="sr-tap" data-t="gr" data-pid="${esc(pid)}" aria-pressed="${S.sr.sel?.pid === pid}">${esc(srNome(pid))} · goleiro reserva</button>`).join('')}</div></div>` : ''}
    <p class="note">Força e equilíbrio consideram só os jogadores de linha; os goleiros entram por ordem de chegada, com o lado sorteado.</p>
    <p class="note">${S.sr.sel ? `<b>${esc(srNome(S.sr.sel.pid))}</b> selecionado. Toque em um jogador do outro time, ou da lista de espera, para trocar.` : 'Para trocar, toque em um jogador e depois em outro do time adversário ou da lista de espera.'}</p>
    ${R.analise ? `<p class="note">${R.analise.total.toLocaleString('pt-BR')} divisões analisadas · ${R.analise.validas.toLocaleString('pt-BR')} respeitam as restrições · escolhida por sorteio entre as ${R.analise.pool} mais equilibradas${R.manual ? ' · ajustada manualmente' : ''}.</p>` : ''}
    ${S.sr.confirm === 'salvar-viol' ? `<div class="confirm"><span class="grow">Salvar com restrição desrespeitada? Fica registrado no histórico.</span><button class="btn btn-sm btn-danger" data-act="sr-salvar" data-pub="${S.sr.pendPub ? 1 : 0}" data-forcar="1">Salvar mesmo assim</button><button class="btn btn-sm" data-act="sr-confirm-nao">Cancelar</button></div>` : ''}
    <div class="sr-actions">
      ${salvo ? `<span class="chip ok">Salvo ${S.campo ? 'no aparelho' : 'no histórico'}${R.publicado ? ' · publicado' : ''}</span>${R.publicado || S.campo ? '' : `<button class="btn btn-primary" data-act="sr-hist-pub" data-id="${esc(R.salvoId)}">Publicar no portal</button>`}`
        : S.campo ? `<button class="btn btn-primary" data-act="sr-salvar" data-pub="0">Salvar no aparelho</button>` : `<button class="btn" data-act="sr-salvar" data-pub="0">Salvar</button><button class="btn btn-primary" data-act="sr-salvar" data-pub="1">Salvar e publicar</button>`}
      <a class="btn" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">${icon('share')}WhatsApp</a>
      <button class="btn" data-act="copy" data-text="${esc(txt)}" data-target="sr-txt">${icon('copy')}Copiar texto</button>
      <button class="btn" data-act="sr-img">${icon('photo')}Imagem dos times</button>
      ${salvo && !S.campo ? `<button class="btn btn-ghost" data-act="sr-sumula" data-k="${esc(R.data)}">Usar na súmula</button>` : ''}
    </div>
    <details><summary class="small muted">Ver o texto que vai para o WhatsApp</summary><pre class="sr-pre" id="sr-txt">${esc(txt)}</pre></details>
  </div>`;
}
function srTexto(R, eq, diff) {
  const L = [`*SENADINHO FC · SORTEIO DOS TIMES*`, `${titleCase(diaLongo(R.data))}, ${fmtDate(R.data)} · Racha ${R.racha}`, ''];
  R.times.forEach((t, i) => {
    L.push(`${i ? '🔴' : '🔵'} *${String(t.nome).toUpperCase()}*`);
    if (t.gk) L.push(`🧤 ${srNome(t.gk)} (goleiro)`);
    t.jogadores.forEach((pid, k) => L.push(`${k + 1}. ${srNome(pid)} · ${SR_POS[srPerfil(pid).pos]}`));
    L.push('');
  });
  if (R.espera.length) L.push(`⏳ *Espera:* ${R.espera.map(srNome).join(', ')}`);
  L.push(`Equilíbrio: ${dec(eq, 0)}% (diferença de força de ${dec(diff, 1)}%)`);
  return L.join('\n');
}
function srTap(t, pid) {
  const R = srResAtual(); if (!R) return;
  const sel = S.sr.sel;
  if (!sel || sel.pid === pid) { S.sr.sel = sel && sel.pid === pid ? null : { t, pid }; return renderMain(); }
  const isGk = (x) => x === 'g0' || x === 'g1' || x === 'gr';
  if (isGk(sel.t) !== isGk(t)) { toast('Goleiro troca só com goleiro.', 'err'); S.sr.sel = { t, pid }; return renderMain(); }
  if (sel.t === t || (sel.t === 'e' && t === 'e') || (sel.t === 'gr' && t === 'gr')) { S.sr.sel = { t, pid }; return renderMain(); }
  if (isGk(t)) {
    const slot = (x, p) => x === 'gr' ? null : +x[1];
    const a = slot(sel.t), b = slot(t);
    if (a !== null && b !== null) { [R.times[0].gk, R.times[1].gk] = [R.times[1].gk, R.times[0].gk]; }
    else { const time = a !== null ? a : b; const entra = a !== null ? pid : sel.pid; R.times[time].gk = entra; }
  } else if (sel.t === 'e' || t === 'e') {
    const fora = sel.t === 'e' ? pid : sel.pid, entra = sel.t === 'e' ? sel.pid : pid; const ti = sel.t === 'e' ? +t : +sel.t;
    const k = R.times[ti].jogadores.indexOf(fora); const ke = R.espera.indexOf(entra);
    R.times[ti].jogadores[k] = entra; R.espera[ke] = fora;
  } else {
    const ka = R.times[+sel.t].jogadores.indexOf(sel.pid), kb = R.times[+t].jogadores.indexOf(pid);
    R.times[+sel.t].jogadores[ka] = pid; R.times[+t].jogadores[kb] = sel.pid;
  }
  R.manual = true; R.salvoId = null; R.publicado = false; S.sr.sel = null; S.sr.confirm = null;
  renderMain();
}
function srExecutar() {
  const ch = srCh(); const rg = srRegras(); const cap = 2 * rg.linha;
  const ids = ch.ordem.slice(0, cap), espera = ch.ordem.slice(cap);
  if (ids.length < 4) return toast('Inclua pelo menos 4 jogadores de linha para sortear.', 'err');
  const prev = Object.values(S.L.sorteios || {}).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))).slice(0, 6).map((s) => srKey(arr(s.times[0]?.jogadores).map((j) => j.pid), arr(s.times[1]?.jogadores).map((j) => j.pid)));
  if (S.sr.res) prev.push(srKey(S.sr.res.times[0].jogadores, S.sr.res.times[1].jogadores));
  const lAntes = JSON.stringify(ch.lados); const lados = srLados(ch); if (JSON.stringify(ch.lados) !== lAntes) srChMudou(true);
  const r = srSortear({ ids, gks: lados, perfil: (pid) => srPerfil(pid), regras: rg, ignorar: S.sr.ign, evitar: prev, rand: srRand });
  S.sr.sel = null; S.sr.confirm = null;
  if (!r.ok) { S.sr.conflito = r; }
  else { S.sr.conflito = null; S.sr.res = { ...r, data: ch.data, racha: ch.racha, ordem: ch.ordem.slice(), goleiros: ch.goleiros.slice(), espera, manual: false, salvoId: null }; }
  renderMain();
  const el = $('#sr-res'); if (el && innerWidth < 980) el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}
function srRand() { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch { return Math.random(); } }
async function srSalvar(publicar, forcar) {
  const R = srResAtual(); if (!R) return; const rg = srRegras();
  const viol = srViolacoes(R, rg);
  if (viol.length && !forcar) { S.sr.confirm = 'salvar-viol'; S.sr.pendPub = publicar; return renderMain(); }
  const M = R.times.map((t) => srTotais(t.jogadores, t.gk, (p) => srPerfil(p), rg.pesos)); const diff = srDiff(M[0], M[1]);
  const r2 = (x) => Math.round(x * 100) / 100;
  const id = 'st_' + R.data.replace(/-/g, '') + '_r' + R.racha + '_' + Math.random().toString(36).slice(2, 6);
  const doc = {
    data: R.data, racha: R.racha, criadoEm: nowISO(), por: S.uid || null, ordem: R.ordem, goleiros: R.goleiros, espera: R.espera,
    times: R.times.map((t) => ({ nome: str(t.nome) || 'Time', gk: t.gk || null, jogadores: t.jogadores.map((pid) => ({ pid, pos: srPerfil(pid).pos })) })),
    metricas: M.map((m) => ({ forca: r2(m.forca), tecnico: r2(m.tecnico), defesa: r2(m.defesa), ataque: r2(m.ataque), fisico: r2(m.fisico), disciplina: r2(m.disciplina) })),
    diffPct: Math.round(diff * 10) / 10, equilibrio: Math.round((100 - diff) * 10) / 10, tolerancia: rg.tolerancia, ajusteManual: !!R.manual,
    regrasFlexIds: arr(R.ignoradas).map((r) => r.id), regrasFlexibilizadas: arr(R.ignoradas).map(srRegraTxt), violacoes: viol.map((v) => v.txt),
    analise: R.analise || null, publicado: !!publicar, publicadoEm: publicar ? nowISO() : null,
  };
  await dbSet('sorteios/' + id, doc);
  await audit(publicar ? 'Sorteio salvo e publicado' : 'Sorteio salvo', 'sorteio', id, [`${fmtDate(R.data)} · Racha ${R.racha} · equilíbrio ${dec(100 - diff, 1)}%`, ...doc.times.map((t) => `${t.nome}: ${t.gk ? srNome(t.gk) + ' (gol), ' : ''}${t.jogadores.map((j) => srNome(j.pid)).join(', ')}`), ...(doc.ajusteManual ? ['Com troca manual'] : []), ...doc.regrasFlexibilizadas.map((t) => 'Regra flexibilizada: ' + t), ...doc.violacoes.map((t) => 'Restrição desrespeitada: ' + t)], null, null);
  Object.assign(R, { salvoId: id, publicado: !!publicar, desatualizado: false }); S.sr.confirm = null;
  if (publicar) { await markChanged(); renderMain(); await publishPortal(`Times de ${fmtDate(R.data)} (Racha ${R.racha}) publicados no portal.`); }
  else { toast(S.campo ? 'Sorteio salvo neste aparelho.' : 'Sorteio salvo no histórico.'); renderMain(); }
}
async function srPublicarSalvo(id, pub) {
  const s = clone(S.L.sorteios[id]); if (!s) return;
  s.publicado = pub; s.publicadoEm = pub ? nowISO() : null;
  await dbSet('sorteios/' + id, s);
  await audit(pub ? 'Sorteio publicado' : 'Sorteio retirado do portal', 'sorteio', id, [`${fmtDate(s.data)} · Racha ${s.racha}`], null, null);
  if (S.sr.res && S.sr.res.salvoId === id) S.sr.res.publicado = pub;
  await markChanged(); renderMain();
  await publishPortal(pub ? `Times de ${fmtDate(s.data)} publicados no portal.` : 'Sorteio retirado do portal.');
}
function srParaSumula(data) {
  const ss = Object.values(S.L.sorteios || {}).filter((s) => s.data === data).sort((a, b) => num(a.racha) - num(b.racha) || String(b.criadoEm).localeCompare(String(a.criadoEm)));
  const porRacha = new Map(); for (const s of ss) if (!porRacha.has(num(s.racha))) porRacha.set(num(s.racha), s);
  const lista = [...porRacha.values()]; if (!lista.length) return;
  const d = emptyDraft(); d.data = data; d.jogos = [];
  const ordem = [...new Set(lista.flatMap((s) => arr(s.ordem)))];
  d.presentes = ordem.map((pid) => ({ pid, match: 'ok' }));
  lista.forEach((s, i) => {
    const j = emptyRacha(i + 1); j.timeA = s.times[0].nome; j.timeB = s.times[1].nome;
    s.times.forEach((t, k) => { const time = k ? 'B' : 'A'; for (const x of arr(t.jogadores)) j.linhas.push({ pid: x.pid, time, g: 0, gk: false, gs: null, match: 'ok' }); if (t.gk) j.linhas.push({ pid: t.gk, time, g: 0, gk: true, gs: null, match: 'ok' }); });
    d.jogos.push(j);
  });
  if (d.jogos.length === 1) d.jogos.push(emptyRacha(2));
  openEditor({ kind: 'nova', draft: d });
  toast('Súmula preenchida com os times do sorteio. Falta lançar placar, gols e assistências.');
}

/* ---------- imagem para o grupo ---------- */
async function srImagem(R) {
  const W = 1080, H = 1350; const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  try { await Promise.race([Promise.all(['900 90px "Big Shoulders Display"', '800 44px "Big Shoulders Display"', '600 28px Archivo', '700 24px Archivo'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]); } catch { /* fontes de reserva */ }
  const DF = '"Big Shoulders Display", "Arial Narrow", Impact, sans-serif', BF = 'Archivo, Arial, sans-serif';
  const fit = (txt, font, size, max) => { let s = size; x.font = `${font.replace('{s}', s)}`; while (x.measureText(txt).width > max && s > 18) { s -= 2; x.font = font.replace('{s}', s); } return s; };
  x.fillStyle = '#0b2263'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < W; i += 112) { x.fillStyle = 'rgba(255,255,255,.035)'; x.fillRect(i, 0, 56, H); }
  x.fillStyle = '#c81e36'; x.fillRect(0, 262, W, 8);
  const img = new Image(); img.src = LOGO; try { await img.decode(); x.drawImage(img, 56, 48, 180, 180); } catch { /* sem escudo */ }
  x.textBaseline = 'alphabetic'; x.fillStyle = '#ffffff'; x.font = `900 96px ${DF}`; x.fillText('SENADINHO FC', 266, 128);
  x.fillStyle = '#b8c4ea'; x.font = `800 48px ${DF}`; x.fillText('SORTEIO DOS TIMES', 268, 186);
  x.font = `600 30px ${BF}`; x.fillText(`${titleCase(diaLongo(R.data))}, ${fmtDate(R.data)} · Racha ${R.racha} · Barra Nova`, 268, 232);
  const colW = 466, gap = 36, x0 = (W - 2 * colW - gap) / 2, y0 = 310, rowH = 72;
  R.times.forEach((t, i) => {
    const cx = x0 + i * (colW + gap);
    x.fillStyle = i ? '#c81e36' : '#1d47b8'; x.beginPath(); x.roundRect ? x.roundRect(cx, y0, colW, 92, 14) : x.rect(cx, y0, colW, 92); x.fill();
    x.fillStyle = '#ffffff'; fit(String(t.nome).toUpperCase(), `900 {s}px ${DF}`, 60, colW - 40); x.fillText(String(t.nome).toUpperCase(), cx + 22, y0 + 68);
    let y = y0 + 92 + 18;
    const linhaJog = (nome, tag, gk) => {
      x.fillStyle = 'rgba(255,255,255,.07)'; x.beginPath(); x.roundRect ? x.roundRect(cx, y, colW, rowH - 10, 10) : x.rect(cx, y, colW, rowH - 10); x.fill();
      x.fillStyle = gk ? '#ffc53d' : '#b8c4ea'; x.font = `700 22px ${BF}`; x.fillText(tag, cx + 18, y + 40);
      x.fillStyle = '#ffffff'; fit(nome.toUpperCase(), `800 {s}px ${DF}`, 44, colW - 110); x.fillText(nome.toUpperCase(), cx + 86, y + 45);
      y += rowH;
    };
    if (t.gk) linhaJog(srNome(t.gk), 'GOL', true);
    t.jogadores.forEach((pid) => linhaJog(srNome(pid), SR_POS_C[srPerfil(pid).pos] || '', false));
  });
  const M = R.times.map((t) => srTotais(t.jogadores, t.gk, (p) => srPerfil(p), srRegras().pesos)); const eq = 100 - srDiff(M[0], M[1]);
  const yb = H - 150;
  x.fillStyle = '#ffffff'; x.font = `800 44px ${DF}`; const eqTxt = `EQUILÍBRIO ${Math.round(eq)}%`; x.fillText(eqTxt, (W - x.measureText(eqTxt).width) / 2, yb);
  if (R.espera.length) { x.fillStyle = '#b8c4ea'; const esp = 'Espera: ' + R.espera.map(srNome).join(', '); fit(esp, `600 {s}px ${BF}`, 28, W - 120); x.fillText(esp, (W - x.measureText(esp).width) / 2, yb + 52); }
  x.fillStyle = '#c81e36'; x.fillRect(0, H - 14, W, 14);
  return await new Promise((res) => c.toBlob(res, 'image/png'));
}
function podeCompartilharImg(img) { try { return !!(SITE && img && navigator.canShare && navigator.canShare({ files: [new File([img.blob], img.nome, { type: 'image/png' })] })); } catch { return false; } }
async function srImagemModal() {
  const R = srResAtual(); if (!R) return;
  try {
    const blob = await srImagem(R); if (!blob) throw new Error('img');
    if (S.sr.img) URL.revokeObjectURL(S.sr.img.url);
    S.sr.img = { blob, url: URL.createObjectURL(blob), nome: `times-senadinho-${R.data}-racha${R.racha}.png` };
    openModal(`<div class="modal-head"><h3 class="h3">Imagem dos times</h3><button class="icon-btn" data-act="close-modal" aria-label="Fechar">×</button></div>
      <div class="modal-body"><img src="${S.sr.img.url}" alt="Imagem com os dois times sorteados" style="width:100%;max-width:540px;margin:0 auto;border-radius:10px;display:block">
      <div class="row" style="justify-content:center">${podeCompartilharImg(S.sr.img) ? `<button class="btn btn-primary" data-act="sr-img-share">${icon('share')}Compartilhar</button>` : ''}${S.cap.downloads ? `<button class="btn ${podeCompartilharImg(S.sr.img) ? '' : 'btn-primary'}" data-act="sr-img-salvar">${icon('download')}Salvar imagem</button>` : ''}</div>
      <p class="note" style="text-align:center">No celular, você também pode tocar e segurar a imagem para salvar ou compartilhar.</p></div>`);
  } catch (e) { console.error(e); toast('Não foi possível gerar a imagem.', 'err'); }
}

/* ---------- jogadores e notas ---------- */
function srPerfisHTML() {
  if (!S.sr.perfEd) { S.sr.perfEd = clone(srPerfisDoc()) || {}; S.sr.perfMud = new Set(); }
  const E = S.sr.perfEd; const q = norm(S.sr.perfQ);
  let ps = livePlayersList().filter((p) => p.ativo).sort((a, b) => a.apelido.localeCompare(b.apelido, 'pt'));
  const semNota = (p) => !E[p.id] && srPerfil(p.id, E).pos !== 'goleiro';
  const nPad = ps.filter(semNota).length;
  if (q) ps = ps.filter((p) => norm(p.apelido + ' ' + p.nome).includes(q));
  if (S.sr.perfPadrao) ps = ps.filter(semNota);
  const sel = (pid, f, opts, v) => `<select id="sp-${esc(pid)}-${f}" data-sp="${f}" data-pid="${esc(pid)}" aria-label="${esc(srNome(pid))}: ${f}">${opts.map(([k, l]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const n15 = [1, 2, 3, 4, 5].map((n) => [n, n]);
  return `<div class="stack"><p class="note" style="max-width:75ch">Notas de 1 a 5 para os jogadores de linha; goleiros não têm nota. Quem ainda não tem nota entra como meio-campo, nível 3. As notas ficam visíveis só para a diretoria. Zagueiro fixo marca a referência defensiva que o sorteio tenta deixar uma em cada time.</p>
    <div class="row" style="align-items:flex-end"><label class="field grow" style="max-width:300px"><span>Buscar</span><input type="search" id="sp-q" data-srq="perf" value="${esc(S.sr.perfQ)}" placeholder="Apelido ou nome"></label>
      <label class="check"><input type="checkbox" id="sp-pad" data-srf="perfPadrao" ${S.sr.perfPadrao ? 'checked' : ''}> Só os ${nPad} com nota padrão</label></div>
    <div class="tablewrap"><table class="t sr-perf"><thead><tr><th>Jogador</th><th>Posição</th><th>Secundária</th><th>Técnico</th><th>Físico</th><th>Característica</th><th>Disciplina</th><th>Zagueiro fixo</th></tr></thead><tbody id="sp-body">
    ${ps.map((p) => { const pf = srPerfil(p.id, E); const gk = pf.pos === 'goleiro'; return `<tr class="${pf.padrao && !gk ? 'dim' : ''} ${S.sr.perfMud.has(p.id) ? 'mud' : ''}"><td><b>${esc(p.apelido)}</b>${pf.padrao && !gk ? ' <span class="chip warn" style="padding:0 6px">padrão</span>' : ''}</td>
      <td data-l="Posição">${sel(p.id, 'pos', Object.entries(SR_POS), pf.pos)}</td>
      ${gk ? '<td colspan="6" class="muted gk-nota">Goleiro: sem nota, entra por ordem de chegada</td>' : `<td data-l="Secundária">${sel(p.id, 'pos2', [['', '—'], ...Object.entries(SR_POS).filter(([k]) => k !== 'goleiro')], pf.pos2)}</td>
      <td data-l="Técnico">${sel(p.id, 'tec', n15, pf.tec)}</td><td data-l="Físico">${sel(p.id, 'fis', n15, pf.fis)}</td><td data-l="Característica">${sel(p.id, 'car', Object.entries(SR_CAR), pf.car)}</td><td data-l="Disciplina">${sel(p.id, 'disc', n15, pf.disc)}</td>
      <td data-l="Zagueiro fixo"><input type="checkbox" id="sp-${esc(p.id)}-fixo" data-sp="fixo" data-pid="${esc(p.id)}" ${pf.fixo ? 'checked' : ''} aria-label="${esc(p.apelido)}: zagueiro fixo"></td>`}</tr>`; }).join('') || '<tr><td colspan="8" class="muted">Nenhum jogador encontrado.</td></tr>'}
    </tbody></table></div>
    <div class="row"><input class="inp" id="sp-novo" placeholder="Jogador novo: apelido" style="max-width:260px"><button class="btn btn-sm" data-act="sr-perf-novo">Cadastrar</button></div>
    <div class="ed-actions"><span class="grow note">${S.sr.perfMud.size ? `${S.sr.perfMud.size} jogador(es) com alteração não salva` : 'Nenhuma alteração pendente'}</span><button class="btn" data-act="sr-perf-desc" ${S.sr.perfMud.size ? '' : 'disabled'}>Descartar</button><button class="btn btn-primary" data-act="sr-perf-salvar" ${S.sr.perfMud.size ? '' : 'disabled'}>Salvar notas</button></div></div>`;
}
async function srPerfSalvar() {
  const antes = srPerfisDoc(); const E = S.sr.perfEd; const linhas = [];
  for (const pid of S.sr.perfMud) { const a = antes[pid] ? srPerfil(pid, antes) : null, b = srPerfil(pid, E); linhas.push(`${srNome(pid)}: ${a ? `${SR_POS[a.pos]} ${a.tec}/${a.fis}/${a.disc} ${a.car}${a.fixo ? ' fixo' : ''}` : 'nota padrão'} → ${SR_POS[b.pos]}${b.pos2 ? '/' + SR_POS[b.pos2] : ''} ${b.tec}/${b.fis}/${b.disc} ${b.car}${b.fixo ? ' fixo' : ''}`); }
  const limpo = {}; for (const [pid, v] of Object.entries(E)) if (S.L.players?.[pid]) { const p = srPerfil(pid, E); limpo[pid] = { pos: p.pos, pos2: p.pos2, tec: p.tec, fis: p.fis, car: p.car, disc: p.disc, fixo: p.fixo }; }
  await dbSet('sorteio/perfis', { jogadores: limpo, atualizadoEm: nowISO() });
  await audit('Notas do sorteador alteradas', 'sorteio', 'perfis', linhas.length ? linhas : ['Sem alteração'], null, null);
  S.sr.perfMud = new Set(); S.sr.perfEd = null; toast('Notas salvas. Valem a partir do próximo sorteio.'); renderMain();
}

/* ---------- restrições ---------- */
function srRestricoesHTML() {
  const rg = srRegras(); const ps = livePlayersList().filter((p) => p.ativo);
  return `<div class="stack" style="max-width:820px">
    <section class="card stack"><h2 class="h3">Jogadores que não podem ficar no mesmo time</h2>
      <p class="note">O sorteio só aceita divisões que respeitam as regras ativas. Se, num dia, não houver divisão possível, o sistema mostra quais regras conflitam e pede autorização para flexibilizar só aquele sorteio.</p>
      ${rg.restricoes.length ? `<div class="list">${rg.restricoes.map((r) => `<div class="li"><div class="grow"><b>${esc(srRegraTxt(r))}</b><span class="note">${esc(r.motivo || 'Sem motivo informado')}</span></div>
        <label class="check"><input type="checkbox" id="rs-at-${esc(r.id)}" data-rs-ativa="${esc(r.id)}" ${r.ativa !== false ? 'checked' : ''}> Ativa</label>
        <button class="btn btn-sm btn-ghost" data-act="sr-rs-rm" data-id="${esc(r.id)}">Remover</button>${S.sr.confirm === 'rs-' + r.id ? `<div class="confirm"><span class="grow">Remover a regra ${esc(srRegraTxt(r))}?</span><button class="btn btn-sm btn-danger" data-act="sr-rs-rm-sim" data-id="${esc(r.id)}">Remover</button><button class="btn btn-sm" data-act="sr-confirm-nao">Cancelar</button></div>` : ''}</div>`).join('')}</div>` : '<div class="empty"><strong>Nenhuma restrição</strong>Inclua abaixo os pares que não devem jogar juntos.</div>'}
      <div class="formgrid" style="align-items:end"><label class="field"><span>Jogador</span><select id="rs-a"><option value="">—</option>${ps.map((p) => `<option value="${esc(p.id)}">${esc(p.apelido)}</option>`).join('')}</select></label>
        <label class="field"><span>Não joga com</span><select id="rs-b"><option value="">—</option>${ps.map((p) => `<option value="${esc(p.id)}">${esc(p.apelido)}</option>`).join('')}</select></label>
        <label class="field"><span>Motivo (opcional)</span><input id="rs-motivo" placeholder="Ex.: decisão da diretoria"></label>
        <button class="btn btn-primary" data-act="sr-rs-add">Incluir regra</button></div></section>
    <section class="card stack"><h2 class="h3">Zagueiros fixos</h2>
      <label class="check"><input type="checkbox" id="rs-ref" data-rs-ref="1" ${rg.refSeparadas ? 'checked' : ''}> Colocar os zagueiros fixos em times diferentes sempre que possível</label>
      <p class="note">Hoje marcados como fixos: ${livePlayersList().filter((p) => srPerfil(p.id).fixo).map((p) => esc(p.apelido)).join(', ') || 'nenhum'}. Para mudar, use a aba Jogadores e notas.</p></section></div>`;
}
async function srSalvarRegras(novo, linhas) {
  const antes = S.L.sorteio?.regras || null; const doc = { ...(antes || {}), ...novo, atualizadoEm: nowISO() };
  await dbSet('sorteio/regras', doc); await audit('Regras do sorteador alteradas', 'sorteio', 'regras', linhas, null, null);
}

/* ---------- pesos e regras ---------- */
function srPesosHTML() {
  const rg = srRegras();
  return `<div class="stack" style="max-width:820px">
    <section class="card stack"><h2 class="h3">Pesos do balanceamento</h2>
      <p class="note">De 0 a 10. Quanto maior o peso, mais o sorteio insiste em igualar aquele critério entre os times. Zero desliga o critério.</p>
      <div class="sr-pesos">${Object.keys(SR_PADRAO.pesos).map((k) => `<label class="sr-peso"><span>${SR_PESOS_TXT[k]}</span><input type="range" min="0" max="10" step="1" id="pw-${k}" data-pw="${k}" value="${rg.pesos[k]}"><b id="pw-${k}-v">${rg.pesos[k]}</b></label>`).join('')}</div></section>
    <section class="card stack"><h2 class="h3">Regras do sorteio</h2>
      <div class="formgrid">
        <label class="field"><span>Jogadores de linha por time</span><input type="number" min="3" max="11" id="pr-linha" value="${rg.linha}"></label>
        <label class="field"><span>Equilibrado até (% de diferença)</span><input type="number" min="1" max="30" id="pr-tol" value="${rg.tolerancia}"></label>
        <label class="field"><span>Variedade (sorteia entre as N melhores)</span><input type="number" min="1" max="30" id="pr-var" value="${rg.variedade}"></label>
        <label class="field"><span>Nome do time 1</span><input id="pr-n0" value="${esc(rg.nomes[0])}"></label>
        <label class="field"><span>Nome do time 2</span><input id="pr-n1" value="${esc(rg.nomes[1])}"></label>
      </div>
      <p class="note">Com ${rg.linha} por time, entram os ${2 * rg.linha} primeiros de linha e os 2 primeiros goleiros (${2 * rg.linha + 2} no total). Variedade 1 sempre escolhe a divisão mais equilibrada; valores maiores alternam entre divisões quase tão boas para os times não se repetirem.</p></section>
    <section class="card stack"><h2 class="h3">Goleiros fixos</h2>
      <p class="note">Aparecem sempre no campo de goleiros do sorteio, para marcar a ordem de chegada com um toque. Não entram na lista de linha nem no cálculo de equilíbrio.</p>
      <div class="chips">${srGkFixos(rg).map((pid) => `<span class="chip brand">${esc(srNome(pid))}<button class="link" style="color:inherit;text-decoration:none" data-act="sr-gkfixo-rm" data-pid="${esc(pid)}" aria-label="Tirar ${esc(srNome(pid))} dos goleiros fixos">×</button></span>`).join('')}</div>
      <select class="inp" id="sr-gkfixo-add" data-srchg="gkfixo-add" style="max-width:320px" aria-label="Incluir goleiro fixo"><option value="">+ Incluir goleiro fixo…</option>${playerOptions(undefined, new Set(srGkFixos(rg)))}</select></section>
    <div class="row" style="justify-content:flex-end"><button class="btn btn-ghost" data-act="sr-pesos-padrao">Restaurar padrão</button><button class="btn btn-primary" data-act="sr-pesos-salvar">Salvar</button></div></div>`;
}

/* ---------- histórico e backup ---------- */
function srHistoricoHTML() {
  const hs = Object.entries(S.L.sorteios || {}).sort((a, b) => (b[1].data + num(b[1].racha) + b[1].criadoEm).localeCompare(a[1].data + num(a[1].racha) + a[1].criadoEm));
  return `<div class="stack">
    ${hs.length ? `<div class="list">${hs.map(([id, s]) => `<div class="li" style="align-items:flex-start"><div class="grow"><b>${esc(diaLongo(s.data))}, ${fmtDate(s.data)} · Racha ${num(s.racha) || 1}</b>
        <span class="note">${arr(s.times).map((t) => `${esc(t.nome)}: ${arr(t.jogadores).map((j) => esc(srNome(j.pid))).join(', ')}`).join(' · ')}</span>
        <div class="chips" style="margin-top:6px">${srEqChip(num(s.equilibrio), srRegras().tolerancia)}${s.publicado ? '<span class="chip brand">Publicado</span>' : '<span class="chip">Só no histórico</span>'}${s.ajusteManual ? '<span class="chip warn">Troca manual</span>' : ''}${arr(s.regrasFlexibilizadas).length ? '<span class="chip warn">Regra flexibilizada</span>' : ''}<span class="chip">salvo em ${fmtDateTime(s.criadoEm)}</span></div></div>
        <div class="row" style="gap:6px">${S.campo ? '' : s.publicado ? `<button class="btn btn-sm" data-act="sr-hist-unpub" data-id="${esc(id)}">Tirar do portal</button>` : `<button class="btn btn-sm btn-primary" data-act="sr-hist-pub" data-id="${esc(id)}">Publicar</button>`}<button class="btn btn-sm" data-act="sr-sumula" data-k="${esc(s.data)}">Usar na súmula</button><button class="btn btn-sm btn-ghost" data-act="sr-hist-rm" data-id="${esc(id)}">Excluir</button></div>
        ${S.sr.confirm === 'h-' + id ? `<div class="confirm"><span class="grow">Excluir este sorteio do histórico${s.publicado ? ' e do portal' : ''}?</span><button class="btn btn-sm btn-danger" data-act="sr-hist-rm-sim" data-id="${esc(id)}">Excluir</button><button class="btn btn-sm" data-act="sr-confirm-nao">Cancelar</button></div>` : ''}</div>`).join('')}</div>`
      : '<div class="empty"><strong>Nenhum sorteio salvo</strong>Os sorteios salvos ficam aqui, por data e racha.</div>'}
    ${S.campo ? '' : `<section class="card stack"><h2 class="h3">Cópia de segurança</h2><p class="note">Exporta notas, restrições, pesos e histórico em um arquivo. A importação substitui as notas e regras e acrescenta os sorteios do arquivo.</p>
      <div class="row">${S.cap.downloads ? `<button class="btn" data-act="sr-bk-exp">${icon('download')}Exportar</button>` : ''}<input type="file" id="sr-bk-file" accept="application/json,.json" hidden><button class="btn" data-act="sr-bk-imp">${icon('upload')}Importar</button></div>
      ${S.sr.bk ? `<div class="confirm" style="background:var(--warn-bg)"><span class="grow">Arquivo de ${fmtDateTime(S.sr.bk.exportadoEm)}: ${Object.keys(S.sr.bk.perfis || {}).length} notas, ${arr(S.sr.bk.regras?.restricoes).length} restrições, ${Object.keys(S.sr.bk.sorteios || {}).length} sorteios. Importar?</span><button class="btn btn-sm btn-primary" data-act="sr-bk-sim">Importar</button><button class="btn btn-sm" data-act="sr-bk-nao">Cancelar</button></div>` : ''}</section>`}</div>`;
}
async function srBackupExport() {
  const jogadores = Object.fromEntries(livePlayersList().map((p) => [p.id, { apelido: p.apelido, nome: p.nome, ativo: p.ativo, posicao: p.posicao, aliases: p.aliases }]));
  const dados = { formato: 'senadinho-sorteador', versao: 2, exportadoEm: nowISO(), perfis: srPerfisDoc(), regras: S.L.sorteio?.regras || {}, sorteios: S.L.sorteios || {}, jogadores };
  try { await S.cap.downloads.save({ filename: `senadinho-sorteador-${todayISO()}.json`, data: JSON.stringify(dados, null, 1) }); } catch (e) { if (!e || e.code !== 'declined') toast('Não foi possível gerar o arquivo.', 'err'); }
}
async function srBackupImport() {
  const b = S.sr.bk; if (!b) return;
  if (b.perfis) await dbSet('sorteio/perfis', { jogadores: b.perfis, atualizadoEm: nowISO() });
  if (b.regras) await dbSet('sorteio/regras', { ...b.regras, atualizadoEm: nowISO() });
  let n = 0; for (const [id, s] of Object.entries(b.sorteios || {})) { if (!/^[A-Za-z0-9_\-.~:@+]{1,120}$/.test(id) || !s || !validDate(s.data)) continue; await dbSet('sorteios/' + id, s); n++; }
  await audit('Cópia de segurança do sorteador importada', 'sorteio', 'backup', [`${Object.keys(b.perfis || {}).length} notas`, `${arr(b.regras?.restricoes).length} restrições`, `${n} sorteios`], null, null);
  S.sr.bk = null; S.sr.perfEd = null; toast('Cópia importada.'); renderMain();
}

/* ---------- eventos ---------- */
function srOnClick(act, a) {
  const pid = a.dataset.pid, id = a.dataset.id; const ch = srCh();
  switch (act) {
    case 'sr-tab': if (S.sr.perfMud.size && a.dataset.k !== 'perfis') { toast('Salve ou descarte as notas alteradas antes de sair.', 'err'); return true; } S.sr.tab = a.dataset.k; S.sr.confirm = null; renderMain(); return true;
    case 'sr-racha': ch.racha = +a.dataset.k; srChMudou(); S.sr.res = null; renderMain(); return true;
    case 'sr-nova-lista': Object.assign(ch, { data: proximaPartida(V()).data, racha: 1, ordem: [], goleiros: [] }); S.sr.res = null; srChMudou(); renderMain(); return true;
    case 'sr-limpar': S.sr.confirm = 'limpar'; renderMain(); return true;
    case 'sr-limpar-sim': ch.ordem = []; ch.goleiros = []; S.sr.confirm = null; S.sr.res = null; srChMudou(); renderMain(); return true;
    case 'sr-confirm-nao': S.sr.confirm = null; renderMain(); return true;
    case 'sr-move': { const i = ch.ordem.indexOf(pid), k = i + num(a.dataset.d); if (i >= 0 && k >= 0 && k < ch.ordem.length) { [ch.ordem[i], ch.ordem[k]] = [ch.ordem[k], ch.ordem[i]]; srChMudou(); } renderMain(); return true; }
    case 'sr-rm': ch.ordem = ch.ordem.filter((x) => x !== pid); srChMudou(); renderMain(); return true;
    case 'sr-subst': S.sr.subst = S.sr.subst === pid ? null : pid; renderMain(); $(`#sr-sub-${CSS.escape(pid)}`)?.focus(); return true;
    case 'sr-paragol': ch.ordem = ch.ordem.filter((x) => x !== pid); ch.goleiros.push(pid); srChMudou(); renderMain(); return true;
    case 'sr-gk-linha': ch.goleiros = ch.goleiros.filter((x) => x !== pid); ch.ordem.push(pid); srChMudou(); renderMain(); return true;
    case 'sr-gk-rm': ch.goleiros = ch.goleiros.filter((x) => x !== pid); srChMudou(true); renderMain(); return true;
    case 'sr-gk-tog': { const naLinha = ch.ordem.includes(pid), antes = JSON.stringify(ch.lados); if (ch.goleiros.includes(pid)) ch.goleiros = ch.goleiros.filter((x) => x !== pid); else { ch.ordem = ch.ordem.filter((x) => x !== pid); ch.goleiros.push(pid); } srChMudou(!naLinha); renderMain(); if (JSON.stringify(ch.lados) !== antes && ch.goleiros.length >= 2) srAvisoLados(ch); return true; }
    case 'sr-gk-sortear': if (ch.goleiros.length) { srLados(ch, true); srChMudou(true); renderMain(); srAvisoLados(ch); } return true;
    case 'sr-gkfixo-rm': act0(async () => { const rg = srRegras(); const lista = srGkFixos(rg).filter((x) => x !== pid); await srSalvarRegras({ goleirosFixos: lista }, ['Goleiro fixo removido: ' + srNome(pid)]); renderMain(); }); return true;
    case 'sr-gk-move': { const i = ch.goleiros.indexOf(pid), k = i + num(a.dataset.d); if (i >= 0 && k >= 0 && k < ch.goleiros.length) { [ch.goleiros[i], ch.goleiros[k]] = [ch.goleiros[k], ch.goleiros[i]]; srChMudou(); } renderMain(); return true; }
    case 'sr-colar': S.sr.colar = !S.sr.colar; renderMain(); if (S.sr.colar) $('#sr-colar-txt')?.focus(); return true;
    case 'sr-colar-ler': { S.sr.colarTxt = $('#sr-colar-txt')?.value || S.sr.colarTxt; const res = resolver(); S.sr.colarRes = srParseLista(S.sr.colarTxt).map((l) => ({ key: newId('c'), gk: l.gk, ...res(l.nome) })); renderMain(); return true; }
    case 'sr-colar-cad': act0(async () => { const r = S.sr.colarRes.find((x) => x.key === a.dataset.key); if (!r) return; r.pid = await edCreatePlayer(r.nomeLido); r.match = 'ok'; renderMain(); toast(`${srNome(r.pid)} cadastrado.`); }); return true;
    case 'sr-colar-add': { let n = 0; for (const r of S.sr.colarRes || []) if (r.pid && srAdd(r.pid, r.gk || undefined)) n++; S.sr.colar = false; S.sr.colarRes = null; S.sr.colarTxt = ''; srChMudou(); renderMain(); toast(`${n} jogador(es) incluídos na ordem.`); return true; }
    case 'sr-sortear': S.sr.ign = []; srExecutar(); return true;
    case 'sr-flex': { const ids = $$('[data-flex]').filter((x) => x.checked).map((x) => x.dataset.flex); if (!ids.length) { toast('Marque ao menos uma regra para flexibilizar.', 'err'); return true; } S.sr.ign = ids; srExecutar(); return true; }
    case 'sr-conf-fechar': S.sr.conflito = null; renderMain(); return true;
    case 'sr-tap': srTap(a.dataset.t, pid); return true;
    case 'sr-salvar': act0(() => srSalvar(a.dataset.pub === '1', a.dataset.forcar === '1')); return true;
    case 'sr-img': srImagemModal(); return true;
    case 'sr-img-share': { const img = S.sr.img; if (img) navigator.share({ files: [new File([img.blob], img.nome, { type: 'image/png' })], title: 'Times do Senadinho FC' }).catch(() => {}); return true; }
    case 'sr-img-salvar': act0(async () => { try { await S.cap.downloads.save({ filename: S.sr.img.nome, data: S.sr.img.blob }); } catch (e) { if (!e || e.code !== 'declined') throw { msg: 'Não foi possível salvar a imagem.' }; } }); return true;
    case 'sr-sumula': srParaSumula(a.dataset.k); return true;
    case 'sr-hist-pub': act0(() => srPublicarSalvo(id, true)); return true;
    case 'sr-hist-unpub': act0(() => srPublicarSalvo(id, false)); return true;
    case 'sr-hist-rm': S.sr.confirm = 'h-' + id; renderMain(); return true;
    case 'sr-hist-rm-sim': act0(async () => { const s = clone(S.L.sorteios[id]); await dbDel('sorteios/' + id); await audit('Sorteio excluído', 'sorteio', id, [`${fmtDate(s?.data)} · Racha ${s?.racha}`], null, null); if (S.sr.res?.salvoId === id) S.sr.res = null; S.sr.confirm = null; if (s?.publicado) { await markChanged(); renderMain(); await publishPortal('Sorteio excluído e retirado do portal.'); } else renderMain(); }); return true;
    case 'sr-perf-salvar': act0(srPerfSalvar); return true;
    case 'sr-perf-desc': S.sr.perfEd = null; S.sr.perfMud = new Set(); renderMain(); return true;
    case 'sr-perf-novo': act0(async () => { const pid = await edCreatePlayer($('#sp-novo')?.value); toast(`${srNome(pid)} cadastrado. Ajuste as notas e salve.`); S.sr.perfQ = srNome(pid); renderMain(); }); return true;
    case 'sr-rs-add': act0(async () => {
      const A = $('#rs-a')?.value, B = $('#rs-b')?.value, motivo = str($('#rs-motivo')?.value); if (!A || !B || A === B) throw { msg: 'Escolha dois jogadores diferentes.' };
      const rg = srRegras(); if (rg.restricoes.some((r) => (r.a === A && r.b === B) || (r.a === B && r.b === A))) throw { msg: 'Essa regra já existe.' };
      const nova = { id: newId('rs'), a: A, b: B, motivo, ativa: true }; await srSalvarRegras({ restricoes: [...rg.restricoes, nova] }, ['Restrição incluída: ' + srRegraTxt(nova) + (motivo ? ` (${motivo})` : '')]); toast('Regra incluída.'); renderMain(); }); return true;
    case 'sr-rs-rm': S.sr.confirm = 'rs-' + id; renderMain(); return true;
    case 'sr-rs-rm-sim': act0(async () => { const rg = srRegras(); const r = rg.restricoes.find((x) => x.id === id); await srSalvarRegras({ restricoes: rg.restricoes.filter((x) => x.id !== id) }, ['Restrição removida: ' + (r ? srRegraTxt(r) : id)]); S.sr.confirm = null; renderMain(); }); return true;
    case 'sr-pesos-padrao': for (const k in SR_PADRAO.pesos) { const el = $('#pw-' + k); if (el) { el.value = SR_PADRAO.pesos[k]; $('#pw-' + k + '-v').textContent = SR_PADRAO.pesos[k]; } } $('#pr-linha').value = SR_PADRAO.linha; $('#pr-tol').value = SR_PADRAO.tolerancia; $('#pr-var').value = SR_PADRAO.variedade; toast('Valores padrão carregados. Toque em Salvar para aplicar.'); return true;
    case 'sr-pesos-salvar': act0(async () => {
      const antes = srRegras(); const pesos = {}; for (const k in SR_PADRAO.pesos) pesos[k] = Math.max(0, Math.min(10, parseInt($('#pw-' + k)?.value, 10) || 0));
      const novo = { pesos, linha: Math.max(3, Math.min(11, parseInt($('#pr-linha')?.value, 10) || 7)), tolerancia: Math.max(1, Math.min(30, +$('#pr-tol')?.value || 5)), variedade: Math.max(1, Math.min(30, parseInt($('#pr-var')?.value, 10) || 8)), nomes: [str($('#pr-n0')?.value) || 'Azul', str($('#pr-n1')?.value) || 'Vermelho'] };
      const dif = [...Object.keys(pesos).filter((k) => pesos[k] !== antes.pesos[k]).map((k) => `${SR_PESOS_TXT[k]}: ${antes.pesos[k]} → ${pesos[k]}`), ...['linha', 'tolerancia', 'variedade'].filter((k) => novo[k] !== antes[k]).map((k) => `${k}: ${antes[k]} → ${novo[k]}`), ...(novo.nomes.join() !== antes.nomes.join() ? [`Nomes: ${antes.nomes.join(' × ')} → ${novo.nomes.join(' × ')}`] : [])];
      await srSalvarRegras(novo, dif.length ? dif : ['Sem alteração']); toast('Pesos e regras salvos.'); renderMain(); }); return true;
    case 'sr-bk-exp': srBackupExport(); return true;
    case 'sr-bk-imp': $('#sr-bk-file')?.click(); return true;
    case 'sr-bk-sim': act0(srBackupImport); return true;
    case 'sr-bk-nao': S.sr.bk = null; renderMain(); return true;
    case 'sr-pub-dia': srPubDiaModal(a.dataset.k); return true;
  }
  return false;
}
function srOnInput(t) {
  if (t.dataset.srq === 'perf') { S.sr.perfQ = t.value; const sel = t.selectionStart; renderMain(); const el = $('#sp-q'); if (el) { el.focus(); try { el.setSelectionRange(sel, sel); } catch { /* */ } } return true; }
  if (t.dataset.srf === 'colarTxt') { S.sr.colarTxt = t.value; return true; }
  if (t.dataset.srf === 'tn') { const R = srResAtual(); if (R) { R.times[+t.dataset.i].nome = t.value; if (R.salvoId) { R.salvoId = null; R.publicado = false; } } return true; }
  if (t.dataset.pw) { const v = $('#pw-' + t.dataset.pw + '-v'); if (v) v.textContent = t.value; return true; }
  return false;
}
function srOnChange(t) {
  const ch = srCh();
  if (t.dataset.srf === 'data') { if (validDate(t.value)) { ch.data = t.value; S.sr.res = null; srChMudou(); renderMain(); } return true; }
  if (t.dataset.srf === 'tn') { renderMain(); return true; }
  if (t.dataset.srf === 'perfPadrao') { S.sr.perfPadrao = t.checked; renderMain(); return true; }
  if (t.dataset.srchg === 'add') { if (t.value && srAdd(t.value)) { const gk = ch.goleiros.includes(t.value); srChMudou(); renderMain(); $('#sr-add')?.focus(); if (gk) toast(`${srNome(t.value)} entrou nos goleiros do dia.`); } return true; }
  if (t.dataset.srchg === 'gk-outro') { if (t.value && !ch.goleiros.includes(t.value)) { const naLinha = ch.ordem.includes(t.value); ch.ordem = ch.ordem.filter((x) => x !== t.value); ch.goleiros.push(t.value); srChMudou(!naLinha); } renderMain(); return true; }
  if (t.dataset.srchg === 'gkfixo-add') { const v = t.value; if (v) act0(async () => { const rg = srRegras(); const lista = [...srGkFixos(rg).filter((x) => x !== v), v]; await srSalvarRegras({ goleirosFixos: lista }, ['Goleiro fixo incluído: ' + srNome(v)]); renderMain(); }); return true; }
  if (t.dataset.srchg === 'subst') { const old = t.dataset.pid, novo = t.value; if (novo) { const i = ch.ordem.indexOf(old); if (i >= 0) ch.ordem[i] = novo; S.sr.subst = null; srChMudou(); renderMain(); } return true; }
  if (t.dataset.srchg === 'colar-pid') { const r = S.sr.colarRes?.find((x) => x.key === t.dataset.key); if (r) { r.pid = t.value || null; r.match = r.pid ? 'ok' : 'desconhecido'; } renderMain(); return true; }
  if (t.dataset.sp) {
    const pid = t.dataset.pid, f = t.dataset.sp; const E = S.sr.perfEd; const cur = srPerfil(pid, E);
    const p = { pos: cur.pos, pos2: cur.pos2, tec: cur.tec, fis: cur.fis, car: cur.car, disc: cur.disc, fixo: cur.fixo };
    p[f] = f === 'fixo' ? t.checked : ['tec', 'fis', 'disc'].includes(f) ? clamp15(t.value) : t.value;
    if (f === 'fixo' && t.checked && p.pos !== 'zagueiro') p.pos = 'zagueiro';
    E[pid] = p; S.sr.perfMud.add(pid); renderMain(); return true;
  }
  if (t.dataset.rsAtiva) { act0(async () => { const rg = srRegras(); const lista = rg.restricoes.map((r) => r.id === t.dataset.rsAtiva ? { ...r, ativa: t.checked } : r); const r = lista.find((x) => x.id === t.dataset.rsAtiva); await srSalvarRegras({ restricoes: lista }, [`${srRegraTxt(r)}: ${t.checked ? 'ativada' : 'desativada'}`]); renderMain(); }); return true; }
  if (t.dataset.rsRef) { act0(async () => { await srSalvarRegras({ refSeparadas: t.checked }, [`Zagueiros fixos em times diferentes: ${t.checked ? 'sim' : 'não'}`]); renderMain(); }); return true; }
  if (t.id === 'sr-bk-file') {
    const f = t.files?.[0]; t.value = ''; if (!f) return true;
    conferirArquivo(f, 'backup').then(() => f.text()).then((txt) => { const b = JSON.parse(txt, (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype') ? undefined : v); if (b?.formato !== 'senadinho-sorteador') throw new Error('formato'); S.sr.bk = b; renderMain(); }).catch(() => toast('Arquivo inválido. Use uma cópia exportada pelo sorteador.', 'err'));
    return true;
  }
  return false;
}
function srOcupado() { const a = document.activeElement; return !!(a && a.closest && a.closest('#main') && (a.matches('textarea, input[type=text], input[type=search], input:not([type]), input[type=number]'))); }
/* ====================== ações dos formulários da diretoria ====================== */
const val = (id) => { const el = document.getElementById(id); return el ? (el.type === 'checkbox' ? el.checked : el.value) : ''; };
async function albNew() {
  const titulo = str(val('nalb-titulo')); if (!titulo) throw { msg: 'Dê um título ao álbum.' };
  const id = newId('al'); const doc = { titulo, data: validDate(val('nalb-data')) || todayISO(), categoria: val('nalb-cat') || CATS_GALERIA[0], descricao: '', criadoEm: nowISO() };
  await dbSet('albums/' + id, doc); await audit('Álbum criado', 'galeria', id, [titulo], null, doc); await markChanged();
  S.albSel = id; S.editing = false; renderAdm();
}
async function albSave(id) {
  const before = clone(S.L.albums[id]); const doc = { ...before, titulo: str(val('alb-titulo')) || before.titulo, data: validDate(val('alb-data')) || before.data, categoria: val('alb-cat'), descricao: str(val('alb-desc')) };
  await dbSet('albums/' + id, doc); await audit('Álbum editado', 'galeria', id, [doc.titulo], before, doc); await markChanged(); S.editing = false; toast('Álbum salvo.'); renderAdm();
}
async function albDelete(id) { const before = clone(S.L.albums[id]); await dbDel('albums/' + id); await audit('Álbum excluído', 'galeria', id, [before?.titulo || ''], before, null); await markChanged(); S.albSel = null; S.confirm = null; renderAdm(); }
async function photoDelete(id) {
  const p = clone(S.L.photos[id]); if (!p) return;
  if (p.asset && S.cap.assets) { try { await S.cap.assets.delete(p.asset); } catch (e) { console.warn(e); } }
  await dbDel('photos/' + id); await audit('Foto excluída', 'galeria', id, [`Álbum ${S.L.albums[p.album]?.titulo || ''}`], { legenda: p.legenda }, null); await markChanged(); S.confirm = null; renderAdm();
}
async function capSave(id) { const p = clone(S.L.photos[id]); if (!p) return; p.legenda = str($(`[data-cap="${CSS.escape(id)}"]`)?.value); await dbSet('photos/' + id, p); await markChanged(); toast('Legenda salva.'); }
async function nfSave() {
  const f = S.nf || {}; const titulo = str(val('nf-titulo')), texto = str(val('nf-texto'));
  if (!titulo || !texto) throw { msg: 'Preencha o título e o texto do comunicado.' };
  const id = f.id || newId('n'); const before = f.id ? clone(S.L.news[f.id]) : null;
  const doc = { titulo, texto, data: validDate(val('nf-data')) || todayISO(), fixado: !!val('nf-fixado'), atualizadoEm: nowISO() };
  await dbSet('news/' + id, doc); await audit(before ? 'Comunicado editado' : 'Comunicado criado', 'comunicado', id, [titulo], before, doc); await markChanged();
  S.nf = null; S.editing = false; toast('Comunicado salvo. Publique o portal para os integrantes verem.'); renderAdm();
}
async function nfDelete(id) { const before = clone(S.L.news[id]); await dbDel('news/' + id); await audit('Comunicado excluído', 'comunicado', id, [before?.titulo || ''], before, null); await markChanged(); S.confirm = null; renderAdm(); }
async function pixSave() {
  const before = clone(S.L.config?.pix) || null;
  const doc = { tipo: val('px-tipo'), chave: str(val('px-chave')), favorecido: str(val('px-fav')), banco: str(val('px-banco')), cidade: str(val('px-cidade')), valor: num(val('px-valor')) || 0, vencimento: str(val('px-venc')), instrucoes: str(val('px-instr')) };
  if (doc.chave && doc.tipo === 'cpf' && doc.chave.replace(/\D/g, '').length !== 11) throw { msg: 'O CPF precisa ter 11 dígitos.' };
  if (doc.chave && doc.tipo === 'cnpj' && doc.chave.replace(/\D/g, '').length !== 14) throw { msg: 'O CNPJ precisa ter 14 dígitos.' };
  if (doc.chave && doc.tipo === 'telefone' && !/^\d{10,11}$/.test(doc.chave.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''))) throw { msg: 'Informe o telefone com DDD, como 82999230010.' };
  if (doc.chave && doc.tipo === 'email' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(doc.chave)) throw { msg: 'Confira o e-mail da chave Pix.' };
  await dbSet('config/pix', doc); await audit('Dados do Pix alterados', 'financeiro', 'pix', ['Chave, favorecido ou valor atualizados'], before, doc); await markChanged(); S.editing = false; toast('Pix salvo.'); renderAdm();
}
async function lfSave() {
  const f = S.lf || {}; const data = validDate(val('lf-data')); const valor = Math.round(num(val('lf-valor')) * 100) / 100; const descricao = str(val('lf-desc'));
  if (!data || !valor || valor <= 0 || !descricao) throw { msg: 'Preencha data, descrição e um valor maior que zero.' };
  const id = f.id || newId('l'); const before = f.id ? clone(S.L.fin_lanc[f.id]) : null;
  const doc = { data, tipo: val('lf-tipo') === 'despesa' ? 'despesa' : 'receita', categoria: str(val('lf-cat')), descricao, valor, comprovante: f.comprovante || '', comprovantePublico: !!val('lf-pub'), atualizadoEm: nowISO(), atualizadoPor: S.uid };
  await dbSet('fin_lanc/' + id, doc);
  await audit(before ? 'Lançamento editado' : 'Lançamento financeiro', 'financeiro', id, [`${fmtDate(data)} · ${doc.tipo === 'receita' ? 'Receita' : 'Despesa'} · ${descricao} · ${brl(valor)}`, ...(before && num(before.valor) !== valor ? [`Valor: ${brl(before.valor)} → ${brl(valor)}`] : [])], before, doc);
  await markChanged(); S.finAdm = semKey(data); S.lf = null; S.editing = false; toast('Lançamento salvo.'); renderAdm();
}
async function lfDelete(id) { const before = clone(S.L.fin_lanc[id]); await dbDel('fin_lanc/' + id); await audit('Lançamento excluído', 'financeiro', id, [`${fmtDate(before?.data)} · ${before?.descricao || ''} · ${brl(before?.valor)}`], before, null); await markChanged(); S.confirm = null; renderAdm(); }
async function fsSave(pub) {
  const k = S.finAdm; const before = clone(S.L.fin_sem?.[k]) || {};
  const iniRaw = val('fs-ini'); const doc = { ...before, saldoInicial: iniRaw === '' ? null : num(iniRaw), obs: str(val('fs-obs')) };
  if (pub === true) { doc.publicado = true; doc.publicadoEm = nowISO(); }
  if (pub === false) { doc.publicado = false; }
  await dbSet('fin_sem/' + k, doc);
  await audit(pub === true ? 'Demonstrativo publicado' : pub === false ? 'Demonstrativo retirado do portal' : 'Demonstrativo atualizado', 'financeiro', k, [semLabel(k)], before, doc);
  await markChanged(); S.editing = false;
  if (pub === true || pub === false) { renderAdm(); await publishPortal(pub ? `Demonstrativo do ${semLabel(k)} publicado.` : 'Demonstrativo retirado do portal.'); }
  else { toast('Demonstrativo salvo.'); renderAdm(); }
}
async function esSave() {
  const before = clone(S.L.config?.estatuto) || {};
  const doc = { ...before, versao: str(val('es-versao')), aprovadoEm: validDate(val('es-aprov')), atualizadoEm: validDate(val('es-atual')) };
  await dbSet('config/estatuto', doc); await audit('Dados do estatuto alterados', 'estatuto', 'estatuto', [`Versão: ${before.versao || '—'} → ${doc.versao || '—'}`], before, doc); await markChanged(); S.editing = false; toast('Estatuto salvo.'); renderAdm();
}
async function esPdf(file) {
  if (!S.cap.assets) return; const before = clone(S.L.config?.estatuto) || {};
  const up = await S.cap.assets.upload(file, { type: 'application/pdf' });
  const hist = arr(before.historico); if (before.pdf) hist.unshift({ versao: before.versao || 'Versão anterior', data: before.atualizadoEm || '', pdf: before.pdf, obs: '' });
  const doc = { ...before, pdf: up.id, atualizadoEm: todayISO(), historico: hist.slice(0, 20) };
  await dbSet('config/estatuto', doc); await audit('Novo PDF do estatuto', 'estatuto', 'estatuto', [file.name, before.pdf ? 'Versão anterior guardada no histórico' : 'Primeiro PDF anexado'], before, doc); await markChanged(); toast('PDF do estatuto atualizado. Ajuste o nome da versão se for o caso.'); renderAdm();
}
async function esTexto() {
  const blocos = parseEstatutoTexto(val('es-texto')); const arts = blocos.filter((b) => b.t === 'art').length;
  if (arts < 3) throw { msg: 'Não encontrei artigos no texto colado. Cada artigo precisa começar com “Art.”.' };
  const before = clone(S.L.config?.estatuto) || {};
  const doc = { ...before, blocos, atualizadoEm: todayISO() };
  await dbSet('config/estatuto', doc); await audit('Texto do estatuto substituído', 'estatuto', 'estatuto', [`${arts} artigos`], before, doc); await markChanged(); S.editing = false; toast(`Texto atualizado com ${arts} artigos.`); renderAdm();
}
async function cfSave() {
  const before = clone(S.L.config?.geral) || {};
  const pxd = validDate(val('cf-px-data'));
  const doc = { ...before, minJogosGoleiro: Math.max(1, parseInt(val('cf-min'), 10) || 3), golPesoDefesa: golPeso({ golPesoDefesa: val('cf-gkpeso') }), localPadrao: str(val('cf-local')), horaPadrao: validTime(val('cf-hora')) || '06:30', proxima: pxd ? { data: pxd, hora: validTime(val('cf-px-hora')), local: str(val('cf-px-local')), obs: str(val('cf-px-obs')) } : null, recesso: recessoValido({ volta: val('cf-rec-volta'), ultimo: val('cf-rec-ultimo'), motivo: str(val('cf-rec-motivo')) }) };
  await dbSet('config/geral', doc); await audit('Configurações alteradas', 'config', 'geral', [`Mínimo de jogos de goleiro: ${doc.minJogosGoleiro}`, `Índice do goleiro: defesa ${doc.golPesoDefesa}% + presença ${100 - doc.golPesoDefesa}%`, doc.proxima ? `Próxima partida: ${fmtDate(doc.proxima.data)}` : 'Sem próxima partida', doc.recesso ? `Recesso até ${fmtDate(doc.recesso.volta)}` : 'Sem recesso'], before, doc); await markChanged(); S.editing = false; toast('Configurações salvas.'); renderAdm();
}
async function clSave() {
  const before = clone(S.L.config?.clube) || null;
  const doc = { sobre: str(S.cl.sobre), diretoria: arr(S.cl.diretoria).filter((d) => str(d.cargo)).map((d) => ({ cargo: str(d.cargo), membros: arr(d.membros) })) };
  await dbSet('config/clube', doc); await audit('Diretoria e apresentação do clube', 'config', 'clube', doc.diretoria.map((d) => `${d.cargo}: ${d.membros.map((m) => m.nome || lp(m.pid)).join(', ')}`), before, doc); await markChanged(); S.cl = null; S.editing = false; toast('Diretoria salva.'); renderAdm();
}
async function rolesSave() {
  const membros = {}; for (const el of $$('[data-role]')) { if (el.disabled) continue; const id = el.dataset.uid2; (membros[id] ||= []); if (el.checked) membros[id].push(el.dataset.role); }
  const before = clone(S.L.config?.roles) || null; const doc = { membros };
  await dbSet('config/roles', doc); await audit('Papéis do painel alterados', 'config', 'roles', Object.entries(membros).map(([, r]) => r.join(', ') || 'sem papel'), before, doc); toast('Papéis salvos.'); renderAdm();
}

/* ====================== estrutura da página ====================== */
const app = document.getElementById('app');
function viewHTML() {
  switch (S.route) {
    case 'rankings': return viewRankings(); case 'sumulas': return viewSumulas(); case 'sorteio': return viewSorteio(); case 'jogadores': return viewJogadores();
    case 'galeria': return viewGaleria(); case 'clube': return viewClube(); case 'estatuto': return viewEstatuto();
    case 'financeiro': return viewFinanceiro(); case 'diretoria': return viewDiretoria(); default: return viewInicio();
  }
}
function safeView() { try { return viewHTML(); } catch (e) { console.error(e); return '<div class="empty"><strong>Não foi possível mostrar esta seção.</strong>Recarregue a página. Se continuar, avise a diretoria.</div>'; } }
function renderAll() { app.innerHTML = headerHTML() + siteBarHTML() + `<main class="page" id="main">${safeView()}</main>` + bnavHTML(); afterRender(); }
function siteBarHTML() {
  if (!SITE) return '';
  const on = navigator.onLine !== false;
  return `<div class="site-bar ${on ? '' : 'off'}" id="site-bar"><div class="site-in"><span class="dot"></span><span class="grow">${on ? 'Versão site' : '<b>Sem sinal</b> · usando os dados guardados neste aparelho'} · dados até ${esc(fmtDateTime(S.snap.geradoEm))}</span>${S.instalar ? '<button class="btn btn-sm" data-act="site-instalar">Instalar app</button>' : ''}${SITE.portal ? `<a href="${esc(SITE.portal)}" target="_blank" rel="noopener">Portal ao vivo</a>` : ''}</div></div>`;
}
function refreshSiteBar() { const el = $('#site-bar'); if (el) el.outerHTML = siteBarHTML(); }
/* download comum do navegador (fora do Claude) */
const siteDownloads = { save: async ({ filename, data }) => { const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/octet-stream' }); const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = filename; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); return { status: 'saved' }; } };
async function siteBoot() {
  S.cap.downloads = siteDownloads;
  try { if ('serviceWorker' in navigator && window.isSecureContext && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch { /* sem modo offline */ }
  addEventListener('online', refreshSiteBar); addEventListener('offline', refreshSiteBar);
  addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); S.instalar = ev; refreshSiteBar(); });
  campoCarregar();
  /* dados mais novos em dados.json (trocar esse arquivo atualiza o site sem mexer no resto) */
  try {
    const r = await fetch(SITE.dados || 'dados.json', { cache: 'no-cache' }); if (!r.ok) return;
    const novo = normSnap(await r.json());
    if (novo && novo.geradoEm && (!S.snap.geradoEm || novo.geradoEm > S.snap.geradoEm)) { const padrao = JSON.stringify(S.filter) === JSON.stringify(defaultFilter(S.snap)); S.snap = novo; if (padrao) S.filter = defaultFilter(S.snap); renderAll(); }
  } catch { /* sem sinal: segue com os dados guardados */ }
}

/* ---------- sorteio do campo (versão site): a cópia do sorteador fica só neste aparelho ---------- */
const CAMPO_KEY = 'sfc-campo-v1';
function campoLer() { try { const t = localStorage.getItem(CAMPO_KEY); return t ? JSON.parse(t) : null; } catch { return null; } }
function campoGravar() { try { localStorage.setItem(CAMPO_KEY, JSON.stringify({ ...S.campoDados, sorteio: S.L.sorteio, sorteios: S.L.sorteios, salvoEm: nowISO() })); } catch { toast('Não foi possível guardar no aparelho (memória cheia?).', 'err'); } }
function campoCarregar() { const d = campoLer(); S.campoDados = d && d.formato === 'senadinho-sorteador' ? d : null; }
function campoValida(b) {
  if (!b || b.formato !== 'senadinho-sorteador' || typeof b.perfis !== 'object' || Array.isArray(b.perfis)) throw { msg: 'Esse arquivo não é a cópia do sorteador exportada pelo portal.' };
  const ok = (id) => /^[A-Za-z0-9_\-.~:@+]{1,120}$/.test(id);
  const limpa = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => ok(k) && v && typeof v === 'object'));
  return { formato: b.formato, versao: num(b.versao) || 1, exportadoEm: String(b.exportadoEm || ''), perfis: limpa(b.perfis), regras: b.regras && typeof b.regras === 'object' ? b.regras : {}, sorteios: limpa(b.sorteios), jogadores: limpa(b.jogadores) };
}
function campoGravar0() { try { localStorage.setItem(CAMPO_KEY, JSON.stringify(S.campoDados)); } catch { throw { msg: 'Não foi possível guardar no aparelho.' }; } }
function campoEntrar() {
  const d = S.campoDados; if (!d) return;
  const snapJ = Object.fromEntries(V().jogadores.map((p) => [p.id, { apelido: p.apelido, nome: p.nome || '', ativo: p.ativo !== false, posicao: p.posicao || '', aliases: [] }]));
  S.L = { players: Object.keys(d.jogadores || {}).length ? d.jogadores : snapJ, sorteio: d.sorteio || { perfis: { jogadores: d.perfis }, regras: d.regras, chegada: {} }, sorteios: d.sorteios || {} };
  S.loaded = new Set(COLS);
  S.cap.db = { doc: (path) => ({ set: async () => { if (/^sorteios?\//.test(path)) setTimeout(campoGravar, 0); }, delete: async () => { if (/^sorteios?\//.test(path)) setTimeout(campoGravar, 0); } }) };
  S.campo = true; S.sr.ch = null; S.sr.res = null; S.sr.tab = 'dia';
}
function campoSair() { S.campo = false; S.L = {}; S.loaded = new Set(); S.cap.db = null; S.sr.ch = null; S.sr.res = null; }
function campoCardHTML() {
  if (!SITE) return '';
  const d = S.campoDados;
  return `<section class="card stack campo-card"><h2 class="h3">Sorteio no campo, mesmo sem sinal</h2>
    <p class="note">Para a diretoria sortear os times no campo quando a internet não pega. Carregue neste aparelho a cópia do sorteador: no portal ao vivo, Sorteio › Histórico › Cópia de segurança › Exportar. As notas dos jogadores ficam só neste aparelho e não aparecem para mais ninguém.</p>
    <input type="file" id="campo-file" accept="application/json,.json" hidden>
    ${d ? `<div class="row"><button class="btn btn-primary" data-act="campo-abrir">${icon('shuffle')}Abrir o sorteio do campo</button><button class="btn" data-act="campo-carregar">Trocar a cópia</button><button class="btn btn-ghost" data-act="campo-apagar">Apagar deste aparelho</button></div><p class="note">Cópia exportada em ${esc(d.exportadoEm ? fmtDateTime(d.exportadoEm) : '—')} · ${Object.keys(d.perfis || {}).length} notas · ${Object.keys(d.sorteios || {}).length} sorteios guardados.</p>`
      : `<div class="row"><button class="btn btn-primary" data-act="campo-carregar">${icon('upload')}Carregar a cópia do sorteador</button></div>`}
    ${S.confirm === 'campo-apagar' ? `<div class="confirm"><span class="grow">Apagar a cópia e os sorteios do campo deste aparelho?</span><button class="btn btn-sm btn-danger" data-act="campo-apagar-sim">Apagar</button><button class="btn btn-sm" data-act="confirm-cancel">Cancelar</button></div>` : ''}
  </section>`;
}
function renderMain() { const m = $('#main'); if (!m) return renderAll(); m.innerHTML = safeView(); afterRender(); }
function afterRender() {
  if ($('#pix-qr')) fillQR(); if (S.route === 'diretoria') fillNames();
  /* segmentos com rolagem lateral no celular: mantém a opção escolhida à vista */
  document.querySelectorAll('#main .seg').forEach((sg) => { const on = sg.querySelector('[aria-pressed="true"]'); if (on && sg.scrollWidth > sg.clientWidth + 2) sg.scrollLeft = Math.max(0, on.offsetLeft - (sg.clientWidth - on.offsetWidth) / 2); });
}
try { document.documentElement.lang = 'pt-BR'; } catch { /* ok */ }
function go(route, push) {
  if (!ROUTES.some((r) => r.id === route)) route = 'inicio';
  const mudou = S.route !== route; S.route = route; closeModal(); closeLightbox(); renderAll(); window.scrollTo(0, 0);
  try { if (push && mudou && location.hash !== '#' + route) history.pushState(null, '', '#' + route); else history.replaceState(null, '', '#' + route); } catch { /* sem histórico */ }
}
function openModal(html, opt = {}) {
  closeModal();
  const back = document.createElement('div'); back.className = 'modal-back';
  if (opt.sheet) back.classList.add('as-sheet');
  back.innerHTML = `<div class="modal ${opt.wide ? 'wide' : ''}${opt.sheet ? ' sheet' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(back); document.body.style.overflow = 'hidden';
  back.querySelector('.modal-head .icon-btn')?.focus({ preventScroll: true });
}
function closeModal() { $$('.modal-back').forEach((m) => m.remove()); document.body.style.overflow = ''; }
function toast(msg, kind) {
  let c = $('#toasts'); if (!c) { c = document.createElement('div'); c.id = 'toasts'; c.setAttribute('aria-live', 'polite'); document.body.appendChild(c); }
  const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg; c.appendChild(t);
  setTimeout(() => t.remove(), kind === 'err' ? 7500 : 4500);
}
async function copyText(text, targetId) {
  try { await navigator.clipboard.writeText(text); toast('Copiado.'); }
  catch {
    const el = targetId && document.getElementById(targetId);
    if (el) { el.closest('details')?.setAttribute('open', ''); const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    toast('Não deu para copiar automaticamente. O texto ficou selecionado: copie pelo menu do aparelho.', 'err');
  }
}
function jogFiltered(snap) {
  const q = norm(S.jog.q); let ps = [...snap.jogadores];
  if (S.jog.sit === 'ativos') ps = ps.filter((p) => p.ativo !== false); else if (S.jog.sit === 'inativos') ps = ps.filter((p) => p.ativo === false);
  if (q) ps = ps.filter((p) => norm(p.apelido + ' ' + p.nome).includes(q));
  return ps.sort((a, b) => a.apelido.localeCompare(b.apelido, 'pt'));
}

/* ---------- eventos ---------- */
const reduceMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
document.addEventListener('click', (ev) => {
  const t = ev.target;
  if (t.classList && t.classList.contains('modal-back')) { closeModal(); return; }
  if (t.classList && t.classList.contains('lightbox')) { closeLightbox(); return; }
  const rt = t.closest('[data-route]');
  if (rt) { ev.preventDefault(); go(rt.dataset.route, true); return; }
  const a = t.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act, id = a.dataset.id;
  if (act.startsWith('ed-') && S.ed && edOnClick(act, a)) return;
  if (act.startsWith('sr-') && srOnClick(act, a)) return;
  switch (act) {
    case 'close-modal': closeModal(); break;
    case 'more': moreSheet(); break;
    case 'toggle-view': S.view = S.view === 'pub' ? 'live' : 'pub'; renderAll(); toast(S.view === 'pub' ? 'Mostrando a versão publicada, igual à dos integrantes.' : 'Mostrando a versão ao vivo da diretoria.'); break;
    case 'filter-clear': Object.assign(S.filter, { month: '', from: '', to: '' }); renderMain(); break;
    case 'rank-tab': S.rankTab = a.dataset.k; renderMain(); break;
    case 'comp-key': S.comp = a.dataset.k; renderMain(); break;
    case 'jog-sit': S.jog.sit = a.dataset.k; renderMain(); break;
    case 'gal-cat': S.gal.cat = a.dataset.k; renderMain(); break;
    case 'fin-sem': S.fin.sem = a.dataset.k; renderMain(); break;
    case 'profile': profileModal(id); break;
    case 'match': matchModal(id); break;
    case 'dia': dayModal(id, a.dataset.back); break;
    case 'det-toggle': S.det = !S.det; renderMain(); break;
    case 'fi-add': act0(async () => { const nome = $('#fi-nome')?.value; await criarFilho(nome, $('#fi-pai')?.value); toast(`${titleCase(str(nome))} cadastrado nos filhos dos jogadores.`); renderAdm(); }); break;
    case 'fi-rm': S.confirm = 'fi-' + id; renderAdm(); break;
    case 'fi-rm-sim': act0(async () => { const f = S.L.filhos?.[id]; if (!f) return; const doc = { ...f, ativo: false, removidoEm: nowISO() }; await dbSet('filhos/' + id, doc); await audit('Filho de jogador removido', 'filho', id, [`${f.nome}`], f, doc); await markChanged(); S.confirm = null; renderAdm(); }); break;
    case 'baixar-dados-site': act0(async () => { try { await S.cap.downloads.save({ filename: 'dados.json', data: JSON.stringify(S.snap) }); } catch (e) { if (!e || e.code !== 'declined') throw { msg: 'Não foi possível gerar o arquivo.' }; } }); break;
    case 'campo-carregar': $('#campo-file')?.click(); break;
    case 'campo-abrir': campoEntrar(); renderMain(); break;
    case 'campo-sair': campoSair(); renderMain(); break;
    case 'campo-apagar': S.confirm = 'campo-apagar'; renderMain(); break;
    case 'campo-apagar-sim': try { localStorage.removeItem(CAMPO_KEY); } catch { /* ok */ } S.campoDados = null; S.confirm = null; campoSair(); renderMain(); toast('Cópia do sorteador apagada deste aparelho.'); break;
    case 'site-instalar': { const p = S.instalar; S.instalar = null; refreshSiteBar(); if (p) p.prompt().catch(() => {}); break; }
    case 'filt-toggle': { S.filtOpen = !S.filtOpen; a.setAttribute('aria-expanded', String(S.filtOpen)); const alt = a.querySelector('.filt-alt'); if (alt) alt.textContent = S.filtOpen ? 'Fechar' : 'Alterar período'; a.nextElementSibling?.classList.toggle('open', S.filtOpen); break; }
    case 'album': albumModal(id); break;
    case 'lightbox': case 'lb-nav': lightbox(a.dataset.album, +a.dataset.i); break;
    case 'lb-close': closeLightbox(); break;
    case 'lb-zoom': $('#lightbox')?.classList.toggle('zoom'); break;
    case 'zoom-src': zoomImage(a.dataset.src); break;
    case 'est-go': {
      if (S.est.q) { S.est.q = ''; const qi = $('#est-q'); if (qi) qi.value = ''; const l = $('#est-list'); if (l) l.innerHTML = estList(V().estatuto); }
      document.getElementById('est-' + a.dataset.i)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); break;
    }
    case 'est-pdf': downloadEstatutoPDF(); break;
    case 'copy': copyText(a.dataset.text, a.dataset.target); break;
    case 'export': doExport(a.dataset.k, a.dataset.f, id); break;
    case 'publish': publishPortal(); break;
    case 'adm-tab': Object.assign(S, { pf: null, nf: null, lf: null, cl: null, albSel: null, confirm: null, editing: false }); S.adm.tab = a.dataset.k; renderAdm(); break;
    case 'ask-confirm': S.confirm = id; renderAdm(); break;
    case 'confirm-cancel': S.confirm = null; renderAdm(); break;
    case 'pick-sumula': $('#sumula-file')?.click(); break;
    case 'pick-cam': $('#sumula-cam')?.click(); break;
    case 'cam-ler': { const fs = (S.cam || []).map((c) => c.file); if (fs.length) { camLimpar(); lerSumula(fs); } break; }
    case 'cam-del': { const i = +a.dataset.i; const c = (S.cam || [])[i]; if (c) { try { URL.revokeObjectURL(c.url); } catch { /* ok */ } S.cam.splice(i, 1); } renderAdm(); break; }
    case 'cam-cancel': camLimpar(); renderAdm(); break;
    case 'read-stop': S.reading?.ctl?.abort(); break;
    case 'read-reset': S.reading = null; renderAdm(); break;
    case 'ed-nova': openEditor({ kind: 'nova', draft: emptyDraft() }); break;
    case 'ed-sumula': openEditorSumula(id); break;
    case 'ed-dia': openEditorDia(id); break;
    case 'sumula-discard': act0(() => discardSumula(id)); break;
    case 'dia-delete': act0(() => deleteDia(id)); break;
    case 'pf-new': pfOpen(null); break;
    case 'pf-edit': pfOpen(id); break;
    case 'pf-cancel': S.pf = null; renderAdm(); break;
    case 'pf-save': act0(pfSave); break;
    case 'pf-foto': $('#pf-file')?.click(); break;
    case 'pf-foto-rm': if (S.pf) { S.pf.foto = ''; renderAdm(); } break;
    case 'saldo-save': act0(saldoSave); break;
    case 'alb-new': act0(albNew); break;
    case 'alb-open': S.albSel = id; renderAdm(); break;
    case 'alb-back': S.albSel = null; S.editing = false; renderAdm(); break;
    case 'alb-save': act0(() => albSave(id)); break;
    case 'alb-upload': $('#alb-files')?.click(); break;
    case 'alb-delete': act0(() => albDelete(id)); break;
    case 'photo-delete': act0(() => photoDelete(id)); break;
    case 'cap-save': act0(() => capSave(id)); break;
    case 'nf-save': act0(nfSave); break;
    case 'nf-edit': { const n = S.L.news[id]; if (n) { S.nf = { id, titulo: n.titulo, texto: n.texto, data: n.data, fixado: !!n.fixado }; renderAdm(); window.scrollTo(0, 0); } break; }
    case 'nf-cancel': S.nf = null; S.editing = false; renderAdm(); break;
    case 'nf-delete': act0(() => nfDelete(id)); break;
    case 'pix-save': act0(pixSave); break;
    case 'fin-adm': S.finAdm = a.dataset.k; S.lf = null; S.editing = false; renderAdm(); break;
    case 'lf-save': act0(lfSave); break;
    case 'lf-edit': { const l = S.L.fin_lanc[id]; if (l) { S.lf = { id, ...clone(l) }; renderAdm(); } break; }
    case 'lf-cancel': S.lf = null; S.editing = false; renderAdm(); break;
    case 'lf-delete': act0(() => lfDelete(id)); break;
    case 'lf-comp': $('#lf-file')?.click(); break;
    case 'fs-save': act0(() => fsSave(null)); break;
    case 'fs-pub': act0(() => fsSave(true)); break;
    case 'fs-unpub': act0(() => fsSave(false)); break;
    case 'es-save': act0(esSave); break;
    case 'es-pdf': $('#es-file')?.click(); break;
    case 'es-texto': act0(esTexto); break;
    case 'cf-save': act0(cfSave); break;
    case 'cl-add': S.cl.diretoria.push({ cargo: 'Novo cargo', membros: [] }); S.editing = true; renderAdm(); break;
    case 'cl-rm': S.cl.diretoria.splice(+a.dataset.i, 1); S.editing = true; renderAdm(); break;
    case 'cl-rm-m': S.cl.diretoria[+a.dataset.i].membros.splice(+a.dataset.k, 1); S.editing = true; renderAdm(); break;
    case 'cl-save': act0(clSave); break;
    case 'roles-save': act0(rolesSave); break;
    case 'aud-f': S.audF = a.dataset.k; renderAdm(); break;
  }
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (S.ed && t.closest('#ed') && edOnInput(t)) return;
  if (S.route === 'sorteio' && srOnInput(t)) return;
  if (t.dataset.q === 'jog') { S.jog.q = t.value; const g = $('#jog-grid'); if (g) { const snap = V(); g.innerHTML = jogGrid(snap, computeStats(snap, S.filter), jogFiltered(snap)); } return; }
  if (t.dataset.q === 'est') { S.est.q = t.value; const l = $('#est-list'); if (l) l.innerHTML = estList(V().estatuto); return; }
  if (t.dataset.q === 'adm') { S.admQ = t.value; const b = $('#adm-pl'); if (b) b.innerHTML = admPlayerRows(); return; }
  if (t.dataset.pf && S.pf) { S.pf[t.dataset.pf] = t.value; return; }
  if (t.dataset.cl && S.cl) { S.cl[t.dataset.cl] = t.value; S.editing = true; return; }
  if (t.dataset.clCargo !== undefined && S.cl) { S.cl.diretoria[+t.dataset.clCargo].cargo = t.value; S.editing = true; return; }
  if (t.dataset.form !== undefined) S.editing = true;
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (S.ed && t.closest('#ed') && edOnChange(t)) return;
  if (S.route === 'sorteio' && srOnChange(t)) return;
  if (t.dataset.filter === 'season' && t.value === 'range') { const ys = seasonsOf(V()).filter((y) => temDados(V(), y)).sort(); const a = ys[0] || String(new Date().getFullYear()); S.filter.season = a + '-' + (ys[ys.length - 1] || a); if (S.filter.season.split('-')[0] === S.filter.season.split('-')[1]) S.filter.season = a + '-' + String(+a + 1); renderMain(); return; }
  if (t.dataset.trange) { const iv = tempIntervalo(S.filter) || [t.value, t.value]; if (t.dataset.trange === 'a') iv[0] = t.value; else iv[1] = t.value; iv.sort(); S.filter.season = iv[0] === iv[1] ? iv[0] : iv[0] + '-' + iv[1]; renderMain(); return; }
  if (t.dataset.filter) { S.filter[t.dataset.filter] = t.value; renderMain(); return; }
  if (t.id === 'sumula-file') { if (t.files?.length) lerSumula(t.files); t.value = ''; return; }
  if (t.id === 'campo-file') { const f = t.files?.[0]; t.value = ''; if (f) act0(async () => { await conferirArquivo(f, 'backup'); const txt = await f.text(); const b = campoValida(JSON.parse(txt, (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype') ? undefined : v)); S.campoDados = { ...b, sorteio: { perfis: { jogadores: b.perfis }, regras: b.regras, chegada: {} }, sorteios: b.sorteios, carregadoEm: nowISO() }; campoGravar0(); campoEntrar(); renderMain(); toast('Cópia do sorteador guardada neste aparelho.'); }); return; }
  if (t.id === 'sumula-cam') { const fs = [...(t.files || [])]; t.value = ''; if (fs.length) camAdd(fs); return; }
  if (t.id === 'pf-file') { const f = t.files?.[0]; t.value = ''; if (f && S.pf) act0(async () => { await conferirArquivo(f, 'foto'); S.pf.foto = await fileToDataURL(f, 256, true, 0.82); renderAdm(); }); return; }
  if (t.id === 'alb-files') { const fs = [...(t.files || [])]; t.value = ''; if (fs.length) act0(async () => { const ok = []; for (const f of fs) { try { await conferirArquivo(f, 'album'); ok.push(f); } catch (e) { toast(e.msg, 'err'); } } if (ok.length) await albumUpload(ok); }); return; }
  if (t.id === 'lf-file') { const f = t.files?.[0]; t.value = ''; if (f && S.cap.assets) act0(async () => { await conferirArquivo(f, 'comprovante'); const up = await S.cap.assets.upload(f, { type: f.type === 'application/pdf' ? 'application/pdf' : (f.type || 'image/jpeg') }); S.lf = { ...(S.lf || { id: null, data: val('lf-data'), tipo: val('lf-tipo'), categoria: val('lf-cat'), descricao: val('lf-desc'), valor: val('lf-valor'), comprovantePublico: !!val('lf-pub') }), comprovante: up.id }; renderAdm(); toast('Comprovante anexado. Salve o lançamento para concluir.'); }); return; }
  if (t.id === 'es-file') { const f = t.files?.[0]; t.value = ''; if (f) act0(async () => { await conferirArquivo(f, 'estatuto'); await esPdf(f); }); return; }
  if (t.dataset.chg === 'saldo-y') { S.saldoY = t.value; S.editing = false; renderAdm(); return; }
  if (t.dataset.chg === 'cl-add-m') { if (t.value && S.cl) { S.cl.diretoria[+t.dataset.i].membros.push({ pid: t.value, nome: lp(t.value) }); S.editing = true; renderAdm(); } return; }
  if (t.dataset.pf && S.pf) { S.pf[t.dataset.pf] = t.value; return; }
  if (t.dataset.form !== undefined) S.editing = true;
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') { if ($('#lightbox')) closeLightbox(); else closeModal(); return; }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('tr[data-act]')) { ev.preventDefault(); ev.target.click(); }
});
document.addEventListener('dragover', (ev) => { const d = ev.target.closest && ev.target.closest('#drop'); if (d) { ev.preventDefault(); d.classList.add('over'); } });
document.addEventListener('dragleave', (ev) => { const d = ev.target.closest && ev.target.closest('#drop'); if (d) d.classList.remove('over'); });
document.addEventListener('drop', (ev) => { const d = ev.target.closest && ev.target.closest('#drop'); if (d) { ev.preventDefault(); d.classList.remove('over'); if (ev.dataTransfer?.files?.length) lerSumula(ev.dataTransfer.files); } });
document.addEventListener('error', (ev) => {
  const t = ev.target; if (!t || t.tagName !== 'IMG') return;
  if (t.dataset.thumb && t.getAttribute('src') !== t.dataset.thumb) { t.src = t.dataset.thumb; return; }
  if (t.hasAttribute('data-fallback')) { const box = t.closest('.thumb, .imgthumb') || t; const s = document.createElement('span'); s.className = 'note'; s.textContent = 'Imagem indisponível nesta visualização.'; box.replaceWith(s); }
}, true);
const tip = document.createElement('div'); tip.id = 'tip'; tip.hidden = true; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip);
function showTip(el, x, y) { tip.textContent = el.getAttribute('data-tip'); tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x + 12)) + 'px'; tip.style.top = Math.max(8, y - r.height - 12) + 'px'; }
document.addEventListener('pointermove', (ev) => { const el = ev.target.closest && ev.target.closest('[data-tip]'); if (el) showTip(el, ev.clientX, ev.clientY); else tip.hidden = true; });
document.addEventListener('pointerdown', (ev) => { const el = ev.target.closest && ev.target.closest('[data-tip]'); if (el && ev.pointerType !== 'mouse') showTip(el, ev.clientX, ev.clientY); });
window.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
window.addEventListener('hashchange', () => { const h = (location.hash || '').slice(1); if (h && h !== S.route && ROUTES.some((r) => r.id === h)) go(h); });

/* ---------- início ---------- */
function boot() {
  S.filter = defaultFilter(S.snap);
  const h = (location.hash || '').slice(1); if (ROUTES.some((r) => r.id === h)) S.route = h;
  const after = sess.get('sfc_after');
  if (after) { sess.del('sfc_after'); if (after.route) S.route = after.route; if (after.tab) S.adm.tab = after.tab; if (after.view) S.view = after.view; }
  if (SITE) siteBoot();
  renderAll();
  if (after && after.msg) setTimeout(() => toast(after.msg), 400);
  if (!SITE) bootCaps();
  if (location.protocol === 'file:') window.__sfc = { srSortear, srRegras, srPerfil, srParseLista, srTotais, srDiff, srViolacoes, srTexto, srImagem, srExecutar, S, V, buildSnapshotFromLive, computeStats, rankList, pixPayload, conferirArquivo, parseEstatutoTexto, fuzzyMatch, draftFromAI, edIssues, go, renderAll };
}
boot();
})();
