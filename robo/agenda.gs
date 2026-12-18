/*
  Robô da agenda do "Meu Hub de Projetos" (Google Apps Script).

  O que faz: lê as agendas cadastradas no painel (Configurações → Agendas conectadas) e grava os compromissos
  dos próximos meses em hub/config/eventos, no Firestore do painel. Só grava o que mudou.
    - Agenda do Google (sua ou compartilhada com você, como a da Amanda): lida direto, e o Google avisa o robô
      na hora em que um compromisso é criado, mudado ou apagado. Leva poucos segundos para aparecer no painel.
    - Link ICS (Hotmail/Outlook, Airbnb e outros): lido a cada 5 minutos. O próprio Hotmail e o Airbnb
      podem demorar para atualizar o link do lado deles.
  As reservas diretas da Beach House não passam por aqui: a página da Beach House grava direto no banco do painel.

  Instalação (uma vez, e de novo depois de cada atualização deste arquivo): no projeto em script.google.com da conta
  Google dona do Firebase, cole este arquivo e o appsscript.json, rode a função instalar() e toque em Permitir.
  Nenhum link de agenda fica neste arquivo: eles ficam no banco do painel, que só os donos leem.
*/
var PROJETO = 'meu-hub-c5f0d';
var FUSO = 'America/Maceio';
var DIAS_ANTES = 7, DIAS_DEPOIS = 120, MAX_POR_FONTE = 400, MINUTOS = 5;
var DOCS = 'projects/' + PROJETO + '/databases/(default)/documents';
var API = 'https://firestore.googleapis.com/v1/' + DOCS;
var EMAIL_OU_ID = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

/* ---------- comandos ---------- */
function instalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sincronizar') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sincronizar').timeBased().everyMinutes(MINUTOS).create();
  var r = sincronizar(true);
  Logger.log(JSON.stringify(r));
  return r;
}
function desinstalar() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sincronizar' || t.getHandlerFunction() === 'aoMudarAgenda') ScriptApp.deleteTrigger(t);
  });
}
/* Gatilho do Google: chamado na hora em que algo muda numa agenda do Google conectada. */
function aoMudarAgenda(e) {
  var cal = String((e && e.calendarId) || '');
  return sincronizar(false, function (f) { return f.dados.tipo === 'google' && String(f.dados.calendario || '').toLowerCase() === cal.toLowerCase(); });
}
function sincronizar(forcar, filtro) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(filtro ? 20000 : 5000)) return { ocupado: true };
  var props = PropertiesService.getScriptProperties();
  var agora = Date.now(), ini = agora - DIAS_ANTES * 864e5, fim = agora + DIAS_DEPOIS * 864e5;
  var res = { fontes: 0, eventos: 0, gravados: 0, erros: [] };
  try {
    if (forcar === true) props.getKeys().forEach(function (k) { if (/^dig_/.test(k)) props.deleteProperty(k); });
    var todas = listarDocs('hub/config/fontes'), ids = [];
    todas.forEach(function (f) { if (f.dados.ativo !== false && (f.dados.url || f.dados.calendario)) ids.push(f.id); });
    var fontes = filtro ? todas.filter(filtro) : todas;
    fontes.forEach(function (f) {
      var d = f.dados;
      if (d.ativo === false || (!d.url && !d.calendario)) return;
      res.fontes++;
      var st = { sync: agora, erro: '', total: 0 };
      try {
        var evs = d.tipo === 'google' ? eventosDoGoogle(d, ini, fim) : eventosDaFonte(baixar(d.url), d, ini, fim);
        st.total = evs.length; res.eventos += evs.length;
        var dig = resumo(JSON.stringify(evs));
        if (props.getProperty('dig_' + f.id) !== dig) {
          res.gravados += aplicar(f.id, evs);
          props.setProperty('dig_' + f.id, dig);
        }
      } catch (e) {
        st.erro = String((e && e.message) || e).slice(0, 180);
        res.erros.push((d.nome || f.id) + ': ' + st.erro);
      }
      try { atualizar('hub/config/fontes/' + f.id, st, true); } catch (_) { }
    });
    if (!filtro) {
      var chave = ids.slice().sort().join(',');
      if (props.getProperty('fontes') !== chave) {
        res.gravados += limparOrfaos(ids);
        props.getKeys().forEach(function (k) { if (/^dig_/.test(k) && ids.indexOf(k.slice(4)) < 0) props.deleteProperty(k); });
        props.setProperty('fontes', chave);
      }
      res.gatilhos = garantirGatilhos(todas);
      atualizar('hub/config/sistema/robo', { ultima: agora, intervalo: MINUTOS, eventos: res.eventos, fontes: res.fontes, erro: res.erros.join(' | ').slice(0, 300) }, false);
    }
  } finally {
    lock.releaseLock();
  }
  return res;
}

