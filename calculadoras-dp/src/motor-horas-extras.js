/*
 * MOTOR — CALCULADORA DE HORAS EXTRAS (com a redução da jornada da EC 141/2026)
 * ---------------------------------------------------------------------------
 * Fases da jornada (parâmetros "jornada"):
 *   até 15/12/2026 ........ 44h semanais, 8h diárias, escala 6x1, divisor 220
 *   16/12/2026 a 15/12/2027  42h semanais, 8h diárias, escala 5x2, divisor 210
 *                           (norma coletiva pode distribuir as 42h em 5 dias – art. 7º)
 *   a partir de 16/12/2027  40h semanais, 8h diárias, escala 5x2, divisor 200
 * Sem redução salarial (art. 2º): o salário se mantém e o valor da hora sobe.
 *
 * Modalidades:
 *  - horas informadas: quantidades do mês a 50%, a 100% e a outro percentual;
 *  - semana de trabalho: horas de cada dia da semana e dias de repouso; o
 *    sistema separa o excesso diário, o excesso semanal e o trabalho em
 *    repouso, e projeta para o mês.
 * Reflexo no DSR = horas extras ÷ dias úteis × repousos (2 por semana no 5x2).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'), require('./parametros.js'), require('./calendario.js'));
  else root.DPHorasExtras = factory(root.DPUtil, root.DPParam, root.DPCal);
})(typeof self !== 'undefined' ? self : this, function (U, Param, Cal) {
  'use strict';

  var r2 = U.r2, brl = U.brl;
  var DIAS = [ // ordem de exibição: segunda a domingo (índice JS do dia da semana)
    { id: 1, nome: 'Segunda' }, { id: 2, nome: 'Terça' }, { id: 3, nome: 'Quarta' }, { id: 4, nome: 'Quinta' },
    { id: 5, nome: 'Sexta' }, { id: 6, nome: 'Sábado' }, { id: 0, nome: 'Domingo' }
  ];
  var REGIMES = {
    auto: 'Automático pela competência (EC 141/2026)',
    '44': '44h semanais – escala 6x1 (até 15/12/2026)',
    '42': '42h semanais – escala 5x2 (1ª etapa da EC 141)',
    '40': '40h semanais – escala 5x2 (2ª etapa da EC 141)',
    personalizada: 'Jornada personalizada (contrato ou norma coletiva)'
  };

  /** Fase da EC 141 aplicável a uma competência (pelo último dia do mês). */
  function faseDaCompetencia(comp, J) {
    var c = U.lerComp(comp);
    var ini = comp + '-01';
    var fim = comp + '-' + U.pad(new Date(Date.UTC(c.ano, c.mes, 0)).getUTCDate());
    var fase = fim >= J.fase40.inicio ? '40' : fim >= J.fase42.inicio ? '42' : '44';
    var misto = (ini < J.fase42.inicio && fim >= J.fase42.inicio) || (ini < J.fase40.inicio && fim >= J.fase40.inicio);
    return { fase: fase, misto: misto };
  }

  /** Regras da jornada escolhida: limites, divisor, folgas e rótulo. */
  function regra(e, P) {
    var J = P.jornada || Param.JORNADA_PADRAO;
    var tipo = e.regimeJornada || 'auto', auto = null;
    if (tipo === 'auto') { auto = faseDaCompetencia(e.competencia, J); tipo = auto.fase; }
    var base;
    if (tipo === '44') base = J.anterior;
    else if (tipo === '42') base = J.fase42;
    else if (tipo === '40') base = J.fase40;
    else {
      base = { rotulo: 'Jornada personalizada', semanal: +e.semanalPers, diario: +e.diarioPers, divisor: +e.semanalPers * 5, folgas: [0] };
    }
    var r = { tipo: tipo, rotulo: base.rotulo, semanal: base.semanal, diario: base.diario, divisorPadrao: base.divisor, folgasPadrao: base.folgas.slice(), automatico: !!auto, misto: auto ? auto.misto : false, acordo: false };
    if (tipo === '42' && e.acordo42) { r.diario = r2(base.semanal / 5 * 100) / 100; r.acordo = true; } // 8,4h = 8h24
    return r;
  }

  function lerHora(v) { if (v == null || v === '') return 0; var h = U.lerHoras(v); return h; }

  /** Analisa a semana típica. `dias`: { [idDia]: { horas, repouso } }. */
  function analisarSemana(dias, R) {
    var linhas = [], somaNormal = 0, extraDiaria = 0, repouso = 0, trabalhadas = 0, diasTrab = 0, excessoAcima2 = [];
    DIAS.forEach(function (d) {
      var x = dias[d.id] || {};
      var h = Math.max(0, +x.horas || 0);
      var rep = !!x.repouso;
      var l = { id: d.id, nome: d.nome, horas: h, repouso: rep, normal: 0, extraDiaria: 0, extraRepouso: 0 };
      if (h > 0) { trabalhadas += h; }
      if (rep) { l.extraRepouso = h; repouso += h; }
      else if (h > 0) {
        diasTrab++;
        l.normal = Math.min(h, R.diario);
        l.extraDiaria = Math.max(0, h - R.diario);
        somaNormal += l.normal; extraDiaria += l.extraDiaria;
      }
      if (l.extraDiaria > 2 + 1e-9) excessoAcima2.push(d.nome);
      linhas.push(l);
    });
    var extraSemanal = Math.max(0, somaNormal - R.semanal);
    return {
      linhas: linhas, trabalhadas: trabalhadas, diasTrabalhados: diasTrab, normais: somaNormal - extraSemanal,
      extraDiaria: extraDiaria, extraSemanal: extraSemanal, extraUteis: extraDiaria + extraSemanal, extraRepouso: repouso,
      diasRepouso: linhas.filter(function (l) { return l.repouso; }).length, acimaDe2h: excessoAcima2
    };
  }

  function num(v) { return v == null || v === '' || !isFinite(v) ? 0 : +v; }

  function validar(e) {
    var erros = [];
    if (!U.lerComp(e.competencia)) erros.push({ campo: 'competenciaH', msg: 'Informe a competência (mês/ano).' });
    if (e.salario == null || e.salario === '') erros.push({ campo: 'salarioH', msg: 'Informe o salário-base mensal.' });
    else if (!isFinite(e.salario) || e.salario <= 0) erros.push({ campo: 'salarioH', msg: 'O salário deve ser maior que zero.' });
    if (e.adicionaisBase != null && e.adicionaisBase !== '' && (!isFinite(e.adicionaisBase) || e.adicionaisBase < 0)) erros.push({ campo: 'adicionaisBase', msg: 'Valor inválido.' });
    if (e.regimeJornada === 'personalizada') {
      if (!(e.semanalPers > 0 && e.semanalPers <= 60)) erros.push({ campo: 'semanalPers', msg: 'Horas semanais entre 1 e 60.' });
      if (!(e.diarioPers > 0 && e.diarioPers <= 12)) erros.push({ campo: 'diarioPers', msg: 'Limite diário entre 1 e 12 horas.' });
    }
    if (e.divisor != null && e.divisor !== '' && (!isFinite(e.divisor) || e.divisor <= 0 || e.divisor > 744)) erros.push({ campo: 'divisorHCustom', msg: 'Divisor inválido.' });
    ['pctUtil', 'pctRepouso', 'pctOutras'].forEach(function (k) {
      var v = e[k];
      if (v == null || v === '') return;
      if (!isFinite(v) || v < 0 || v > 500) erros.push({ campo: k, msg: 'Percentual entre 0% e 500%.' });
    });
    if (e.modo === 'semana') {
      DIAS.forEach(function (d) {
        var x = (e.semana || {})[d.id] || {};
        if (x.horas == null || x.horas === '') return;
        if (!isFinite(x.horas) || x.horas < 0 || x.horas > 24) erros.push({ campo: 'sem-' + d.id, msg: d.nome + ': horas entre 0 e 24.' });
      });
      if (e.semanasMes != null && e.semanasMes !== '' && (!isFinite(e.semanasMes) || e.semanasMes <= 0 || e.semanasMes > 6)) erros.push({ campo: 'semanasMes', msg: 'Entre 0,1 e 6 semanas.' });
    } else {
      ['he50', 'he100', 'heOutras'].forEach(function (k) {
        var v = e[k];
        if (v == null || v === '') return;
        if (!isFinite(v) || v < 0 || v > 744) erros.push({ campo: k, msg: 'Quantidade de horas inválida.' });
      });
    }
    ['feriadosExtrasH', 'uteisManualH', 'descansoManualH'].forEach(function (k) {
      var v = e[k];
      if (v == null || v === '') return;
      if (!isFinite(v) || v < 0 || Math.floor(v) !== +v) erros.push({ campo: k, msg: 'Use um número inteiro.' });
    });
    return erros;
  }

  /** Núcleo: calcula valores para uma regra de jornada e um divisor. */
  function apurar(e, P, R, divisor, semanaRepousoPadrao) {
    var salario = +e.salario, adic = num(e.adicionaisBase);
    var baseHora = salario + adic;
    var valorHora = baseHora / divisor;
    var pU = (e.pctUtil == null || e.pctUtil === '' ? 50 : +e.pctUtil) / 100;
    var pR = (e.pctRepouso == null || e.pctRepouso === '' ? 100 : +e.pctRepouso) / 100;
    var pO = (e.pctOutras == null || e.pctOutras === '' ? 0 : +e.pctOutras) / 100;
    var cal = Cal.resumoMes(e.competencia, null, { tipo: 'personalizada', folgas: [0] });
    var semanas = e.semanasMes != null && e.semanasMes !== '' ? +e.semanasMes : cal.total / 7;
    var hU, hR, hO, semana = null;
    if (e.modo === 'semana') {
      var dias = {};
      DIAS.forEach(function (d) {
        var x = (e.semana || {})[d.id] || {};
        var rep = semanaRepousoPadrao ? R.folgasPadrao.indexOf(d.id) >= 0 : !!x.repouso;
        dias[d.id] = { horas: num(x.horas), repouso: rep };
      });
      semana = analisarSemana(dias, R);
      hU = semana.extraUteis * semanas; hR = semana.extraRepouso * semanas; hO = 0;
    } else {
      hU = num(e.he50); hR = num(e.he100); hO = num(e.heOutras);
    }
    var vU = valorHora * (1 + pU), vR = valorHora * (1 + pR), vO = valorHora * (1 + pO);
    var linhas = [
      { chave: 'util', rotulo: 'Horas extras a ' + U.pct(pU) + (e.modo === 'semana' ? ' (excesso em dia de trabalho)' : ''), horas: hU, percentual: pU, valorHora: vU, total: r2(hU * vU) },
      { chave: 'repouso', rotulo: 'Horas extras a ' + U.pct(pR) + ' (repouso ou feriado)', horas: hR, percentual: pR, valorHora: vR, total: r2(hR * vR) }
    ];
    if (hO > 0 || (e.modo !== 'semana' && pO > 0)) linhas.push({ chave: 'outras', rotulo: 'Horas extras a ' + U.pct(pO), horas: hO, percentual: pO, valorHora: vO, total: r2(hO * vO) });
    var totalHE = r2(linhas.reduce(function (s, l) { return s + l.total; }, 0));
    return { baseHora: baseHora, valorHora: valorHora, semanas: semanas, semana: semana, linhas: linhas, horas: hU + hR + hO, totalHE: totalHE, pU: pU, pR: pR };
  }

  function calcular(e, P) {
    var erros = validar(e);
    var res = { tipo: 'horasExtras', ok: !erros.length, erros: erros, alertas: [], entradas: U.clonar(e), competencia: e.competencia };
    if (!res.ok) return res;
    var alertas = res.alertas;
    var J = P.jornada || Param.JORNADA_PADRAO;
    res.parametros = { id: P.id, nome: P.nome, vigencia: Param.rotuloVigencia(P), fonte: P.fonte, status: P.status };

    var R = regra(e, P);
    var divisor = e.divisor != null && e.divisor !== '' ? +e.divisor : R.divisorPadrao;
    var A = apurar(e, P, R, divisor, false);
    res.regra = R; res.divisor = divisor; res.divisorAutomatico = e.divisor == null || e.divisor === '';
    res.modo = e.modo === 'semana' ? 'semana' : 'informadas';
    Object.keys(A).forEach(function (k) { res[k] = A[k]; });

    /* ---------- DSR ---------- */
    var escala, mudanca = J.fase42.inicio;
    if (e.modo === 'semana' && !(R.automatico && R.misto)) {
      var reps = DIAS.filter(function (d) { var x = (e.semana || {})[d.id]; return x && x.repouso; }).map(function (d) { return d.id; });
      escala = { tipo: 'personalizada', folgas: reps.length ? reps : R.folgasPadrao };
    } else if (R.tipo === '44') escala = { tipo: '6x1' };
    else if (R.tipo === '42' || R.tipo === '40') escala = R.automatico ? { tipo: 'auto', mudanca: mudanca } : { tipo: '5x2' };
    else escala = { tipo: 'personalizada', folgas: e.folgasPers && e.folgasPers.length ? e.folgasPers : [0] };
    var cal = Cal.resumoMes(e.competencia, e.feriadosExtrasH, escala);
    var dsr = { calcular: !!e.dsr, uteis: cal.uteis, descanso: cal.descanso, calendario: cal, valor: 0, manual: false };
    if (e.uteisManualH != null && e.uteisManualH !== '') { dsr.uteis = +e.uteisManualH; dsr.manual = true; }
    if (e.descansoManualH != null && e.descansoManualH !== '') { dsr.descanso = +e.descansoManualH; dsr.manual = true; }
    if (dsr.calcular) {
      if (!(dsr.uteis > 0)) { res.ok = false; res.erros = [{ campo: 'uteisManualH', msg: 'Dias úteis deve ser maior que zero.' }]; return res; }
      dsr.valor = r2(A.totalHE / dsr.uteis * dsr.descanso);
    }
    res.dsr = dsr;
    res.total = r2(A.totalHE + dsr.valor);

    /* ---------- alertas ---------- */
    if (R.misto) alertas.push({ tipo: 'info', msg: 'Competência de transição da EC 141/2026: parte do mês segue a jornada anterior. O cálculo usa a nova jornada (' + R.rotulo + '); para separar os períodos, simule cada parte com o regime correspondente.' });
    if (A.pU < J.adicionalMinimo - 1e-9) alertas.push({ tipo: 'atencao', msg: 'Adicional de horas extras de ' + U.pct(A.pU) + ', abaixo do mínimo constitucional de ' + U.pct(J.adicionalMinimo) + ' (CF, art. 7º, XVI).' });
    if (A.pR < J.adicionalRepouso - 1e-9 && A.linhas[1].horas > 0) alertas.push({ tipo: 'juridico', msg: 'Trabalho em repouso ou feriado não compensado é pago em dobro (Súmula 146 do TST): adicional de 100%, salvo norma mais favorável.' });
    if (Math.abs(divisor - R.divisorPadrao) > 1e-9) alertas.push({ tipo: 'info', msg: 'Divisor ' + U.numFlex(divisor, 2) + ' diferente do padrão de ' + R.divisorPadrao + ' para ' + R.semanal + 'h semanais.' });
    if (A.semana) {
      var S = A.semana;
      if (S.acimaDe2h.length) alertas.push({ tipo: 'atencao', msg: 'Mais de 2 horas extras por dia em: ' + S.acimaDe2h.join(', ') + '. A CLT (art. 59) limita a prorrogação a 2 horas diárias.' });
      if ((R.tipo === '42' || R.tipo === '40') && S.diasRepouso < 2) alertas.push({ tipo: 'atencao', msg: 'A EC 141/2026 garante 2 dias de repouso semanal remunerado (CF, art. 7º, XV). Marque dois dias de repouso na semana.' });
      if ((R.tipo === '42' || R.tipo === '40') && S.diasTrabalhados > 5) alertas.push({ tipo: 'juridico', msg: 'Escala com ' + S.diasTrabalhados + ' dias de trabalho na semana. Com a EC 141/2026 a regra é a 5x2; outro formato só em caráter excepcional por acordo ou convenção coletiva que garanta, na média mensal, 2 repousos por semana.' });
      if (R.tipo === '42' && !R.acordo && S.extraSemanal === 0 && S.normais > 5 * 8 - 1e-9 && S.trabalhadas > 40) alertas.push({ tipo: 'info', msg: 'Sem norma coletiva, o limite de 8h por dia em 5 dias leva, na prática, a 40h semanais. Para usar as 42h, marque a opção de acordo ou convenção coletiva (art. 7º da EC 141/2026).' });
      if (S.extraUteis + S.extraRepouso === 0) alertas.push({ tipo: 'info', msg: 'A semana informada cabe na jornada de ' + R.rotulo + ': não há horas extras.' });
    }
    if (R.acordo) alertas.push({ tipo: 'juridico', msg: 'Jornada diária de 8h24 só vale com acordo ou convenção coletiva durante a 1ª etapa (art. 7º da EC 141/2026), respeitado o descanso semanal.' });
    var teto = P.inss && P.inss.teto;
    if (teto && (+e.salario + num(e.adicionaisBase)) >= J.fatorAltosSalarios * teto) alertas.push({ tipo: 'juridico', msg: 'Remuneração igual ou superior a ' + U.numFlex(J.fatorAltosSalarios, 1) + ' vezes o teto do RGPS (' + brl(J.fatorAltosSalarios * teto) + '). Se o empregado tiver diploma de nível superior, ele fica fora das regras de duração e controle de jornada (art. 8º da EC 141/2026), salvo liberalidade ou norma coletiva.' });
    if (dsr.calcular && cal.misto && !dsr.manual) alertas.push({ tipo: 'info', msg: 'O calendário do DSR considera a troca da escala 6x1 pela 5x2 em ' + U.dataISOparaBR(J.fase42.inicio) + '.' });

    /* ---------- comparação 44h × 42h × 40h ---------- */
    var cmp = ['44', '42', '40'].map(function (t) {
      var Rt = regra(Object.assign({}, e, { regimeJornada: t, acordo42: t === '42' ? e.acordo42 : false }), P);
      var At = apurar(e, P, Rt, Rt.divisorPadrao, true);
      var esc = t === '44' ? { tipo: '6x1' } : { tipo: '5x2' };
      var ct = Cal.resumoMes(e.competencia, e.feriadosExtrasH, esc);
      var d = e.dsr ? r2(At.totalHE / ct.uteis * ct.descanso) : 0;
      return {
        tipo: t, rotulo: Rt.rotulo, inicio: t === '44' ? null : (t === '42' ? J.fase42.inicio : J.fase40.inicio), divisor: Rt.divisorPadrao,
        valorHora: At.valorHora, horasUteis: At.linhas[0].horas, horasRepouso: At.linhas[1].horas, horas: At.horas,
        totalHE: At.totalHE, uteis: ct.uteis, descanso: ct.descanso, dsr: d, total: r2(At.totalHE + d)
      };
    });
    // a linha da jornada em uso repete o resultado principal (mesmo divisor, repousos e calendário)
    cmp.forEach(function (c) {
      if (c.tipo !== R.tipo) return;
      c.divisor = divisor; c.valorHora = A.valorHora; c.horasUteis = A.linhas[0].horas; c.horasRepouso = A.linhas[1].horas;
      c.horas = A.horas; c.totalHE = A.totalHE; c.uteis = dsr.uteis; c.descanso = dsr.descanso; c.dsr = dsr.valor; c.total = res.total; c.atual = true;
    });
    cmp.forEach(function (c) { c.diferenca = r2(c.total - cmp[0].total); });
    res.comparacao = cmp;
    res.fundamentos = [
      'Jornada: CF, art. 7º, XIII, com a redação da EC 141/2026 (8h diárias e 40h semanais) e transição do art. 6º: 42h a partir de ' + U.dataISOparaBR(J.fase42.inicio) + ' e 40h a partir de ' + U.dataISOparaBR(J.fase40.inicio) + ', sem redução salarial (art. 2º).',
      'Repouso: 2 dias de repouso semanal remunerado, preferencialmente um aos domingos (CF, art. 7º, XV, em vigor 2 meses após a publicação da EC 141/2026). Regime compensatório excepcional só por norma coletiva (art. 7º, § 2º).',
      'Adicional de horas extras de no mínimo 50% (CF, art. 7º, XVI); limite de 2 horas extras por dia (CLT, art. 59).',
      'Divisor: horas semanais × 5 (Súmula 431 do TST para 40h → 200); 44h → 220, 42h → 210.',
      'Base de cálculo: salário e parcelas de natureza salarial (Súmula 264 do TST), inclusive periculosidade (Súmula 132), insalubridade (Súmula 139) e adicional noturno nas horas extras noturnas (OJ 97 da SDI-1).',
      'Trabalho em repouso ou feriado não compensado: pagamento em dobro (Súmula 146 do TST; Lei 605/1949, art. 9º). Reflexo das horas extras habituais no DSR: Súmula 172 do TST e Lei 605/1949, art. 7º.',
      'Empregados com diploma de nível superior e remuneração igual ou superior a 2,5 vezes o teto do RGPS: fora das regras de duração do trabalho (EC 141/2026, art. 8º). Contratos com a administração pública: regra própria de transição (art. 9º).'
    ];
    return res;
  }

  return { DIAS: DIAS, REGIMES: REGIMES, faseDaCompetencia: faseDaCompetencia, regra: regra, analisarSemana: analisarSemana, calcular: calcular, validar: validar };
});
