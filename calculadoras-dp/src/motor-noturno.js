/*
 * MOTOR — CALCULADORA DE ADICIONAL NOTURNO
 * ----------------------------------------
 * Funções puras. Duas modalidades:
 *  - simplificada: o usuário informa as horas noturnas do mês (já convertidas
 *    pela redução ficta ou não);
 *  - por jornada: o sistema localiza, a partir dos horários de entrada, saída e
 *    intervalo, os minutos dentro do período noturno (inclusive após a
 *    meia-noite), desconta o intervalo e, se marcado, a prorrogação (Súmula 60,
 *    II, do TST), e converte pela hora noturna reduzida.
 *
 * Valor da hora = salário ÷ divisor; adicional por hora = hora × percentual;
 * total = horas apuradas × adicional por hora; DSR = total ÷ dias úteis ×
 * (domingos + feriados) da competência.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'), require('./parametros.js'), require('./calendario.js'));
  else root.DPNoturno = factory(root.DPUtil, root.DPParam, root.DPCal);
})(typeof self !== 'undefined' ? self : this, function (U, Param, Cal) {
  'use strict';

  var r2 = U.r2, brl = U.brl;
  var DIVISORES = [220, 210, 200, 180, 150, 120];
  var REGIMES = {
    urbano: 'Urbano',
    ruralLavoura: 'Rural – lavoura (agricultura)',
    ruralPecuaria: 'Rural – pecuária',
    personalizado: 'Personalizado (instrumento coletivo)'
  };

  /** Configuração do período noturno para o regime escolhido. */
  function configuracao(e, P) {
    var N = P.noturno || Param.NOTURNO_PADRAO;
    if (e.regime === 'personalizado') {
      var p = e.pers || {};
      return {
        regime: 'personalizado', inicio: p.inicio || N.urbano.inicio, fim: p.fim || N.urbano.fim,
        minutosHora: p.minutosHora > 0 ? +p.minutosHora : 60,
        percentualMinimo: p.percentualMinimo != null && p.percentualMinimo !== '' ? (+p.percentualMinimo) / 100 : 0,
        reducaoAplicavel: true, fundamento: 'Regras definidas pelo usuário (acordo ou convenção coletiva, CLT, art. 611-A)'
      };
    }
    var c = N[e.regime] || N.urbano;
    var rural = e.regime === 'ruralLavoura' || e.regime === 'ruralPecuaria';
    return {
      regime: N[e.regime] ? e.regime : 'urbano', inicio: c.inicio, fim: c.fim, minutosHora: c.minutosHora,
      percentualMinimo: c.percentualMinimo, reducaoAplicavel: !rural && c.minutosHora < 60, fundamento: c.fundamento, rural: rural
    };
  }

  function inter(a1, a2, b1, b2) { return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1)); }

  /**
   * Analisa uma jornada diária. Horários em minutos (0–1440). Retorna minutos
   * trabalhados, noturnos (relógio), em prorrogação e o detalhamento.
   */
  function analisarJornada(cfg, ent, sai, iIni, iFim, prorrogacao, criterio) {
    var s = ent, e = sai <= ent ? sai + 1440 : sai;
    var erros = [];
    if (sai === ent) erros.push('Entrada e saída iguais.');
    var segs = [[s, e]], intervalo = null;
    if (iIni != null && iFim != null) {
      var ii = iIni < s ? iIni + 1440 : iIni;
      var jf = iFim <= ii ? iFim + 1440 : iFim;
      if (iFim === iIni) erros.push('Início e fim do intervalo iguais.');
      else if (ii < s || jf > e) erros.push('O intervalo precisa ficar dentro da jornada.');
      else { segs = [[s, ii], [jf, e]]; intervalo = [ii, jf]; }
    }
    var ns = U.horaParaMin(cfg.inicio), nf = U.horaParaMin(cfg.fim);
    var ne = nf <= ns ? nf + 1440 : nf;
    var janelas = [-1, 0, 1].map(function (k) { return [ns + 1440 * k, ne + 1440 * k]; });
    var trabalhados = segs.reduce(function (t, g) { return t + (g[1] - g[0]); }, 0);
    var noturnos = 0, intervaloNoturno = 0;
    janelas.forEach(function (w) {
      segs.forEach(function (g) { noturnos += inter(g[0], g[1], w[0], w[1]); });
      if (intervalo) intervaloNoturno += inter(intervalo[0], intervalo[1], w[0], w[1]);
    });
    var prorrog = 0, prorrogInfo = null;
    janelas.forEach(function (w, k) {
      if (!(w[1] > s && w[1] < e)) return; // o período noturno precisa terminar no meio da jornada
      var naJanela = segs.reduce(function (t, g) { return t + inter(g[0], g[1], w[0], w[1]); }, 0);
      var integral = s <= w[0];
      var predominante = naJanela * 2 > trabalhados;
      var aplica = integral || (criterio === 'predominante' && predominante);
      var limite = Math.min(e, w[0] + 1440);
      var minutos = segs.reduce(function (t, g) { return t + inter(g[0], g[1], w[1], limite); }, 0);
      if (minutos <= 0) return;
      prorrogInfo = { aplica: !!prorrogacao && aplica, integral: integral, predominante: predominante, minutos: minutos, depoisDe: U.minParaHora(w[1]) };
      if (prorrogacao && aplica) prorrog += minutos;
    });
    return {
      erros: erros, trabalhados: trabalhados, noturnos: noturnos, intervaloNoturno: intervaloNoturno,
      prorrogacao: prorrog, prorrogInfo: prorrogInfo, total: noturnos + prorrog, cruzaMeiaNoite: e > 1440
    };
  }

  function validar(e) {
    var erros = [];
    if (!U.lerComp(e.competencia)) erros.push({ campo: 'competenciaN', msg: 'Informe a competência (mês/ano).' });
    if (e.salario == null || e.salario === '') erros.push({ campo: 'salarioN', msg: 'Informe o salário-base mensal.' });
    else if (!isFinite(e.salario) || e.salario <= 0) erros.push({ campo: 'salarioN', msg: 'O salário deve ser maior que zero.' });
    if (!isFinite(e.divisor) || !(e.divisor > 0)) erros.push({ campo: 'divisorCustom', msg: 'Informe um divisor maior que zero.' });
    else if (e.divisor > 744) erros.push({ campo: 'divisorCustom', msg: 'Divisor acima do total de horas de um mês.' });
    if (e.percentual == null || e.percentual === '' || !isFinite(e.percentual)) erros.push({ campo: 'percentual', msg: 'Informe o percentual do adicional.' });
    else if (e.percentual < 0 || e.percentual > 500) erros.push({ campo: 'percentual', msg: 'Percentual fora do intervalo aceito (0% a 500%).' });
    if (e.regime === 'personalizado') {
      var p = e.pers || {};
      if (U.horaParaMin(p.inicio) == null) erros.push({ campo: 'persInicio', msg: 'Horário inválido (use hh:mm).' });
      if (U.horaParaMin(p.fim) == null) erros.push({ campo: 'persFim', msg: 'Horário inválido (use hh:mm).' });
      if (!(p.minutosHora > 0 && p.minutosHora <= 60)) erros.push({ campo: 'persMinutos', msg: 'Entre 1 e 60 minutos.' });
    }
    if (e.modo === 'simplificado') {
      if (e.horas == null || e.horas === '') erros.push({ campo: 'horasNoturnas', msg: 'Informe as horas noturnas do mês.' });
      else if (!isFinite(e.horas) || e.horas < 0) erros.push({ campo: 'horasNoturnas', msg: 'Quantidade de horas inválida.' });
      else if (e.horas > 744) erros.push({ campo: 'horasNoturnas', msg: 'Mais horas do que o mês comporta.' });
    } else {
      if (U.horaParaMin(e.inicio) == null) erros.push({ campo: 'jorInicio', msg: 'Horário inválido (use hh:mm).' });
      if (U.horaParaMin(e.fim) == null) erros.push({ campo: 'jorFim', msg: 'Horário inválido (use hh:mm).' });
      var temI = e.intInicio || e.intFim;
      if (temI && U.horaParaMin(e.intInicio) == null) erros.push({ campo: 'intInicio', msg: 'Horário inválido (use hh:mm).' });
      if (temI && U.horaParaMin(e.intFim) == null) erros.push({ campo: 'intFim', msg: 'Horário inválido (use hh:mm).' });
      if (e.dias == null || e.dias === '' || !isFinite(e.dias) || e.dias < 0 || Math.floor(e.dias) !== +e.dias) erros.push({ campo: 'diasTrab', msg: 'Informe os dias trabalhados (número inteiro).' });
      else if (e.dias > 31) erros.push({ campo: 'diasTrab', msg: 'No máximo 31 dias.' });
    }
    ['feriadosExtras', 'uteisManual', 'descansoManual'].forEach(function (k) {
      var v = e[k];
      if (v == null || v === '') return;
      if (!isFinite(v) || v < 0 || Math.floor(v) !== +v) erros.push({ campo: k, msg: 'Use um número inteiro.' });
    });
    return erros;
  }

  function calcular(e, P) {
    var erros = validar(e);
    var res = { tipo: 'noturno', ok: !erros.length, erros: erros, alertas: [], entradas: U.clonar(e), competencia: e.competencia };
    if (!res.ok) return res;
    var alertas = res.alertas;
    res.parametros = { id: P.id, nome: P.nome, vigencia: Param.rotuloVigencia(P), fonte: P.fonte, status: P.status };

    var cfg = configuracao(e, P);
    var reduzida = !!e.horaReduzida && cfg.reducaoAplicavel && cfg.minutosHora < 60;
    var minHora = reduzida ? cfg.minutosHora : 60;
    var fator = 60 / minHora;
    if (e.horaReduzida && cfg.rural) alertas.push({ tipo: 'info', msg: 'No trabalho rural a hora noturna tem 60 minutos (Lei 5.889/1973): a redução ficta não se aplica e foi desconsiderada.' });
    if (!e.horaReduzida && e.regime === 'urbano') alertas.push({ tipo: 'juridico', msg: 'Hora noturna reduzida desmarcada para trabalhador urbano. A CLT (art. 73, § 1º) fixa a hora noturna em 52min30s; só deixe de aplicar se houver norma coletiva válida que compense a redução.' });

    var salario = +e.salario, divisor = +e.divisor, percentual = (+e.percentual) / 100;
    var valorHora = salario / divisor;
    var adicionalHora = valorHora * percentual;

    var horasReais, horasApuradas, jornada = null;
    if (e.modo === 'simplificado') {
      var h = +e.horas;
      if (e.jaConvertidas) { horasApuradas = h; horasReais = h / fator; }
      else { horasReais = h; horasApuradas = h * fator; }
    } else {
      var j = analisarJornada(cfg, U.horaParaMin(e.inicio), U.horaParaMin(e.fim),
        e.intInicio ? U.horaParaMin(e.intInicio) : null, e.intFim ? U.horaParaMin(e.intFim) : null,
        !!e.prorrogacao, e.criterioProrrogacao || 'integral');
      if (j.erros.length) {
        res.ok = false;
        res.erros = j.erros.map(function (m) { return { campo: /intervalo/i.test(m) ? 'intInicio' : 'jorFim', msg: m }; });
        return res;
      }
      var dias = +e.dias;
      jornada = {
        dias: dias, inicio: e.inicio, fim: e.fim, intInicio: e.intInicio || '', intFim: e.intFim || '',
        minTrabalhadosDia: j.trabalhados, minNoturnosDia: j.noturnos, minIntervaloNoturnoDia: j.intervaloNoturno,
        minProrrogacaoDia: j.prorrogacao, minTotalDia: j.total, prorrogInfo: j.prorrogInfo, cruzaMeiaNoite: j.cruzaMeiaNoite,
        horasConvertidasDia: j.total / minHora
      };
      horasReais = j.total * dias / 60;
      horasApuradas = j.total * dias / minHora;
      if (j.trabalhados > 600) alertas.push({ tipo: 'info', msg: 'Jornada diária de ' + U.hhmm(j.trabalhados / 60) + ' (acima de 10h). Confira horas extras e intervalos (CLT, arts. 59 e 71).' });
      if (j.total === 0) alertas.push({ tipo: 'info', msg: 'A jornada informada não alcança o período noturno (' + cfg.inicio + ' às ' + cfg.fim + ').' });
      if (j.trabalhados > 360 && !e.intInicio && !e.intFim) alertas.push({ tipo: 'atencao', msg: 'Jornada acima de 6 horas sem intervalo informado. A CLT (art. 71) exige intervalo de no mínimo 1 hora.' });
      if (j.prorrogInfo) {
        if (e.prorrogacao && !j.prorrogInfo.aplica) alertas.push({ tipo: 'info', msg: 'Há trabalho depois das ' + j.prorrogInfo.depoisDe + ', mas a jornada não cumpre o critério de prorrogação escolhido (' + (e.criterioProrrogacao === 'predominante' ? 'jornada predominantemente noturna' : 'período noturno integral') + '); essas horas não receberam o adicional.' });
        if (!e.prorrogacao && (j.prorrogInfo.integral || j.prorrogInfo.predominante)) alertas.push({ tipo: 'juridico', msg: 'A jornada continua depois das ' + j.prorrogInfo.depoisDe + ' (' + U.hhmm(j.prorrogInfo.minutos / 60) + ' por dia)' + (j.prorrogInfo.integral ? ' após cumprir todo o período noturno' : '') + '. Pela Súmula 60, II, do TST, as horas prorrogadas também podem ser devidas como noturnas. Marque "Considerar prorrogação" para incluí-las.' });
      }
    }

    var total = r2(horasApuradas * adicionalHora);
    if (percentual < cfg.percentualMinimo - 1e-9) alertas.push({ tipo: 'atencao', msg: 'O percentual informado (' + U.pct(percentual) + ') é inferior ao mínimo de ' + U.pct(cfg.percentualMinimo) + ' para o regime ' + REGIMES[cfg.regime].toLowerCase() + ' (' + cfg.fundamento + ').' });
    if (DIVISORES.indexOf(divisor) < 0) alertas.push({ tipo: 'info', msg: 'Divisor personalizado de ' + U.numFlex(divisor, 2) + ' horas. Confira se corresponde à jornada contratual (CLT, art. 64; Súmula 431 do TST).' });

    /* ---------- DSR ---------- */
    var J = P.jornada || Param.JORNADA_PADRAO;
    var escala = { tipo: e.escalaDsr || 'auto', folgas: e.folgasDsr, mudanca: J.fase42.inicio };
    var cal = Cal.resumoMes(e.competencia, e.feriadosExtras, escala);
    if (cal.misto) alertas.push({ tipo: 'info', msg: 'Competência de transição da EC 141/2026: até ' + U.dataISOparaBR(J.fase42.inicio, -1) + ' o repouso semanal é o domingo (6x1); a partir de ' + U.dataISOparaBR(J.fase42.inicio) + ', sábado e domingo (5x2). O calendário do DSR já considera a troca.' });
    var dsr = { calcular: !!e.dsr, uteis: cal.uteis, descanso: cal.descanso, calendario: cal, valor: 0, manual: false };
    if (e.uteisManual != null && e.uteisManual !== '') { dsr.uteis = +e.uteisManual; dsr.manual = true; }
    if (e.descansoManual != null && e.descansoManual !== '') { dsr.descanso = +e.descansoManual; dsr.manual = true; }
    if (dsr.calcular) {
      if (!(dsr.uteis > 0)) { res.ok = false; res.erros = [{ campo: 'uteisManual', msg: 'Dias úteis deve ser maior que zero.' }]; return res; }
      dsr.valor = r2(total / dsr.uteis * dsr.descanso);
      if (dsr.uteis + dsr.descanso !== cal.total) alertas.push({ tipo: 'info', msg: 'Dias úteis (' + dsr.uteis + ') + repousos (' + dsr.descanso + ') não somam os ' + cal.total + ' dias do mês.' });
    }
    if (jornada && jornada.dias > (dsr.uteis || cal.uteis)) alertas.push({ tipo: 'info', msg: 'Foram informados ' + jornada.dias + ' dias trabalhados, mais do que os ' + (dsr.uteis || cal.uteis) + ' dias úteis da competência (escala com trabalho em repousos?).' });

    res.config = cfg;
    res.reduzida = reduzida;
    res.minutosHora = minHora;
    res.fator = fator;
    res.modo = e.modo === 'simplificado' ? 'simplificado' : 'jornada';
    res.jornada = jornada;
    res.valores = {
      salario: r2(salario), divisor: divisor, valorHora: valorHora, percentual: percentual, adicionalHora: adicionalHora,
      horasReais: horasReais, horasApuradas: horasApuradas, adicional: total, dsr: dsr.valor, total: r2(total + dsr.valor)
    };
    res.dsr = dsr;
    res.fundamentos = [
      cfg.fundamento + (cfg.regime === 'urbano' ? ': trabalho entre 22h e 5h, hora de 52min30s e acréscimo mínimo de 20% sobre a hora diurna.' : cfg.rural ? ': lavoura das 21h às 5h, pecuária das 20h às 4h, acréscimo mínimo de 25% e hora de 60 minutos.' : '.'),
      'Súmula 60 do TST: o adicional noturno pago com habitualidade integra o salário para todos os efeitos (I) e é devido sobre as horas prorrogadas após jornada cumprida no período noturno (II). OJ 388 da SDI-1 para a escala 12x36.',
      'Súmula 265 do TST: a transferência para o período diurno suprime o direito ao adicional noturno.',
      'Reflexo no repouso semanal remunerado: Lei 605/1949, art. 7º, pelos dias úteis e repousos da competência. Com a EC 141/2026, o repouso semanal remunerado passa a ser de 2 dias a partir de ' + U.dataISOparaBR((P.jornada || Param.JORNADA_PADRAO).fase42.inicio) + ' (CF, art. 7º, XV).',
      'Percentuais maiores ou regras diferentes podem estar em acordo ou convenção coletiva (CLT, arts. 611-A e 611-B).'
    ];
    return res;
  }

  return { DIVISORES: DIVISORES, REGIMES: REGIMES, configuracao: configuracao, analisarJornada: analisarJornada, calcular: calcular, validar: validar };
});