/* ---------- agendas do Google (lidas direto, aviso na hora) ---------- */
/* Um gatilho "agenda mudou" por agenda do Google conectada; tira os das agendas desconectadas. */
function garantirGatilhos(fontes) {
  var queridas = {};
  fontes.forEach(function (f) {
    var c = String(f.dados.calendario || '').toLowerCase();
    if (f.dados.tipo === 'google' && f.dados.ativo !== false && EMAIL_OU_ID.test(c)) queridas[c] = true;
  });
  var existentes = {};
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() !== 'aoMudarAgenda') return;
    var c = String(t.getTriggerSourceId() || '').toLowerCase();
    if (!queridas[c] || existentes[c]) ScriptApp.deleteTrigger(t); else existentes[c] = true;
  });
  var criados = 0;
  Object.keys(queridas).forEach(function (c) {
    if (existentes[c]) return;
    try { ScriptApp.newTrigger('aoMudarAgenda').forUserCalendar(c).onEventUpdated().create(); criados++; } catch (_) { /* agenda ainda não compartilhada: tenta de novo na próxima volta */ }
  });
  return criados;
}
function eventosDoGoogle(fonte, ini, fim) {
  var id = String(fonte.calendario || '').trim();
  if (!EMAIL_OU_ID.test(id)) throw new Error('Endereço da agenda do Google inválido.');
  var cal = CalendarApp.getCalendarById(id);
  if (!cal) throw new Error('Não consigo ver esta agenda. Se for de outra pessoa, ela precisa compartilhá-la com o Gmail dono do painel ("Ver todos os detalhes do evento").');
  var fusoCal = cal.getTimeZone() || FUSO, saida = [];
  cal.getEvents(new Date(ini), new Date(fim)).forEach(function (ev) {
    try { if (ev.getMyStatus && ev.getMyStatus() === CalendarApp.GuestStatus.NO) return; } catch (_) { }
    var diaInteiro = ev.isAllDayEvent(), a, b;
    var item = { titulo: String(ev.getTitle() || '(sem título)').slice(0, 120), diaInteiro: diaInteiro, tipo: '', link: '', quem: String(fonte.quem || '') };
    if (diaInteiro) {
      var di = ev.getAllDayStartDate(), df = ev.getAllDayEndDate();
      a = di.getTime(); b = df.getTime();
      item.dia = Utilities.formatDate(di, fusoCal, 'yyyy-MM-dd');
      item.ate = Utilities.formatDate(new Date(Math.max(a, b - 864e5)), fusoCal, 'yyyy-MM-dd');
      item.hora = '';
    } else {
      a = ev.getStartTime().getTime(); b = ev.getEndTime().getTime();
      item.dia = diaLocal(a); item.ate = diaLocal(Math.max(a, b - 1)); item.hora = horaLocal(a);
    }
    item.inicio = a; item.fim = b;
    item.k = ev.getId() + '|' + a;
    saida.push(item);
  });
  saida.sort(function (x, y) { return x.inicio - y.inicio || (x.titulo < y.titulo ? -1 : 1); });
  return saida.slice(0, MAX_POR_FONTE);
}

/* ---------- agendas (ICS) ---------- */
function baixar(url) {
  url = String(url || '').trim().replace(/^webcal:\/\//i, 'https://');
  if (!/^https:\/\//i.test(url)) throw new Error('O link precisa começar com https://');
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'Accept': 'text/calendar, */*' } });
  var c = r.getResponseCode();
  if (c === 404 || c === 410) throw new Error('O link da agenda não existe mais (' + c + '). Gere um link novo.');
  if (c >= 300) throw new Error('A agenda respondeu com erro ' + c + '.');
  var t = r.getContentText('UTF-8');
  if (!/BEGIN:VCALENDAR/i.test(t)) throw new Error('O link não devolveu uma agenda no formato ICS.');
  return t;
}

