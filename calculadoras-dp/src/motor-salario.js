/*
 * MOTOR — CALCULADORA DE SALÁRIO LÍQUIDO
 * --------------------------------------
 * Funções puras, sem interface. Recebe as entradas e a versão de parâmetros
 * vigente na competência e devolve o demonstrativo completo com memória.
 *
 * Ordem: proventos → bases (conforme incidências) → INSS progressivo com teto →
 * IRRF (deduções legais × desconto simplificado, tabela, redução da Lei
 * 15.270/2025, dispensa de retenção) → demais descontos → líquido → FGTS.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'), require('./parametros.js'));
  else root.DPSalario = factory(root.DPUtil, root.DPParam);
})(typeof self !== 'undefined' ? self : this, function (U, Param) {
  'use strict';

  var r2 = U.r2, brl = U.brl;

  var PROVENTOS = [
    { campo: 'salario', descricao: 'Salário-base' },
    { campo: 'horasExtras', descricao: 'Horas extras' },
    { campo: 'dsrHorasExtras', descricao: 'DSR sobre horas extras' },
    { campo: 'adicionalNoturno', descricao: 'Adicional noturno' },
    { campo: 'dsrNoturno', descricao: 'DSR sobre adicional noturno' },
    { campo: 'insalubridade', descricao: 'Adicional de insalubridade' },
    { campo: 'periculosidade', descricao: 'Adicional de periculosidade' },
    { campo: 'comissoes', descricao: 'Comissões e gratificações' },
    { campo: 'outrosProventos', descricao: 'Outros proventos' }
  ];
  var DESCONTOS = [
    { campo: 'valeTransporte', descricao: 'Vale-transporte' },
    { campo: 'planoSaude', descricao: 'Plano de saúde' },
    { campo: 'valeAlimentacao', descricao: 'Vale-alimentação' },
    { campo: 'consignado', descricao: 'Empréstimo consignado' },
    { campo: 'outrosDescontos', descricao: 'Outros descontos' }
  ];

  /** INSS progressivo: soma exata faixa a faixa, arredondada ao final. */
  function calcularINSS(base, P) {
    var b = Math.max(0, r2(base));
    var limitada = Math.min(b, P.inss.teto);
    var anterior = 0, exato = 0;
    var faixas = P.inss.faixas.map(function (f, i) {
      var na = Math.max(0, Math.min(limitada, f.ate) - anterior);
      var c = na * f.aliquota;
      exato += c;
      var linha = { n: i + 1, de: i ? r2(anterior + 0.01) : 0, ate: f.ate, aliquota: f.aliquota, valorNaFaixa: r2(na), contribuicao: r2(c), exato: c };
      anterior = f.ate;
      return linha;
    });
    var faixaAtingida = 0;
    faixas.forEach(function (f) { if (f.valorNaFaixa > 0) faixaAtingida = f.n; });
    var aliqEfetiva = b > 0 ? r2(exato) / b : 0;
    return {
      base: b, baseLimitada: r2(limitada), teto: P.inss.teto, excedeTeto: b > P.inss.teto,
      valor: r2(exato), faixas: faixas, faixaAtingida: faixaAtingida, aliquotaEfetiva: aliqEfetiva
    };
  }

  function faixaIRRF(base, P) {
    var fx = P.irrf.faixas;
    for (var i = 0; i < fx.length; i++) {
      if (fx[i].ate == null || base <= fx[i].ate + 1e-9) return { n: i + 1, aliquota: fx[i].aliquota, deduzir: fx[i].deduzir, ate: fx[i].ate, de: i ? r2(fx[i - 1].ate + 0.01) : 0 };
    }
    var u = fx[fx.length - 1];
    return { n: fx.length, aliquota: u.aliquota, deduzir: u.deduzir, ate: null, de: r2(fx[fx.length - 2].ate + 0.01) };
  }
  function impostoPelaTabela(base, P) {
    var f = faixaIRRF(base, P);
    return { faixa: f, valor: Math.max(0, r2(base * f.aliquota - f.deduzir)) };
  }

  /** Redução da Lei 15.270/2025 (art. 3º-A da Lei 9.250/1995), sobre o rendimento tributável bruto. */
  function reducaoIR(rendimento, imposto, P) {
    var R = P.reducao || {};
    if (!R.ativa) return { valor: 0, regra: 'Sem redução nesta competência.' };
    if (imposto <= 0) return { valor: 0, regra: 'Sem imposto pela tabela; não há o que reduzir.' };
    if (rendimento <= R.limiteIsencao + 1e-9) {
      var v = Math.min(imposto, R.reducaoMaxima);
      return { valor: r2(v), regra: 'Rendimento tributável de até ' + brl(R.limiteIsencao) + ': redução de até ' + brl(R.reducaoMaxima) + ', limitada ao imposto (zera o IRRF).' };
    }
    if (rendimento <= R.limiteSuperior + 1e-9) {
      var formula = r2(R.constante - R.coeficiente * rendimento);
      var red = Math.max(0, Math.min(imposto, formula));
      return {
        valor: r2(red), formula: formula,
        regra: 'Rendimento entre ' + brl(R.limiteIsencao + 0.01) + ' e ' + brl(R.limiteSuperior) + ': ' + brl(R.constante) + ' − (' + U.numFlex(R.coeficiente, 6) + ' × ' + brl(rendimento) + ') = ' + brl(formula) + (red < formula ? ', limitada ao imposto' : '') + '.'
      };
    }
    return { valor: 0, regra: 'Rendimento acima de ' + brl(R.limiteSuperior) + ': sem redução.' };
  }

  function valor(e, campo) { var v = e[campo]; return v == null || v === '' || !isFinite(v) ? 0 : +v; }

  function incid(e, P, campo) {
    var base = (P.incidencias && P.incidencias[campo]) || Param.INCIDENCIAS_PADRAO[campo] || { inss: false, irrf: false, fgts: false };
    var o = e.incid && e.incid[campo];
    return { inss: o && o.inss != null ? !!o.inss : !!base.inss, irrf: o && o.irrf != null ? !!o.irrf : !!base.irrf, fgts: o && o.fgts != null ? !!o.fgts : !!base.fgts };
  }

  function validar(e) {
    var erros = [];
    if (!U.lerComp(e.competencia)) erros.push({ campo: 'competencia', msg: 'Informe a competência (mês/ano).' });
    if (e.salario == null || e.salario === '') erros.push({ campo: 'salario', msg: 'Informe o salário bruto mensal.' });
    else if (!isFinite(e.salario)) erros.push({ campo: 'salario', msg: 'Valor inválido.' });
    else if (e.salario <= 0) erros.push({ campo: 'salario', msg: 'O salário deve ser maior que zero.' });
    PROVENTOS.concat(DESCONTOS).concat([{ campo: 'pensao' }, { campo: 'vtValor' }, { campo: 'vtCusto' }]).forEach(function (c) {
      if (c.campo === 'salario') return;
      var v = e[c.campo];
      if (v == null || v === '') return;
      if (!isFinite(v)) erros.push({ campo: c.campo, msg: 'Valor inválido.' });
      else if (v < 0) erros.push({ campo: c.campo, msg: 'Não use valores negativos.' });
    });
    if (e.temDependentes) {
      var d = e.dependentes;
      if (d == null || d === '' || !isFinite(d) || d < 1 || Math.floor(d) !== +d) erros.push({ campo: 'dependentes', msg: 'Informe um número inteiro de dependentes (1 ou mais).' });
      else if (d > 30) erros.push({ campo: 'dependentes', msg: 'Quantidade de dependentes fora do esperado.' });
    }
    if (e.vtModo === 'percentual') {
      var p = e.vtPercentual;
      if (p != null && p !== '' && (!isFinite(p) || p < 0 || p > 100)) erros.push({ campo: 'vtPercentual', msg: 'Percentual entre 0 e 100.' });
    }
    return erros;
  }

  function calcular(e, P) {
    var erros = validar(e);
    var res = { tipo: 'salario', ok: !erros.length, erros: erros, alertas: [], entradas: U.clonar(e), competencia: e.competencia };
    if (!res.ok) return res;
    var alertas = res.alertas;
    res.parametros = { id: P.id, nome: P.nome, vigencia: Param.rotuloVigencia(P), fonte: P.fonte, status: P.status };

    /* ---------- proventos ---------- */
    var proventos = PROVENTOS.map(function (p) {
      var v = r2(valor(e, p.campo)), inc = incid(e, P, p.campo);
      return { campo: p.campo, descricao: p.descricao, valor: v, inss: inc.inss, irrf: inc.irrf, fgts: inc.fgts };
    }).filter(function (p) { return p.campo === 'salario' || p.valor > 0; });
    var totalProventos = r2(proventos.reduce(function (s, p) { return s + p.valor; }, 0));
    var salarioBase = proventos[0].valor;
    var adicionais = r2(totalProventos - salarioBase);

    /* ---------- descontos informados ---------- */
    var vt = { modo: e.vtModo === 'valor' ? 'valor' : 'percentual' };
    if (vt.modo === 'percentual') {
      vt.percentual = (e.vtPercentual == null || e.vtPercentual === '' ? 0 : +e.vtPercentual) / 100;
      vt.calculado = r2(salarioBase * vt.percentual);
      vt.custo = e.vtCusto ? r2(+e.vtCusto) : null;
      vt.valor = vt.custo != null && vt.custo < vt.calculado ? vt.custo : vt.calculado;
      vt.referencia = vt.percentual ? U.pct(vt.percentual) + ' do salário-base' + (vt.custo != null && vt.custo < vt.calculado ? ' (limitado ao custo)' : '') : '';
    } else {
      vt.valor = r2(valor(e, 'vtValor'));
      vt.referencia = 'valor informado';
    }
    var limiteVT = r2(salarioBase * P.percentuais.valeTransporteMax);
    if (vt.valor > limiteVT + 0.005) alertas.push({ tipo: 'atencao', msg: 'O desconto de vale-transporte (' + brl(vt.valor) + ') passa de ' + U.pct(P.percentuais.valeTransporteMax) + ' do salário-base (' + brl(limiteVT) + '), limite da Lei 7.418/1985.' });

    var descInformados = DESCONTOS.map(function (d) {
      var v = d.campo === 'valeTransporte' ? vt.valor : r2(valor(e, d.campo));
      var inc = incid(e, P, d.campo);
      return { campo: d.campo, descricao: d.descricao, valor: v, reduzInss: inc.inss, reduzIrrf: inc.irrf, reduzFgts: inc.fgts, referencia: d.campo === 'valeTransporte' ? vt.referencia : '' };
    }).filter(function (d) { return d.valor > 0; });

    function soma(lista, chave, filtro) { return r2(lista.reduce(function (s, x) { return s + (x[filtro] ? x[chave] : 0); }, 0)); }

    /* ---------- bases ---------- */
    var baseInssBruta = soma(proventos, 'valor', 'inss') - soma(descInformados, 'valor', 'reduzInss');
    var baseFgtsBruta = soma(proventos, 'valor', 'fgts') - soma(descInformados, 'valor', 'reduzFgts');
    var rendTrib = soma(proventos, 'valor', 'irrf') - soma(descInformados, 'valor', 'reduzIrrf');

    /* ---------- INSS ---------- */
    var inss = calcularINSS(Math.max(0, baseInssBruta), P);
    res.inss = inss;
    if (inss.excedeTeto) alertas.push({ tipo: 'info', msg: 'A base do INSS (' + brl(inss.base) + ') passa do teto de ' + brl(P.inss.teto) + '; a contribuição fica limitada a ' + brl(inss.valor) + '.' });

    /* ---------- IRRF ---------- */
    var qtdDep = e.temDependentes ? Math.max(0, Math.floor(e.dependentes || 0)) : 0;
    var pensao = r2(valor(e, 'pensao'));
    var rend = r2(Math.max(0, rendTrib));
    var dedDep = r2(qtdDep * P.irrf.dependente);
    var legal = r2(inss.valor + dedDep + pensao);
    var simp = Math.min(P.irrf.simplificado, rend);
    var calcOpcao = function (deducao) {
      var base = r2(Math.max(0, rend - deducao));
      var t = impostoPelaTabela(base, P);
      var red = reducaoIR(rend, t.valor, P);
      var apos = r2(t.valor - red.valor);
      return { deducao: deducao, base: base, faixa: t.faixa, impostoTabela: t.valor, reducao: red, imposto: apos };
    };
    var opLegal = calcOpcao(legal), opSimp = calcOpcao(r2(simp));
    var usaSimp = opSimp.imposto < opLegal.imposto || (opSimp.imposto === opLegal.imposto && opSimp.deducao > opLegal.deducao);
    var escolhida = usaSimp ? opSimp : opLegal;
    var dispensado = escolhida.imposto > 0 && escolhida.imposto <= P.irrf.dispensaRetencao + 1e-9;
    var irrfValor = dispensado ? 0 : escolhida.imposto;
    res.irrf = {
      rendimento: rend, dependentes: qtdDep, valorPorDependente: P.irrf.dependente, deducaoDependentes: dedDep, pensao: pensao,
      deducoesLegais: legal, simplificado: P.irrf.simplificado, opcao: usaSimp ? 'simplificado' : 'legal',
      legal: opLegal, simplificadoCalc: opSimp, deducaoAplicada: escolhida.deducao, base: escolhida.base, faixa: escolhida.faixa,
      impostoTabela: escolhida.impostoTabela, reducao: escolhida.reducao, dispensado: dispensado,
      dispensaLimite: P.irrf.dispensaRetencao, valor: irrfValor
    };
    if (dispensado) alertas.push({ tipo: 'info', msg: 'IRRF calculado de ' + brl(escolhida.imposto) + ' não é retido: valor igual ou inferior a ' + brl(P.irrf.dispensaRetencao) + ' (Lei 9.430/1996, art. 67).' });
    if (pensao > 0 && usaSimp) alertas.push({ tipo: 'info', msg: 'O desconto simplificado foi mais vantajoso e substitui todas as deduções legais, inclusive a pensão alimentícia, na base do IRRF. A pensão continua descontada do salário.' });
    if (pensao > 0 && qtdDep > 0) alertas.push({ tipo: 'atencao', msg: 'Quem recebe pensão alimentícia não pode ser deduzido também como dependente do mesmo contribuinte. Confira se os dependentes informados não são os alimentandos.' });

    /* ---------- descontos ---------- */
    var descontos = [{ campo: 'inss', descricao: 'INSS', valor: inss.valor, referencia: inss.base > 0 ? U.pct(inss.aliquotaEfetiva, 2) + ' efetiva' : '' }];
    descontos.push({ campo: 'irrf', descricao: 'IRRF', valor: irrfValor, referencia: irrfValor ? U.pct(escolhida.faixa.aliquota) + (escolhida.reducao.valor ? ' − redução' : '') : (dispensado ? 'retenção dispensada' : 'isento') });
    if (pensao > 0) descontos.push({ campo: 'pensao', descricao: 'Pensão alimentícia', valor: pensao, referencia: 'dedutível no IRRF' });
    descInformados.forEach(function (d) { descontos.push(d); });
    var totalDescontos = r2(descontos.reduce(function (s, d) { return s + d.valor; }, 0));
    var outrosDescontos = r2(totalDescontos - inss.valor - irrfValor);
    var liquido = r2(totalProventos - totalDescontos);
    if (liquido < 0) alertas.push({ tipo: 'erro', msg: 'Os descontos superam os proventos: o líquido ficou negativo. Revise os valores informados.' });

    /* ---------- margem consignável ---------- */
    var consig = r2(valor(e, 'consignado'));
    if (consig > 0) {
      var disponivel = r2(totalProventos - inss.valor - irrfValor - pensao);
      var margem = r2(disponivel * P.percentuais.margemConsignavel);
      res.consignado = { valor: consig, disponivel: disponivel, margem: margem };
      if (consig > margem + 0.005) alertas.push({ tipo: 'atencao', msg: 'O consignado (' + brl(consig) + ') passa da margem de ' + U.pct(P.percentuais.margemConsignavel) + ' da remuneração disponível (' + brl(margem) + '), conforme a Lei 10.820/2003.' });
    }

    if (valor(e, 'insalubridade') > 0 && valor(e, 'periculosidade') > 0) alertas.push({ tipo: 'juridico', msg: 'Insalubridade e periculosidade foram informadas juntas. A CLT (art. 193, § 2º) e a jurisprudência do TST não admitem o pagamento cumulativo: o empregado opta por um deles.' });
    if (salarioBase < P.salarioMinimo && salarioBase > 0) alertas.push({ tipo: 'info', msg: 'Salário-base abaixo do salário mínimo de ' + brl(P.salarioMinimo) + '. Confira se a jornada é parcial ou se o valor é proporcional.' });

    /* ---------- FGTS ---------- */
    var baseFgts = r2(Math.max(0, baseFgtsBruta));
    res.fgts = { base: baseFgts, aliquota: P.percentuais.fgts, valor: r2(baseFgts * P.percentuais.fgts) };

    res.vt = vt;
    res.proventos = proventos;
    res.descontos = descontos;
    res.totais = {
      salarioBase: salarioBase, adicionais: adicionais, proventos: totalProventos, baseInss: inss.base, inss: inss.valor,
      deducaoDependentes: dedDep, baseIrrf: escolhida.base, irrf: irrfValor, outrosDescontos: outrosDescontos,
      descontos: totalDescontos, liquido: liquido, fgts: res.fgts.valor
    };
    res.composicao = [
      { chave: 'liquido', rotulo: 'Salário líquido', valor: Math.max(0, liquido) },
      { chave: 'inss', rotulo: 'INSS', valor: inss.valor },
      { chave: 'irrf', rotulo: 'IRRF', valor: irrfValor },
      { chave: 'outros', rotulo: 'Outros descontos', valor: outrosDescontos }
    ];
    res.fundamentos = [
      'INSS: alíquotas progressivas por faixa (EC 103/2019, art. 28) e tabela da ' + (P.fonte.split('·')[0] || '').replace('INSS:', '').trim() + '; salário de contribuição conforme Lei 8.212/1991, art. 28.',
      'IRRF: Lei 7.713/1988 e Lei 9.250/1995 (art. 4º, deduções; desconto simplificado mensal), tabela progressiva mensal' + (P.reducao && P.reducao.ativa ? ' e redução do art. 3º-A incluída pela Lei 15.270/2025' : '') + '. Retenção até ' + brl(P.irrf.dispensaRetencao) + ' dispensada (Lei 9.430/1996, art. 67).',
      'Pensão alimentícia judicial ou por escritura pública: dedutível da base do IRRF (Lei 9.250/1995, art. 4º, II).',
      'FGTS: depósito de ' + U.pct(P.percentuais.fgts) + ' da remuneração, a cargo do empregador, sem desconto do empregado (Lei 8.036/1990, art. 15).',
      'Vale-transporte: participação do empregado limitada a ' + U.pct(P.percentuais.valeTransporteMax) + ' do salário básico (Lei 7.418/1985, art. 4º; Decreto 10.854/2021, art. 112).',
      'Descontos no salário: CLT, art. 462. Consignado: Lei 10.820/2003.'
    ];
    return res;
  }

  return { PROVENTOS: PROVENTOS, DESCONTOS: DESCONTOS, calcular: calcular, calcularINSS: calcularINSS, impostoPelaTabela: impostoPelaTabela, reducaoIR: reducaoIR, faixaIRRF: faixaIRRF, validar: validar, incid: incid };
});
