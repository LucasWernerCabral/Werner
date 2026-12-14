/*
 * CALENDÁRIO DA COMPETÊNCIA — dias de trabalho, repousos e feriados nacionais,
 * usados no reflexo de adicional noturno e horas extras sobre o DSR
 * (Lei 605/1949). Considera a troca da escala 6x1 pela 5x2 da EC 141/2026:
 * no modo automático, até 15/12/2026 o repouso é o domingo; a partir de
 * 16/12/2026, sábado e domingo (data configurável nos parâmetros).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else root.DPCal = factory(root.DPUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  var SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  var ESCALAS = {
    auto: 'Automática pela EC 141/2026',
    '6x1': '6x1 – repouso no domingo',
    '5x2': '5x2 – repouso no sábado e no domingo',
    personalizada: 'Personalizada – escolher os dias de repouso'
  };

  /** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
  function pascoa(ano) {
    var a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
    var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Date.UTC(ano, mes - 1, dia));
  }

  /** Feriados nacionais do ano (Lei 662/1949, Lei 6.802/1980, Lei 14.759/2023 e Sexta-feira da Paixão). */
  function feriadosNacionais(ano) {
    var fixos = [
      [1, 1, 'Confraternização Universal'], [4, 21, 'Tiradentes'], [5, 1, 'Dia do Trabalho'],
      [9, 7, 'Independência do Brasil'], [10, 12, 'Nossa Senhora Aparecida'], [11, 2, 'Finados'],
      [11, 15, 'Proclamação da República'], [11, 20, 'Dia Nacional de Zumbi e da Consciência Negra'], [12, 25, 'Natal']
    ].filter(function (f) { return !(f[0] === 11 && f[1] === 20 && ano < 2024); })
      .map(function (f) { return { mes: f[0], dia: f[1], nome: f[2] }; });
    var p = pascoa(ano);
    var sexta = new Date(p.getTime() - 2 * 86400000);
    fixos.push({ mes: sexta.getUTCMonth() + 1, dia: sexta.getUTCDate(), nome: 'Sexta-feira da Paixão' });
    return fixos.sort(function (a, b) { return a.mes - b.mes || a.dia - b.dia; });
  }

  /** Dias de repouso semanal (0 = domingo … 6 = sábado) que valem numa data ISO. */
  function folgasNaData(iso, escala) {
    escala = escala || { tipo: '6x1' };
    if (escala.tipo === '5x2') return [6, 0];
    if (escala.tipo === 'personalizada') return (escala.folgas && escala.folgas.length ? escala.folgas : [0]);
    if (escala.tipo === 'auto') return iso >= (escala.mudanca || '2026-12-16') ? [6, 0] : [0];
    return [0];
  }

  /**
   * Resumo da competência: dias de trabalho, repousos (dias de folga semanal +
   * feriados que caem em dia de trabalho + feriados locais informados).
   */
  function resumoMes(comp, feriadosExtras, escala) {
    var c = U.lerComp(comp);
    if (!c) return null;
    escala = escala || { tipo: '6x1' };
    var total = new Date(Date.UTC(c.ano, c.mes, 0)).getUTCDate();
    var fer = feriadosNacionais(c.ano).filter(function (f) { return f.mes === c.mes; });
    var porDia = {};
    fer.forEach(function (f) { porDia[f.dia] = f.nome; });
    var dias = [], repousosSemanais = 0, domingos = 0, feriadosUteis = [], feriadosEmRepouso = [], trocas = {};
    for (var d = 1; d <= total; d++) {
      var iso = c.ano + '-' + U.pad(c.mes) + '-' + U.pad(d);
      var ds = new Date(Date.UTC(c.ano, c.mes - 1, d)).getUTCDay();
      var folgas = folgasNaData(iso, escala);
      trocas[folgas.join(',')] = true;
      var repouso = folgas.indexOf(ds) >= 0;
      if (ds === 0) domingos++;
      if (repouso) repousosSemanais++;
      if (porDia[d]) (repouso ? feriadosEmRepouso : feriadosUteis).push({ dia: d, nome: porDia[d], semana: SEMANA[ds] });
      dias.push({ dia: d, semana: SEMANA[ds], tipo: repouso ? 'repouso' : porDia[d] ? 'feriado' : 'util', feriado: porDia[d] || null });
    }
    var extras = Math.max(0, Math.floor(feriadosExtras || 0));
    var descanso = repousosSemanais + feriadosUteis.length + extras;
    return {
      competencia: comp, total: total, domingos: domingos, repousosSemanais: repousosSemanais,
      feriados: feriadosUteis, feriadosDomingo: feriadosEmRepouso.map(function (f) { return f.nome; }), feriadosEmRepouso: feriadosEmRepouso,
      feriadosExtras: extras, descanso: descanso, uteis: total - descanso, dias: dias,
      escala: escala.tipo, misto: Object.keys(trocas).length > 1
    };
  }

  return { pascoa: pascoa, feriadosNacionais: feriadosNacionais, resumoMes: resumoMes, folgasNaData: folgasNaData, SEMANA: SEMANA, ESCALAS: ESCALAS };
});