var WIN = {
  'E. South America Standard Time': 'America/Sao_Paulo', 'SA Eastern Standard Time': 'America/Fortaleza',
  'Bahia Standard Time': 'America/Bahia', 'Tocantins Standard Time': 'America/Araguaina',
  'Central Brazilian Standard Time': 'America/Cuiaba', 'SA Western Standard Time': 'America/Manaus',
  'SA Pacific Standard Time': 'America/Bogota', 'Argentina Standard Time': 'America/Argentina/Buenos_Aires',
  'Pacific SA Standard Time': 'America/Santiago', 'Montevideo Standard Time': 'America/Montevideo',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles',
  'GMT Standard Time': 'Europe/London', 'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris', 'Central Europe Standard Time': 'Europe/Budapest',
  'GTB Standard Time': 'Europe/Athens', 'Tokyo Standard Time': 'Asia/Tokyo',
  'UTC': 'UTC', 'Coordinated Universal Time': 'UTC', 'Greenwich Standard Time': 'Atlantic/Reykjavik'
};

function linhasIcs(txt) {
  return String(txt).replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
}
function lerProp(l) {
  var i = 0, q = false;
  for (; i < l.length; i++) { var ch = l.charAt(i); if (ch === '"') q = !q; else if (ch === ':' && !q) break; }
  var head = l.slice(0, i), val = l.slice(i + 1), parts = head.split(';'), params = {};
  for (var j = 1; j < parts.length; j++) { var k = parts[j].indexOf('='); if (k > 0) params[parts[j].slice(0, k).toUpperCase()] = parts[j].slice(k + 1).replace(/^"|"$/g, ''); }
  return { nome: parts[0].toUpperCase(), params: params, val: val };
}
function desescapar(s) { return String(s || '').replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim(); }

function lerIcs(txt) {
  var evs = [], fixos = {}, pilha = [], ev = null, tz = null, sub = null;
  linhasIcs(txt).forEach(function (l) {
    if (!l) return;
    var p = lerProp(l);
    if (p.nome === 'BEGIN') {
      var v = p.val.toUpperCase(); pilha.push(v);
      if (v === 'VEVENT' && pilha.length === 2) ev = { exdates: [] };
      if (v === 'VTIMEZONE') tz = { id: '', std: null, dst: null };
      if (tz && (v === 'STANDARD' || v === 'DAYLIGHT')) sub = v;
      return;
    }
    if (p.nome === 'END') {
      var e = pilha.pop();
      if (e === 'VEVENT' && ev) { evs.push(ev); ev = null; }
      if (e === 'VTIMEZONE' && tz) { if (tz.id && tz.std != null) fixos[tz.id] = tz.std; tz = null; }
      if (e === 'STANDARD' || e === 'DAYLIGHT') sub = null;
      return;
    }
    var topo = pilha[pilha.length - 1];
    if (tz && sub && p.nome === 'TZOFFSETTO') { var m = p.val.match(/^([+-])(\d\d)(\d\d)/); if (m) { var o = (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]); if (sub === 'STANDARD') tz.std = o; else tz.dst = o; } return; }
    if (tz && topo === 'VTIMEZONE' && p.nome === 'TZID') { tz.id = p.val; return; }
    if (!ev || topo !== 'VEVENT') return;
    switch (p.nome) {
      case 'UID': ev.uid = p.val; break;
      case 'SUMMARY': ev.titulo = desescapar(p.val); break;
      case 'DESCRIPTION': ev.desc = desescapar(p.val); break;
      case 'STATUS': ev.status = p.val.toUpperCase(); break;
      case 'DTSTART': ev.ini = p; break;
      case 'DTEND': ev.fim = p; break;
      case 'DURATION': ev.dur = p.val; break;
      case 'RRULE': ev.rrule = p.val; break;
      case 'EXDATE': ev.exdates.push(p); break;
      case 'RECURRENCE-ID': ev.recId = p; break;
    }
  });
  return { eventos: evs, fixos: fixos };
}

