/*
 * UTILITÁRIOS — Calculadoras Trabalhistas
 * Arredondamento monetário, formatação no padrão brasileiro, leitura de números
 * digitados ("1.234,56"), horas e competências (mês/ano).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DPUtil = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Arredonda a centavos, meio para cima (inclusive em negativos, pelo valor absoluto). */
  function r2(x) {
    if (!isFinite(x)) return 0;
    var s = x < 0 ? -1 : 1;
    return s * Math.round(Math.abs(x) * 100 + 1e-7) / 100;
  }
  function r4(x) { return isFinite(x) ? Math.round(x * 10000 + 1e-9) / 10000 : 0; }

  var fmtMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  function brl(x) { return fmtMoeda.format(r2(x || 0)).replace(/ /g, ' '); }
  function num(x, casas) {
    casas = casas == null ? 2 : casas;
    return Number(x || 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  }
  function numFlex(x, max) {
    return Number(x || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: max == null ? 4 : max });
  }
  function pct(x, casas) {
    var v = (x || 0) * 100;
    var c = casas == null ? (Math.abs(v - Math.round(v)) < 1e-9 ? 0 : 2) : casas;
    return v.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: Math.max(c, 4) }) + '%';
  }

  /**
   * Lê número digitado no padrão brasileiro ou internacional.
   * "1.234,56" → 1234.56 · "1234,5" → 1234.5 · "1234.56" → 1234.56 · "R$ 2.000" → 2000
   * Retorna NaN se não for número; null se vazio.
   */
  function lerNumero(v) {
    if (typeof v === 'number') return v;
    if (v == null) return null;
    var s = String(v).replace(/R\$|%|\s| /g, '').trim();
    if (!s) return null;
    var neg = /^-/.test(s); s = s.replace(/^-/, '');
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    else if (/^\d{1,3}\.\d{3}$/.test(s)) s = s.replace('.', ''); // "2.000" = dois mil
    if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return NaN;
    var n = parseFloat(s);
    return neg ? -n : n;
  }

  /** "22:00" → 1320 minutos; null se inválido. */
  function horaParaMin(h) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(String(h || '').trim());
    if (!m) return null;
    var hh = +m[1], mm = +m[2];
    if (hh > 24 || mm > 59 || (hh === 24 && mm > 0)) return null;
    return hh * 60 + mm;
  }
  function minParaHora(min) {
    min = ((Math.round(min) % 1440) + 1440) % 1440;
    return pad(Math.floor(min / 60)) + ':' + pad(min % 60);
  }
  /** Horas decimais → "07h30" (arredondado ao minuto). */
  function hhmm(horas) {
    var tot = Math.round((horas || 0) * 60);
    var neg = tot < 0; tot = Math.abs(tot);
    return (neg ? '-' : '') + pad(Math.floor(tot / 60)) + 'h' + pad(tot % 60);
  }
  /** Lê horas: "7,5" / "7.5" → 7.5 · "07:30" ou "7h30" → 7.5 */
  function lerHoras(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).trim().toLowerCase();
    if (!s) return null;
    var m = /^(\d+)\s*[:h]\s*(\d{1,2})?\s*(min)?$/.exec(s);
    if (m) { var mm = m[2] ? +m[2] : 0; if (mm > 59) return NaN; return +m[1] + mm / 60; }
    return lerNumero(s);
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- competência (AAAA-MM) ---------- */
  var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  function lerComp(c) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(c || ''));
    if (!m) return null;
    var a = +m[1], mes = +m[2];
    if (mes < 1 || mes > 12 || a < 1990 || a > 2100) return null;
    return { ano: a, mes: mes };
  }
  function compBR(c) { var p = lerComp(c); return p ? pad(p.mes) + '/' + p.ano : String(c || ''); }
  function compExtenso(c) { var p = lerComp(c); return p ? MESES[p.mes - 1] + ' de ' + p.ano : String(c || ''); }
  function compAtual(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  /** Compara competências "AAAA-MM" (strings comparáveis). */
  function compCmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /** "2026-12-16" → "16/12/2026"; deslocamento opcional em dias. */
  function dataISOparaBR(iso, desloc) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!m) return String(iso || '');
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + (desloc || 0)));
    return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clonar(o) { return JSON.parse(JSON.stringify(o)); }
  function dataHora(d) {
    d = d || new Date();
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  return {
    r2: r2, r4: r4, brl: brl, num: num, numFlex: numFlex, pct: pct, lerNumero: lerNumero,
    horaParaMin: horaParaMin, minParaHora: minParaHora, hhmm: hhmm, lerHoras: lerHoras, pad: pad,
    MESES: MESES, lerComp: lerComp, compBR: compBR, compExtenso: compExtenso, compAtual: compAtual, compCmp: compCmp,
    esc: esc, clonar: clonar, dataHora: dataHora, dataISOparaBR: dataISOparaBR
  };
});
