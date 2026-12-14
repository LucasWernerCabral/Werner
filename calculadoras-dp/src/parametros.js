/*
 * MÓDULO DE PARÂMETROS — Calculadoras Trabalhistas
 * ------------------------------------------------
 * Cada "versão de parâmetros" é um conjunto completo (INSS, IRRF, redução da
 * Lei 15.270/2025, percentuais legais, incidências e adicional noturno) com
 * vigência inicial e final por competência (AAAA-MM).
 *
 * As versões oficiais abaixo vêm embutidas. O painel administrativo cria
 * versões novas (rascunho → validação → publicação) sem mexer neste arquivo;
 * as antigas continuam guardadas para simular competências retroativas.
 * Para tornar permanente uma versão criada no painel, exporte o JSON e
 * acrescente-a em VERSOES_OFICIAIS.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else root.DPParam = factory(root.DPUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  var INCIDENCIAS_PADRAO = {
    // Proventos: true = integra a base. Descontos: true = reduz a base.
    salario: { inss: true, irrf: true, fgts: true },
    horasExtras: { inss: true, irrf: true, fgts: true },
    adicionalNoturno: { inss: true, irrf: true, fgts: true },
    dsrNoturno: { inss: true, irrf: true, fgts: true },
    dsrHorasExtras: { inss: true, irrf: true, fgts: true },
    insalubridade: { inss: true, irrf: true, fgts: true },
    periculosidade: { inss: true, irrf: true, fgts: true },
    comissoes: { inss: true, irrf: true, fgts: true },
    outrosProventos: { inss: true, irrf: true, fgts: true },
    valeTransporte: { inss: false, irrf: false, fgts: false },
    planoSaude: { inss: false, irrf: false, fgts: false },
    valeAlimentacao: { inss: false, irrf: false, fgts: false },
    consignado: { inss: false, irrf: false, fgts: false },
    outrosDescontos: { inss: false, irrf: false, fgts: false }
  };

  var NOTURNO_PADRAO = {
    urbano: { inicio: '22:00', fim: '05:00', minutosHora: 52.5, percentualMinimo: 0.20, fundamento: 'CLT, art. 73, caput e §§ 1º e 2º' },
    ruralLavoura: { inicio: '21:00', fim: '05:00', minutosHora: 60, percentualMinimo: 0.25, fundamento: 'Lei 5.889/1973, art. 7º (lavoura)' },
    ruralPecuaria: { inicio: '20:00', fim: '04:00', minutosHora: 60, percentualMinimo: 0.25, fundamento: 'Lei 5.889/1973, art. 7º (pecuária)' }
  };

  var PERCENTUAIS_PADRAO = {
    fgts: 0.08,            // Lei 8.036/1990, art. 15
    valeTransporteMax: 0.06, // Lei 7.418/1985, art. 4º, par. único; Decreto 10.854/2021, art. 112
    margemConsignavel: 0.35  // Lei 10.820/2003, art. 1º, § 1º
  };

  /* Redução da jornada — EC 141/2026 (promulgada e publicada em 16/10/2026).
     Art. 6º: 42h semanais 2 meses após a publicação e 40h um ano depois.
     Art. 1º: 8h diárias, 2 dias de repouso semanal remunerado (inciso XV, em
     vigor 2 meses após a publicação). Art. 7º: no ano de transição, norma
     coletiva pode ampliar a jornada diária para distribuir as 42h. */
  var JORNADA_PADRAO = {
    anterior: { rotulo: '44h semanais – escala 6x1', semanal: 44, diario: 8, divisor: 220, folgas: [0] },
    fase42: { inicio: '2026-12-16', rotulo: '42h semanais – escala 5x2', semanal: 42, diario: 8, divisor: 210, folgas: [6, 0] },
    fase40: { inicio: '2027-12-16', rotulo: '40h semanais – escala 5x2', semanal: 40, diario: 8, divisor: 200, folgas: [6, 0] },
    limiteExtraDiario: 2,      // CLT, art. 59
    adicionalMinimo: 0.5,      // CF, art. 7º, XVI
    adicionalRepouso: 1.0,     // Súmula 146 do TST (trabalho em repouso/feriado não compensado, em dobro)
    fatorAltosSalarios: 2.5,   // EC 141/2026, art. 8º: diploma superior e remuneração ≥ 2,5 × teto do RGPS
    fonte: 'Emenda Constitucional nº 141/2026 (DOU de 16/10/2026), arts. 1º, 2º, 6º, 7º e 8º'
  };

  var INSS_2025 = {
    faixas: [{ ate: 1518.00, aliquota: 0.075 }, { ate: 2793.88, aliquota: 0.09 }, { ate: 4190.83, aliquota: 0.12 }, { ate: 8157.41, aliquota: 0.14 }],
    teto: 8157.41
  };
  var INSS_2026 = {
    faixas: [{ ate: 1621.00, aliquota: 0.075 }, { ate: 2902.84, aliquota: 0.09 }, { ate: 4354.27, aliquota: 0.12 }, { ate: 8475.55, aliquota: 0.14 }],
    teto: 8475.55
  };
  var IRRF_2024 = {
    faixas: [
      { ate: 2259.20, aliquota: 0, deduzir: 0 }, { ate: 2826.65, aliquota: 0.075, deduzir: 169.44 },
      { ate: 3751.05, aliquota: 0.15, deduzir: 381.44 }, { ate: 4664.68, aliquota: 0.225, deduzir: 662.77 },
      { ate: null, aliquota: 0.275, deduzir: 896.00 }
    ],
    dependente: 189.59, simplificado: 564.80, dispensaRetencao: 10.00
  };
  var IRRF_2025 = {
    faixas: [
      { ate: 2428.80, aliquota: 0, deduzir: 0 }, { ate: 2826.65, aliquota: 0.075, deduzir: 182.16 },
      { ate: 3751.05, aliquota: 0.15, deduzir: 394.16 }, { ate: 4664.68, aliquota: 0.225, deduzir: 675.49 },
      { ate: null, aliquota: 0.275, deduzir: 908.73 }
    ],
    dependente: 189.59, simplificado: 607.20, dispensaRetencao: 10.00
  };
  var SEM_REDUCAO = { ativa: false, limiteIsencao: 5000.00, reducaoMaxima: 312.89, limiteSuperior: 7350.00, constante: 978.62, coeficiente: 0.133145 };
  var REDUCAO_15270 = { ativa: true, limiteIsencao: 5000.00, reducaoMaxima: 312.89, limiteSuperior: 7350.00, constante: 978.62, coeficiente: 0.133145 };

  function versao(o) {
    return {
      id: o.id, nome: o.nome, vigenciaInicio: o.vigenciaInicio, vigenciaFim: o.vigenciaFim || null,
      status: 'oficial', embutida: true, publicadaEm: o.publicadaEm || null,
      fonte: o.fonte, salarioMinimo: o.salarioMinimo,
      inss: U.clonar(o.inss), irrf: U.clonar(o.irrf), reducao: U.clonar(o.reducao),
      percentuais: U.clonar(PERCENTUAIS_PADRAO), incidencias: U.clonar(INCIDENCIAS_PADRAO), noturno: U.clonar(NOTURNO_PADRAO),
      jornada: U.clonar(JORNADA_PADRAO)
    };
  }

  var VERSOES_OFICIAIS = [
    versao({
      id: 'oficial-2025-01', nome: 'Tabelas de janeiro a abril de 2025', vigenciaInicio: '2025-01', vigenciaFim: '2025-04',
      salarioMinimo: 1518.00, inss: INSS_2025, irrf: IRRF_2024, reducao: SEM_REDUCAO,
      fonte: 'INSS: Portaria Interministerial MPS/MF nº 6/2025 · IRRF: Lei 14.848/2024 · Salário mínimo: Decreto 12.342/2024'
    }),
    versao({
      id: 'oficial-2025-05', nome: 'Tabelas de maio a dezembro de 2025', vigenciaInicio: '2025-05', vigenciaFim: '2025-12',
      salarioMinimo: 1518.00, inss: INSS_2025, irrf: IRRF_2025, reducao: SEM_REDUCAO,
      fonte: 'INSS: Portaria Interministerial MPS/MF nº 6/2025 · IRRF: MP 1.294/2025, convertida na Lei 15.191/2025'
    }),
    versao({
      id: 'oficial-2026-01', nome: 'Tabelas de 2026', vigenciaInicio: '2026-01', vigenciaFim: null,
      salarioMinimo: 1621.00, inss: INSS_2026, irrf: IRRF_2025, reducao: REDUCAO_15270,
      fonte: 'INSS: Portaria Interministerial MPS/MF nº 13/2026 · IRRF: Lei 15.191/2025 e redução da Lei 15.270/2025 (art. 3º-A da Lei 9.250/1995) · Salário mínimo: Decreto 12.797/2025'
    })
  ];

  /** Versões utilizáveis em cálculo: oficiais e publicadas (rascunhos ficam de fora). */
  function ativas(extras) {
    return VERSOES_OFICIAIS.concat((extras || []).filter(function (v) { return v.status === 'publicada'; }));
  }

  /**
   * Escolhe a versão vigente para a competência. Entre as que cobrem a
   * competência, vale a de início mais recente; no empate, a publicada mais
   * recentemente no painel prevalece sobre a embutida.
   */
  function resolver(comp, extras) {
    var lista = ativas(extras);
    var cobrem = lista.filter(function (v) {
      return v.vigenciaInicio <= comp && (!v.vigenciaFim || comp <= v.vigenciaFim);
    });
    var aviso = null;
    if (!cobrem.length) {
      // fora de qualquer vigência: usa a mais próxima e avisa
      var antes = lista.filter(function (v) { return v.vigenciaInicio <= comp; });
      cobrem = antes.length ? antes : lista.slice();
      cobrem.sort(function (a, b) { return a.vigenciaInicio < b.vigenciaInicio ? 1 : -1; });
      if (!antes.length) cobrem.reverse();
      aviso = 'Não há tabela cadastrada para ' + U.compBR(comp) + '. Foi usada a versão "' + cobrem[0].nome + '". Cadastre a tabela correta no painel de parâmetros.';
      return { versao: cobrem[0], aviso: aviso };
    }
    cobrem.sort(function (a, b) {
      if (a.vigenciaInicio !== b.vigenciaInicio) return a.vigenciaInicio < b.vigenciaInicio ? 1 : -1;
      var pa = a.embutida ? '' : (a.publicadaEm || ''), pb = b.embutida ? '' : (b.publicadaEm || '');
      return pa < pb ? 1 : pa > pb ? -1 : 0;
    });
    return { versao: cobrem[0], aviso: null };
  }

  function rotuloVigencia(v) {
    return U.compBR(v.vigenciaInicio) + (v.vigenciaFim ? ' a ' + U.compBR(v.vigenciaFim) : ' em diante');
  }

  /** Imposto de uma base pela tabela (para checar continuidade das faixas). */
  function impostoTabela(base, faixas) {
    for (var i = 0; i < faixas.length; i++) {
      var f = faixas[i];
      if (f.ate == null || base <= f.ate + 1e-9) return Math.max(0, base * f.aliquota - f.deduzir);
    }
    return 0;
  }

  /**
   * Validação antes da publicação. Retorna { erros: [], alertas: [] }.
   * Erros impedem a publicação; alertas pedem conferência.
   */
  function validar(v) {
    var erros = [], alertas = [];
    function erro(m) { erros.push(m); }
    if (!v.nome || !String(v.nome).trim()) erro('Dê um nome à versão.');
    if (!U.lerComp(v.vigenciaInicio)) erro('Informe a vigência inicial (mês/ano).');
    if (v.vigenciaFim && !U.lerComp(v.vigenciaFim)) erro('Vigência final inválida.');
    if (v.vigenciaFim && v.vigenciaInicio && v.vigenciaFim < v.vigenciaInicio) erro('A vigência final é anterior à inicial.');
    if (!v.fonte || String(v.fonte).trim().length < 8) erro('Informe a fonte oficial (ato normativo, número e data).');
    if (!(v.salarioMinimo > 0)) erro('Salário mínimo deve ser maior que zero.');

    var fi = (v.inss && v.inss.faixas) || [];
    if (!fi.length) erro('Tabela do INSS sem faixas.');
    fi.forEach(function (f, i) {
      if (!(f.ate > 0)) erro('INSS, ' + (i + 1) + 'ª faixa: limite inválido.');
      if (!(f.aliquota > 0 && f.aliquota < 1)) erro('INSS, ' + (i + 1) + 'ª faixa: alíquota deve ficar entre 0% e 100%.');
      if (i && !(f.ate > fi[i - 1].ate)) erro('INSS: os limites das faixas devem ser crescentes.');
      if (i && !(f.aliquota >= fi[i - 1].aliquota)) alertas.push('INSS: alíquota da ' + (i + 1) + 'ª faixa menor que a anterior.');
    });
    if (fi.length && Math.abs((v.inss.teto || 0) - fi[fi.length - 1].ate) > 0.005) erro('INSS: o teto deve ser igual ao limite da última faixa.');
    if (fi.length && v.salarioMinimo && Math.abs(fi[0].ate - v.salarioMinimo) > 0.005) alertas.push('INSS: a 1ª faixa normalmente termina no salário mínimo (' + U.brl(v.salarioMinimo) + ').');

    var fr = (v.irrf && v.irrf.faixas) || [];
    if (fr.length < 2) erro('Tabela do IRRF precisa de pelo menos duas faixas.');
    fr.forEach(function (f, i) {
      var ultima = i === fr.length - 1;
      if (!ultima && !(f.ate > 0)) erro('IRRF, ' + (i + 1) + 'ª faixa: limite inválido.');
      if (ultima && f.ate != null) erro('IRRF: a última faixa deve ser "acima de" (sem limite).');
      if (!(f.aliquota >= 0 && f.aliquota < 1)) erro('IRRF, ' + (i + 1) + 'ª faixa: alíquota inválida.');
      if (!(f.deduzir >= 0)) erro('IRRF, ' + (i + 1) + 'ª faixa: parcela a deduzir inválida.');
      if (i && !ultima && !(f.ate > fr[i - 1].ate)) erro('IRRF: os limites das faixas devem ser crescentes.');
      if (i && !(f.aliquota > fr[i - 1].aliquota)) erro('IRRF: as alíquotas devem ser crescentes.');
    });
    // continuidade: na fronteira, as duas faixas vizinhas devem dar o mesmo imposto
    for (var i = 0; i < fr.length - 1; i++) {
      var lim = fr[i].ate;
      if (!(lim > 0)) continue;
      var a = lim * fr[i].aliquota - fr[i].deduzir, b = lim * fr[i + 1].aliquota - fr[i + 1].deduzir;
      if (Math.abs(a - b) > 0.05) alertas.push('IRRF: a parcela a deduzir da ' + (i + 2) + 'ª faixa não fecha com o limite de ' + U.brl(lim) + ' (diferença de ' + U.brl(Math.abs(a - b)) + '). Confira a tabela.');
    }
    if (!(v.irrf && v.irrf.dependente >= 0)) erro('Dedução por dependente inválida.');
    if (!(v.irrf && v.irrf.simplificado >= 0)) erro('Desconto simplificado inválido.');
    if (!(v.irrf && v.irrf.dispensaRetencao >= 0)) erro('Valor de dispensa de retenção inválido.');

    var r = v.reducao || {};
    if (r.ativa) {
      ['limiteIsencao', 'reducaoMaxima', 'limiteSuperior', 'constante', 'coeficiente'].forEach(function (k) {
        if (!(r[k] > 0)) erro('Redução do IR: "' + k + '" deve ser maior que zero.');
      });
      if (r.limiteSuperior <= r.limiteIsencao) erro('Redução do IR: o limite superior deve ser maior que o limite de isenção.');
      var noLimite = r.constante - r.coeficiente * r.limiteSuperior;
      if (Math.abs(noLimite) > 0.05) alertas.push('Redução do IR: a fórmula não zera no limite superior (' + U.brl(noLimite) + ').');
    }

    var p = v.percentuais || {};
    if (!(p.fgts > 0 && p.fgts < 1)) erro('Percentual do FGTS inválido.');
    if (!(p.valeTransporteMax > 0 && p.valeTransporteMax < 1)) erro('Limite do vale-transporte inválido.');
    if (!(p.margemConsignavel > 0 && p.margemConsignavel < 1)) erro('Margem consignável inválida.');

    var n = v.noturno || {};
    ['urbano', 'ruralLavoura', 'ruralPecuaria'].forEach(function (k) {
      var c = n[k];
      var nome = { urbano: 'urbano', ruralLavoura: 'rural (lavoura)', ruralPecuaria: 'rural (pecuária)' }[k];
      if (!c) { erro('Adicional noturno ' + nome + ': parâmetros ausentes.'); return; }
      if (U.horaParaMin(c.inicio) == null || U.horaParaMin(c.fim) == null) erro('Adicional noturno ' + nome + ': horário inválido.');
      if (!(c.minutosHora > 0 && c.minutosHora <= 60)) erro('Adicional noturno ' + nome + ': duração da hora noturna deve ficar entre 1 e 60 minutos.');
      if (!(c.percentualMinimo >= 0 && c.percentualMinimo < 5)) erro('Adicional noturno ' + nome + ': percentual mínimo inválido.');
    });
    var J = v.jornada;
    if (!J) erro('Parâmetros da redução de jornada ausentes.');
    else {
      [['anterior', 'jornada anterior'], ['fase42', '1ª etapa (42h)'], ['fase40', '2ª etapa (40h)']].forEach(function (x) {
        var f = J[x[0]];
        if (!f) { erro('Redução de jornada: ' + x[1] + ' ausente.'); return; }
        if (!(f.semanal > 0 && f.semanal <= 60)) erro('Redução de jornada, ' + x[1] + ': horas semanais inválidas.');
        if (!(f.diario > 0 && f.diario <= 12)) erro('Redução de jornada, ' + x[1] + ': limite diário inválido.');
        if (!(f.divisor > 0)) erro('Redução de jornada, ' + x[1] + ': divisor inválido.');
        if (x[0] !== 'anterior' && !/^\d{4}-\d{2}-\d{2}$/.test(f.inicio || '')) erro('Redução de jornada, ' + x[1] + ': data de início inválida (AAAA-MM-DD).');
        if (f.divisor && f.semanal && Math.abs(f.divisor - f.semanal * 5) > 0.01) alertas.push('Redução de jornada, ' + x[1] + ': divisor diferente de horas semanais × 5 (convenção da Súmula 431 do TST).');
      });
      if (J.fase42 && J.fase40 && J.fase40.inicio <= J.fase42.inicio) erro('Redução de jornada: a 2ª etapa deve começar depois da 1ª.');
      if (!(J.adicionalMinimo >= 0.5)) alertas.push('Adicional mínimo de horas extras abaixo de 50% (CF, art. 7º, XVI).');
    }
    return { erros: erros, alertas: alertas };
  }

  /** Esqueleto de rascunho a partir de uma versão existente. */
  function novoRascunho(base) {
    var v = U.clonar(base);
    v.id = 'v-' + Date.now().toString(36);
    v.nome = 'Nova versão (rascunho)';
    v.status = 'rascunho'; v.embutida = false; v.publicadaEm = null; v.criadaEm = new Date().toISOString();
    v.conferido = false;
    return v;
  }

  return {
    VERSOES_OFICIAIS: VERSOES_OFICIAIS, INCIDENCIAS_PADRAO: INCIDENCIAS_PADRAO, NOTURNO_PADRAO: NOTURNO_PADRAO, JORNADA_PADRAO: JORNADA_PADRAO,
    ativas: ativas, resolver: resolver, rotuloVigencia: rotuloVigencia, validar: validar, novoRascunho: novoRascunho,
    impostoTabela: impostoTabela
  };
});