/* fuso: { iana } ou { fixo: minutos } */
function resolverFuso(tzid, fixos) {
  var id = String(tzid || '').replace(/^\/+/, '').trim();
  if (!id) return { iana: FUSO };
  if (WIN[id]) return { iana: WIN[id] };
  if (/^[A-Za-z]+\/[A-Za-z_\/+-]+$/.test(id) || id === 'UTC') return { iana: id };
  if (fixos && fixos[id] != null) return { fixo: fixos[id] };
  return { iana: FUSO };
}
function deslocamento(fuso, ms) {
  if (fuso.fixo != null) return fuso.fixo;
  var z = Utilities.formatDate(new Date(ms), fuso.iana, 'Z');
  var m = String(z).match(/^([+-])(\d\d):?(\d\d)$/);
  return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : 0;
}
function paraUtc(y, mo, d, h, mi, s, fuso) {
  var g = Date.UTC(y, mo - 1, d, h, mi, s);
  var o = deslocamento(fuso, g), t = g - o * 60000, o2 = deslocamento(fuso, t);
  return o2 !== o ? g - o2 * 60000 : t;
}
var LOCAL = { iana: FUSO };
function diaLocal(ms) { return Utilities.formatDate(new Date(ms), FUSO, 'yyyy-MM-dd'); }
function horaLocal(ms) { return Utilities.formatDate(new Date(ms), FUSO, 'HH:mm'); }
function isoDia(dm) { var D = new Date(dm); return D.getUTCFullYear() + '-' + ('0' + (D.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + D.getUTCDate()).slice(-2); }

/* valor de data do ICS → { dia: true, dm } ou { dia: false, ms, y, mo, d, h, mi, s, fuso } */
function lerData(p, fixos) {
  if (!p) return null;
  var v = String(p.val).trim();
  var m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m || (p.params && p.params.VALUE === 'DATE')) {
    m = m || v.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    return { dia: true, dm: Date.UTC(+m[1], +m[2] - 1, +m[3]) };
  }
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) return null;
  var y = +m[1], mo = +m[2], d = +m[3], h = +m[4], mi = +m[5], s = +(m[6] || 0);
  var fuso = m[7] ? { iana: 'UTC' } : resolverFuso(p.params && p.params.TZID, fixos);
  return { dia: false, y: y, mo: mo, d: d, h: h, mi: mi, s: s, fuso: fuso, ms: m[7] ? Date.UTC(y, mo - 1, d, h, mi, s) : paraUtc(y, mo, d, h, mi, s, fuso) };
}
function lerDuracao(v) {
  var m = String(v || '').match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  var ms = ((+m[2] || 0) * 7 * 864e5) + ((+m[3] || 0) * 864e5) + ((+m[4] || 0) * 36e5) + ((+m[5] || 0) * 6e4) + ((+m[6] || 0) * 1e3);
  return m[1] === '-' ? -ms : ms;
}

/* ---------- recorrência (RRULE) ---------- */
var DOW = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
function diasNoMes(y, mo) { return new Date(Date.UTC(y, mo, 0)).getUTCDate(); }
function nEsimo(y, mo, w, n) {
  var dim = diasNoMes(y, mo), list = [];
  for (var d = 1; d <= dim; d++) if (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() === w) list.push(d);
  if (!n) return list;
  var x = n > 0 ? list[n - 1] : list[list.length + n];
  return x ? [x] : [];
}
function lerRegra(s) {
  var r = {};
  String(s || '').split(';').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) r[kv.slice(0, i).toUpperCase()] = kv.slice(i + 1); });
  var lista = function (k) { return (r[k] || '').split(',').filter(String); };
  r.iv = Math.max(1, parseInt(r.INTERVAL, 10) || 1);
  r.count = r.COUNT ? parseInt(r.COUNT, 10) : Infinity;
  r.byday = lista('BYDAY').map(function (x) { var m = x.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/); return m ? { n: m[1] ? +m[1] : 0, w: DOW[m[2]] } : null; }).filter(Boolean);
  r.bymd = lista('BYMONTHDAY').map(Number).filter(function (n) { return n; });
  r.bymo = lista('BYMONTH').map(Number).filter(function (n) { return n >= 1 && n <= 12; });
  r.setpos = lista('BYSETPOS').map(Number).filter(function (n) { return n; });
  r.wkst = DOW[r.WKST] != null ? DOW[r.WKST] : 1;
  return r;
}
/* datas (dm, meia-noite UTC) das ocorrências, em ordem, até passar de limite */
function datasDaRegra(dm0, regra, limite, ateMs, inicioDe) {
  var r = lerRegra(regra), out = [], n = 0, s0 = new Date(dm0);
  var y0 = s0.getUTCFullYear(), mo0 = s0.getUTCMonth() + 1, d0 = s0.getUTCDate(), w0 = s0.getUTCDay();
  var fim = false;
  function emitir(lista) {
    lista.sort(function (a, b) { return a - b; });
    if (r.setpos.length) { var sel = []; r.setpos.forEach(function (p) { var x = p > 0 ? lista[p - 1] : lista[lista.length + p]; if (x != null && sel.indexOf(x) < 0) sel.push(x); }); lista = sel.sort(function (a, b) { return a - b; }); }
    for (var i = 0; i < lista.length; i++) {
      var dm = lista[i];
      if (dm < dm0) continue;
      if (n >= r.count || inicioDe(dm) > ateMs) { fim = true; return; }
      n++; out.push(dm);
      if (dm > limite) { fim = true; return; }
    }
  }
  var k0 = 0, freq = String(r.FREQ || '').toUpperCase(), MAX = 3000;
  if (r.count === Infinity) {
    var salto = { DAILY: 864e5 * r.iv, WEEKLY: 7 * 864e5 * r.iv }[freq];
    if (salto) k0 = Math.max(0, Math.floor((limite - 400 * 864e5 - dm0) / salto) - 1);
    if (freq === 'MONTHLY') k0 = Math.max(0, Math.floor(((limite - dm0) / (30.44 * 864e5) - 14) / r.iv));
    if (freq === 'YEARLY') k0 = Math.max(0, Math.floor(((limite - dm0) / (365.25 * 864e5) - 2) / r.iv));
  }
  for (var k = k0; k < k0 + MAX && !fim; k++) {
    if (freq === 'DAILY') {
      var dm = dm0 + k * r.iv * 864e5, D = new Date(dm);
      if (r.byday.length && !r.byday.some(function (b) { return b.w === D.getUTCDay(); })) continue;
      if (r.bymo.length && r.bymo.indexOf(D.getUTCMonth() + 1) < 0) continue;
      if (r.bymd.length && r.bymd.indexOf(D.getUTCDate()) < 0) continue;
      emitir([dm]);
    } else if (freq === 'WEEKLY') {
      var ws = dm0 - ((w0 - r.wkst + 7) % 7) * 864e5 + k * r.iv * 7 * 864e5;
      var dias = (r.byday.length ? r.byday.map(function (b) { return b.w; }) : [w0]).map(function (w) { return ws + ((w - r.wkst + 7) % 7) * 864e5; });
      emitir(dias);
    } else if (freq === 'MONTHLY') {
      var tm = (mo0 - 1) + k * r.iv, y = y0 + Math.floor(tm / 12), mo = (tm % 12) + 1, dim = diasNoMes(y, mo), ds = [];
      if (r.bymd.length) ds = r.bymd.map(function (d) { return d < 0 ? dim + d + 1 : d; });
      else if (r.byday.length) r.byday.forEach(function (b) { ds = ds.concat(nEsimo(y, mo, b.w, b.n)); });
      else ds = [d0];
      emitir(ds.filter(function (d) { return d >= 1 && d <= dim; }).map(function (d) { return Date.UTC(y, mo - 1, d); }));
    } else if (freq === 'YEARLY') {
      var yy = y0 + k * r.iv, meses = r.bymo.length ? r.bymo : [mo0], lst = [];
      meses.forEach(function (m) {
        var dim2 = diasNoMes(yy, m), ds2 = [];
        if (r.bymd.length) ds2 = r.bymd.map(function (d) { return d < 0 ? dim2 + d + 1 : d; });
        else if (r.byday.length) r.byday.forEach(function (b) { ds2 = ds2.concat(nEsimo(yy, m, b.w, b.n)); });
        else ds2 = [d0];
        ds2.filter(function (d) { return d >= 1 && d <= dim2; }).forEach(function (d) { lst.push(Date.UTC(yy, m - 1, d)); });
      });
      emitir(lst);
    } else {
      emitir([dm0]); fim = true;
    }
  }
  return out;
}

/* ---------- compromissos de uma agenda ---------- */
function eventosDaFonte(txt, fonte, ini, fim) {
  var ics = lerIcs(txt), url = String(fonte.url || '');
  var reserva = fonte.quem === 'beach' || /airbnb\.|booking\.com|vrbo\.|homeaway\./i.test(url);
  var nomeReserva = /airbnb\./i.test(url) ? 'Reserva Airbnb' : /booking\.com/i.test(url) ? 'Reserva Booking' : 'Reserva';
  var trocados = {}, saida = [];
  ics.eventos.forEach(function (e) { if (e.recId && e.uid) { var r = lerData(e.recId, ics.fixos); if (r) trocados[e.uid + '|' + (r.dia ? 'd' + r.dm : r.ms)] = true; } });
  ics.eventos.forEach(function (e) {
    if (e.status === 'CANCELLED') return;
    var titulo = String(e.titulo || '').trim();
    if (reserva) {
      if (/not available|indispon|bloquead|blocked|closed/i.test(titulo)) return;
      if (!titulo || /^reserved$/i.test(titulo) || /^reservado$/i.test(titulo)) titulo = nomeReserva;
    }
    var st = lerData(e.ini, ics.fixos); if (!st) return;
    var en = lerData(e.fim, ics.fixos), dur;
    if (st.dia) dur = en && en.dia ? Math.max(864e5, en.dm - st.dm) : (lerDuracao(e.dur) || 864e5);
    else dur = en && !en.dia ? Math.max(0, en.ms - st.ms) : (lerDuracao(e.dur) || 0);
    var ex = {};
    e.exdates.forEach(function (p) {
      String(p.val).split(',').forEach(function (v) { var x = lerData({ val: v, params: p.params }, ics.fixos); if (x) ex[x.dia ? 'd' + x.dm : x.ms] = true; });
    });
    var link = '';
    var lm = String(e.desc || '').match(/https:\/\/www\.airbnb\.[a-z.]+\/hosting\/reservations\/details\/[A-Za-z0-9]+/);
    if (lm) link = lm[0];
    function inicioDe(dm) {
      if (st.dia) return paraUtc(new Date(dm).getUTCFullYear(), new Date(dm).getUTCMonth() + 1, new Date(dm).getUTCDate(), 0, 0, 0, LOCAL);
      var D = new Date(dm);
      return paraUtc(D.getUTCFullYear(), D.getUTCMonth() + 1, D.getUTCDate(), st.h, st.mi, st.s, st.fuso);
    }
    var datas;
    if (e.rrule && !e.recId) {
      var dm0 = st.dia ? st.dm : Date.UTC(st.y, st.mo - 1, st.d);
      var r = lerRegra(e.rrule), ate = Infinity;
      if (r.UNTIL) { var u = lerData({ val: r.UNTIL, params: {} }, ics.fixos); if (u) ate = u.dia ? paraUtc(new Date(u.dm).getUTCFullYear(), new Date(u.dm).getUTCMonth() + 1, new Date(u.dm).getUTCDate(), 23, 59, 59, LOCAL) : u.ms; }
      datas = datasDaRegra(dm0, e.rrule, fim + 864e5, ate, inicioDe);
    } else {
      datas = [st.dia ? st.dm : null];
    }
    datas.forEach(function (dm) {
      var a, b, chaveOrig;
      if (st.dia) { a = inicioDe(dm); b = a + dur; chaveOrig = 'd' + dm; }
      else { a = dm == null ? st.ms : inicioDe(dm); b = a + dur; chaveOrig = a; }
      if (e.rrule && !e.recId) {
        if (ex[chaveOrig]) return;
        if (e.uid && trocados[e.uid + '|' + chaveOrig]) return;
      }
      if (b < ini || a > fim) return;
      var item = { titulo: (titulo || '(sem título)').slice(0, 120), inicio: a, fim: b, diaInteiro: !!st.dia, tipo: reserva ? 'reserva' : '', link: link, quem: String(fonte.quem || '') };
      if (st.dia) {
        var dmFim = dm + dur;
        item.dia = isoDia(dm);
        item.ate = reserva ? isoDia(dmFim) : isoDia(Math.max(dm, dmFim - 864e5));
        item.hora = '';
      } else {
        item.dia = diaLocal(a);
        item.ate = diaLocal(Math.max(a, b - 1));
        item.hora = horaLocal(a);
      }
      var rid = e.recId ? lerData(e.recId, ics.fixos) : null;
      item.k = (e.uid || resumo(titulo + a)) + '|' + (rid ? (rid.dia ? 'd' + rid.dm : rid.ms) : chaveOrig);
      saida.push(item);
    });
  });
  saida.sort(function (x, y) { return x.inicio - y.inicio || (x.titulo < y.titulo ? -1 : 1); });
  var vistos = {};
  saida = saida.filter(function (x) { if (vistos[x.k]) return false; vistos[x.k] = true; return true; });
  return saida.slice(0, MAX_POR_FONTE);
}

/* ---------- Firestore (REST) ---------- */
function pedir(metodo, url, corpo) {
  var op = { method: metodo, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Goog-User-Project': PROJETO } };
  if (corpo) { op.contentType = 'application/json'; op.payload = JSON.stringify(corpo); }
  var r = UrlFetchApp.fetch(url, op), c = r.getResponseCode(), t = r.getContentText();
  if (c >= 300) { var e = new Error('Firestore ' + c + ': ' + t.slice(0, 300)); e.codigo = c; throw e; }
  return t ? JSON.parse(t) : {};
}
function valor(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  return { stringValue: String(v) };
}
function campos(o) { var f = {}; Object.keys(o).forEach(function (k) { f[k] = valor(o[k]); }); return f; }
function ler(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) { var o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = ler(f[k]); }); return o; }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(ler);
  return null;
}
function doc(d) { var o = {}, f = d.fields || {}; Object.keys(f).forEach(function (k) { o[k] = ler(f[k]); }); return { id: d.name.split('/').pop(), nome: d.name, dados: o }; }
function listarDocs(caminho) {
  var out = [], token = '';
  do {
    var j = pedir('get', API + '/' + caminho + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''));
    (j.documents || []).forEach(function (d) { out.push(doc(d)); });
    token = j.nextPageToken || '';
  } while (token);
  return out;
}
function consultarEventos(onde, camposSel) {
  var q = { structuredQuery: { from: [{ collectionId: 'eventos' }], select: { fields: camposSel.map(function (c) { return { fieldPath: c }; }) } } };
  if (onde) q.structuredQuery.where = { fieldFilter: { field: { fieldPath: onde[0] }, op: 'EQUAL', value: valor(onde[1]) } };
  var j = pedir('post', API + '/hub/config:runQuery', q);
  return (Array.isArray(j) ? j : []).filter(function (x) { return x.document; }).map(function (x) { return doc(x.document); });
}
function gravar(writes) {
  for (var i = 0; i < writes.length; i += 400) pedir('post', 'https://firestore.googleapis.com/v1/' + DOCS + ':commit', { writes: writes.slice(i, i + 400) });
  return writes.length;
}
function atualizar(caminho, obj, soSeExiste) {
  var mask = Object.keys(obj).map(function (k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&');
  try { pedir('patch', API + '/' + caminho + '?' + mask + (soSeExiste ? '&currentDocument.exists=true' : ''), { fields: campos(obj) }); }
  catch (e) { if (!(soSeExiste && (e.codigo === 404 || e.codigo === 400 || e.codigo === 412))) throw e; }
}
function aplicar(fonteId, evs) {
  var atuais = {};
  consultarEventos(['fonte', fonteId], ['h']).forEach(function (d) { atuais[d.id] = d.dados.h || ''; });
  var writes = [], novos = {};
  evs.forEach(function (ev) {
    var id = fonteId + '_' + resumo(ev.k).slice(0, 24), dados = {};
    Object.keys(ev).forEach(function (k) { if (k !== 'k') dados[k] = ev[k]; });
    dados.fonte = fonteId;
    dados.h = resumo(JSON.stringify(dados));
    novos[id] = true;
    if (atuais[id] !== dados.h) { dados.atualizado = Date.now(); writes.push({ update: { name: DOCS + '/hub/config/eventos/' + id, fields: campos(dados) } }); }
  });
  Object.keys(atuais).forEach(function (id) { if (!novos[id]) writes.push({ delete: DOCS + '/hub/config/eventos/' + id }); });
  return gravar(writes);
}
function limparOrfaos(ids) {
  var writes = [];
  consultarEventos(null, ['fonte']).forEach(function (d) { if (ids.indexOf(d.dados.fonte) < 0) writes.push({ delete: d.nome }); });
  return gravar(writes);
}
function resumo(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
