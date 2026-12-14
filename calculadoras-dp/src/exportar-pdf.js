/*
 * RELATÓRIO PDF (A4) — Calculadoras Trabalhistas
 * Monta o demonstrativo com a biblioteca pdf-lib (injetada pelo chamador):
 * cabeçalho, dados, quadro de totais, demonstrativo, memória de cálculo,
 * alertas, fundamentação legal e rodapé com competência e versão dos
 * parâmetros. Fontes padrão Helvetica (WinAnsi). Mesmo desenho da
 * Calculadora de Rescisão.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else root.DPPdf = factory(root.DPUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  var brl = U.brl;
  var A4 = [595.28, 841.89];
  var M = { esq: 40, dir: 40, topo: 42, base: 52 };
  var LARG = A4[0] - M.esq - M.dir;
  var CORES = {
    marinho: '#1C3557', tinta: '#1E2733', suave: '#5B6778', linha: '#C9D2DE', faixa: '#EEF2F7',
    faixa2: '#E1E8F2', ambarFundo: '#FFF1D6', ambarTexto: '#7A4A00', branco: '#FFFFFF', vermelho: '#9B2C2C'
  };
  function cor(hex) { var n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }

  async function documento(PDFLib, meta) {
    var C = {};
    Object.keys(CORES).forEach(function (k) { var c = cor(CORES[k]); C[k] = PDFLib.rgb(c[0], c[1], c[2]); });
    var doc = await PDFLib.PDFDocument.create();
    doc.setTitle(meta.titulo); doc.setCreator('Calculadoras Trabalhistas'); doc.setLanguage('pt-BR');
    var F = {
      reg: await doc.embedFont(PDFLib.StandardFonts.Helvetica),
      neg: await doc.embedFont(PDFLib.StandardFonts.HelveticaBold),
      ita: await doc.embedFont(PDFLib.StandardFonts.HelveticaOblique)
    };
    var suportados = {};
    F.reg.getCharacterSet().forEach(function (cp) { suportados[cp] = true; });
    var TROCAS = { '−': '-', '≤': '<=', '≥': '>=', '→': '->', '×': 'x', '÷': '/', ' ': ' ', ' ': ' ', ' ': ' ', '‑': '-' };
    function limpa(t) {
      t = String(t == null ? '' : t);
      var s = '';
      for (var i = 0; i < t.length; i++) {
        var ch = t[i];
        if (TROCAS[ch] != null) { s += TROCAS[ch]; continue; }
        var cp = t.codePointAt(i);
        if (cp > 0xffff) i++;
        s += suportados[cp] || ch === '\n' ? ch : '?';
      }
      return s;
    }
    function larg(t, fonte, tam) { return fonte.widthOfTextAtSize(limpa(t), tam); }
    function quebra(texto, fonte, tam, max) {
      var linhas = [];
      String(texto == null ? '' : texto).split('\n').forEach(function (par) {
        var palavras = par.split(/\s+/).filter(Boolean), atual = '';
        palavras.forEach(function (p) {
          var tent = atual ? atual + ' ' + p : p;
          if (larg(tent, fonte, tam) <= max || !atual) atual = tent;
          else { linhas.push(atual); atual = p; }
        });
        linhas.push(atual);
      });
      return linhas;
    }
    var pagina, y, paginas = [];
    function texto(t, x, yy, fonte, tam, corT, op) {
      op = op || {};
      var s = limpa(t);
      var w = fonte.widthOfTextAtSize(s, tam);
      if (op.espaco) {
        var cx = x;
        for (var i = 0; i < s.length; i++) { pagina.drawText(s[i], { x: cx, y: yy, size: tam, font: fonte, color: corT }); cx += fonte.widthOfTextAtSize(s[i], tam) + op.espaco; }
        return;
      }
      var px = op.alinhar === 'dir' ? x - w : op.alinhar === 'centro' ? x - w / 2 : x;
      pagina.drawText(s, { x: px, y: yy, size: tam, font: fonte, color: corT || C.tinta });
    }
    function novaPagina(primeira) {
      pagina = doc.addPage(A4);
      paginas.push(pagina);
      if (primeira) {
        pagina.drawRectangle({ x: 0, y: A4[1] - 84, width: A4[0], height: 84, color: C.marinho });
        texto('SIMULAÇÃO', M.esq, A4[1] - 30, F.neg, 8, C.faixa2, { espaco: 1.2 });
        texto(meta.titulo, M.esq, A4[1] - 52, F.neg, 19, C.branco);
        texto(meta.subtitulo, M.esq, A4[1] - 70, F.reg, 8.5, C.faixa2);
        texto('Gerada em ' + U.dataHora(), A4[0] - M.dir, A4[1] - 30, F.reg, 8, C.faixa2, { alinhar: 'dir' });
        y = A4[1] - 84 - 18;
      } else {
        texto(meta.titulo, M.esq, A4[1] - 28, F.neg, 8.5, C.marinho);
        texto(meta.competencia, A4[0] - M.dir, A4[1] - 28, F.reg, 8.5, C.suave, { alinhar: 'dir' });
        pagina.drawLine({ start: { x: M.esq, y: A4[1] - 34 }, end: { x: A4[0] - M.dir, y: A4[1] - 34 }, thickness: 0.6, color: C.linha });
        y = A4[1] - M.topo - 10;
      }
    }
    function garante(h) { if (y - h < M.base) novaPagina(false); }
    function paragrafo(t, op) {
      op = op || {};
      var fonte = op.fonte || F.reg, tam = op.tam || 8.5, x = op.x || M.esq, max = op.max || LARG, lh = tam * 1.38;
      quebra(t, fonte, tam, max).forEach(function (ln) { garante(lh); texto(ln, x, y - tam, fonte, tam, op.cor || C.tinta); y -= lh; });
    }
    function secao(titulo) {
      garante(86);
      y -= 10;
      texto(titulo.toUpperCase(), M.esq, y - 9, F.neg, 9, C.marinho, { espaco: 0.6 });
      y -= 14;
      pagina.drawLine({ start: { x: M.esq, y: y }, end: { x: A4[0] - M.dir, y: y }, thickness: 1.2, color: C.marinho });
      y -= 8;
    }
    function tabela(colunas, linhas, op) {
      op = op || {};
      var tam = op.tam || 8.5, padX = 5, padY = 4;
      var soma = colunas.reduce(function (s, c) { return s + c.w; }, 0);
      var xs = [], x = M.esq;
      colunas.forEach(function (c) { xs.push(x); c.px = c.w / soma * LARG; x += c.px; });
      function cab() {
        var h = tam + padY * 2 + 1;
        garante(h + 16);
        pagina.drawRectangle({ x: M.esq, y: y - h, width: LARG, height: h, color: C.marinho });
        colunas.forEach(function (c, i) {
          var tx = c.alinhar === 'dir' ? xs[i] + c.px - padX : c.alinhar === 'centro' ? xs[i] + c.px / 2 : xs[i] + padX;
          texto(c.titulo, tx, y - h + padY + 1.5, F.neg, tam - 0.5, C.branco, { alinhar: c.alinhar });
        });
        y -= h;
      }
      cab();
      linhas.forEach(function (ln, idx) {
        var tipo = ln.tipo || 'normal';
        var fonteBase = tipo === 'total' || tipo === 'destaque' ? F.neg : tipo === 'suave' ? F.ita : F.reg;
        var tamL = tipo === 'destaque' ? tam + 1.5 : tam;
        var conteudo = ln.c.map(function (val, i) { return quebra(val == null ? '' : val, fonteBase, tamL, colunas[i].px - padX * 2); });
        var nl = Math.max.apply(null, conteudo.map(function (l) { return l.length; }));
        var h = nl * tamL * 1.3 + padY * 2;
        if (y - h < M.base) { novaPagina(false); cab(); }
        if (tipo === 'total') pagina.drawRectangle({ x: M.esq, y: y - h, width: LARG, height: h, color: C.faixa2 });
        else if (tipo === 'destaque') pagina.drawRectangle({ x: M.esq, y: y - h, width: LARG, height: h, color: C.marinho });
        else if (op.zebra && idx % 2) pagina.drawRectangle({ x: M.esq, y: y - h, width: LARG, height: h, color: C.faixa });
        var corT = tipo === 'destaque' ? C.branco : tipo === 'suave' ? C.suave : C.tinta;
        conteudo.forEach(function (lin, i) {
          var c = colunas[i];
          lin.forEach(function (t, k) {
            var ty = y - padY - tamL - k * tamL * 1.3 + 1.5;
            var tx = c.alinhar === 'dir' ? xs[i] + c.px - padX : c.alinhar === 'centro' ? xs[i] + c.px / 2 : xs[i] + padX;
            texto(t, tx, ty, fonteBase, tamL, corT, { alinhar: c.alinhar });
          });
        });
        if (tipo !== 'destaque' && tipo !== 'total') pagina.drawLine({ start: { x: M.esq, y: y - h }, end: { x: A4[0] - M.dir, y: y - h }, thickness: 0.4, color: C.linha });
        y -= h;
      });
      y -= op.depois == null ? 6 : op.depois;
    }
    function pares(lista) {
      var colW = (LARG - 16) / 2;
      for (var i = 0; i < lista.length; i += 2) {
        var duo = [lista[i], lista[i + 1]].filter(Boolean);
        var lp = duo.map(function (p) { return quebra(p[1], F.neg, 9, colW); });
        var hp = 12 + Math.max.apply(null, lp.map(function (l) { return l.length; })) * 11.5 + 4;
        garante(hp);
        duo.forEach(function (p, k) {
          var x0 = M.esq + k * (colW + 16);
          texto(p[0], x0, y - 8, F.reg, 7.5, C.suave);
          lp[k].forEach(function (ln, j) { texto(ln, x0, y - 20 - j * 11.5, F.neg, 9, C.tinta); });
        });
        y -= hp;
        pagina.drawLine({ start: { x: M.esq, y: y + 1 }, end: { x: A4[0] - M.dir, y: y + 1 }, thickness: 0.3, color: C.linha });
        y -= 3;
      }
    }
    function caixas(lista) {
      y -= 8; garante(70);
      var cw = (LARG - 8 * (lista.length - 1)) / lista.length;
      lista.forEach(function (cx, k) {
        var x0 = M.esq + k * (cw + 8);
        pagina.drawRectangle({ x: x0, y: y - 46, width: cw, height: 46, color: cx[2] ? C.marinho : C.faixa });
        texto(cx[0], x0 + 10, y - 15, F.reg, 7.5, cx[2] ? C.faixa2 : C.suave);
        texto(cx[1], x0 + 10, y - 35, F.neg, 14, cx[2] ? C.branco : C.tinta);
      });
      y -= 54;
    }
    function aviso(linhas, ambar) {
      var ls = [];
      linhas.forEach(function (t, i) { quebra(t, i ? F.reg : F.neg, 8.5, LARG - 24).forEach(function (q) { ls.push([q, i ? F.reg : F.neg]); }); });
      var h = ls.length * 11.5 + 12;
      garante(h);
      pagina.drawRectangle({ x: M.esq, y: y - h, width: LARG, height: h, color: ambar ? C.ambarFundo : C.faixa });
      pagina.drawRectangle({ x: M.esq, y: y - h, width: 3, height: h, color: ambar ? C.ambarTexto : C.marinho });
      ls.forEach(function (ln, i) { texto(ln[0], M.esq + 12, y - 15 - i * 11.5, ln[1], 8.5, ambar ? C.ambarTexto : C.tinta); });
      y -= h + 6;
    }
    function memoria(itens) {
      itens.forEach(function (it) {
        garante(30);
        texto(it[0], M.esq, y - 9, F.neg, 8.8, C.tinta);
        if (it[2] != null) texto(it[2], A4[0] - M.dir, y - 9, F.neg, 8.8, C.tinta, { alinhar: 'dir' });
        y -= 13;
        paragrafo(it[1], { tam: 8.2, x: M.esq + 12, max: LARG - 12 });
        y -= 3;
      });
    }
    function finalizar(res) {
      var ROT = { atencao: 'Atenção', juridico: 'Jurídico', info: 'Informação', erro: 'Erro' };
      if (res.alertas.length) {
        secao('Alertas');
        res.alertas.forEach(function (a) { paragrafo((ROT[a.tipo] || 'Aviso') + ': ' + a.msg, { tam: 8.2, cor: a.tipo === 'atencao' || a.tipo === 'erro' ? C.ambarTexto : C.tinta }); y -= 2; });
      }
      secao('Fundamentação legal');
      res.fundamentos.forEach(function (f) { paragrafo('• ' + f, { tam: 8, cor: C.tinta }); y -= 1; });
      secao('Premissas e parâmetros');
      paragrafo('Competência: ' + U.compBR(res.competencia) + '. Versão dos parâmetros: ' + res.parametros.nome + ' (' + res.parametros.vigencia + (res.parametros.status === 'oficial' ? ', embutida' : ', cadastrada no painel') + '). Fontes: ' + res.parametros.fonte + '.', { tam: 8 });
      y -= 4;
      paragrafo('Resultado de caráter de simulação. Valores arredondados a centavos (meio para cima). Situações específicas podem depender do contrato de trabalho, de acordos e convenções coletivas, de afastamentos e de outras particularidades não informadas.', { tam: 8, fonte: F.ita, cor: C.suave });
      var total = paginas.length;
      paginas.forEach(function (pg, i) {
        pagina = pg;
        texto('Simulação · ' + meta.titulo + ' · competência ' + meta.competencia + ' · parâmetros: ' + res.parametros.nome, M.esq, 26, F.reg, 7, C.suave);
        texto((i + 1) + '/' + total, A4[0] - M.dir, 26, F.reg, 7, C.suave, { alinhar: 'dir' });
      });
      return doc.save();
    }
    novaPagina(true);
    return { F: F, C: C, secao: secao, tabela: tabela, pares: pares, caixas: caixas, aviso: aviso, paragrafo: paragrafo, memoria: memoria, finalizar: finalizar, espaco: function (d) { y -= d; } };
  }

  function statusAviso(D, res) {
    var at = res.alertas.filter(function (a) { return a.tipo === 'atencao' || a.tipo === 'erro'; }).length;
    D.aviso(['SIMULAÇÃO com base nos dados informados' + (at ? ' — há ' + at + ' alerta(s) de atenção' : ''),
      'Competência ' + U.compExtenso(res.competencia) + ' · parâmetros "' + res.parametros.nome + '". A conferência final deve considerar o contrato, a norma coletiva e o histórico do empregado.'], at > 0);
  }

  /* ---------- Salário líquido ---------- */
  async function salario(res, PDFLib) {
    var D = await documento(PDFLib, { titulo: 'Simulação de Salário Líquido', subtitulo: 'Tabelas INSS e IRRF de ' + res.parametros.vigencia + ' · documento de simulação, não substitui o contracheque', competencia: U.compBR(res.competencia) });
    statusAviso(D, res);
    var T = res.totais, I = res.irrf;
    D.secao('Dados da simulação');
    D.pares([
      ['Competência', U.compExtenso(res.competencia)], ['Parâmetros', res.parametros.nome + ' (' + res.parametros.vigencia + ')'],
      ['Dependentes para o IRRF', String(I.dependentes)], ['Dedução aplicada no IRRF', I.opcao === 'simplificado' ? 'Desconto simplificado mensal' : 'Deduções legais']
    ]);
    D.caixas([['Total de proventos', brl(T.proventos)], ['Total de descontos', brl(T.descontos)], ['Salário líquido', brl(T.liquido), true]]);
    D.paragrafo('Depósito estimado de FGTS: ' + brl(T.fgts) + ' (pago pelo empregador, não sai do salário).', { tam: 8, cor: D.C.suave });

    D.secao('Demonstrativo (contracheque)');
    var cols = [{ titulo: 'Descrição', w: 46 }, { titulo: 'Referência', w: 22, alinhar: 'centro' }, { titulo: 'Proventos', w: 16, alinhar: 'dir' }, { titulo: 'Descontos', w: 16, alinhar: 'dir' }];
    var lins = res.proventos.map(function (p) { return { c: [p.descricao, [p.inss ? 'INSS' : '', p.irrf ? 'IRRF' : '', p.fgts ? 'FGTS' : ''].filter(Boolean).join(' · ') || 'sem incidência', brl(p.valor), ''] }; });
    res.descontos.forEach(function (d) { lins.push({ c: [d.descricao, d.referencia || '', '', brl(d.valor)] }); });
    lins.push({ c: ['Totais', '', brl(T.proventos), brl(T.descontos)], tipo: 'total' });
    lins.push({ c: ['Salário líquido', '', '', brl(T.liquido)], tipo: 'destaque' });
    D.tabela(cols, lins);

    D.secao('Resumo');
    D.tabela([{ titulo: 'Descrição', w: 70 }, { titulo: 'Valor', w: 30, alinhar: 'dir' }], [
      ['Salário-base', T.salarioBase], ['Proventos adicionais', T.adicionais], ['Total de proventos', T.proventos], ['Base de cálculo INSS', T.baseInss],
      ['Desconto INSS', T.inss], ['Dedução por dependentes', T.deducaoDependentes], ['Base de cálculo IRRF', T.baseIrrf], ['Desconto IRRF', T.irrf],
      ['Outros descontos', T.outrosDescontos], ['Total de descontos', T.descontos]
    ].map(function (x) { return { c: [x[0], brl(x[1])] }; }).concat([{ c: ['Salário líquido', brl(T.liquido)], tipo: 'destaque' }, { c: ['Depósito estimado de FGTS', brl(T.fgts)], tipo: 'suave' }]), { zebra: true });

    D.secao('INSS — faixas utilizadas');
    var li = res.inss.faixas.map(function (f) { return { c: [f.n + 'ª faixa', f.n > 1 ? U.num(f.de) + ' a ' + U.num(f.ate) : 'até ' + U.num(f.ate), U.pct(f.aliquota), U.num(f.valorNaFaixa), U.num(f.exato, 4)], tipo: f.valorNaFaixa ? 'normal' : 'suave' }; });
    li.push({ c: ['INSS devido', 'base ' + brl(res.inss.base), '', '', brl(res.inss.valor)], tipo: 'total' });
    D.tabela([{ titulo: 'Faixa', w: 14 }, { titulo: 'Salário de contribuição', w: 30 }, { titulo: 'Alíquota', w: 12, alinhar: 'dir' }, { titulo: 'Na faixa', w: 20, alinhar: 'dir' }, { titulo: 'Contribuição', w: 24, alinhar: 'dir' }], li);

    D.secao('IRRF — deduções e redução');
    D.tabela([{ titulo: 'Opção', w: 28 }, { titulo: 'Dedução', w: 16, alinhar: 'dir' }, { titulo: 'Base', w: 16, alinhar: 'dir' }, { titulo: 'Alíquota', w: 10, alinhar: 'dir' }, { titulo: 'Tabela', w: 15, alinhar: 'dir' }, { titulo: 'Após redução', w: 15, alinhar: 'dir' }],
      [['Deduções legais', I.legal, I.opcao === 'legal'], ['Desconto simplificado', I.simplificadoCalc, I.opcao === 'simplificado']].map(function (x) {
        return { c: [x[0] + (x[2] ? ' (aplicada)' : ''), brl(x[1].deducao), brl(x[1].base), U.pct(x[1].faixa.aliquota), brl(x[1].impostoTabela), brl(x[1].imposto)], tipo: x[2] ? 'total' : 'normal' };
      }));
    D.memoria([
      ['Deduções legais', 'INSS ' + brl(res.inss.valor) + ' + ' + I.dependentes + ' dependente(s) × ' + brl(I.valorPorDependente) + ' + pensão alimentícia ' + brl(I.pensao) + ' = ' + brl(I.deducoesLegais) + '. Desconto simplificado: ' + brl(I.simplificado) + '.', null],
      ['Redução do imposto', I.reducao.regra + ' Redução aplicada: ' + brl(I.reducao.valor) + '.', null],
      ['IRRF descontado', brl(I.impostoTabela) + ' − ' + brl(I.reducao.valor) + (I.dispensado ? ' (até ' + brl(I.dispensaLimite) + ': retenção dispensada)' : '') + ' = ' + brl(I.valor) + '.', brl(I.valor)],
      ['FGTS', brl(res.fgts.base) + ' × ' + U.pct(res.fgts.aliquota) + ' = ' + brl(res.fgts.valor) + '.', brl(res.fgts.valor)]
    ]);
    return D.finalizar(res);
  }

  /* ---------- Adicional noturno ---------- */
  async function noturno(res, PDFLib) {
    var D = await documento(PDFLib, { titulo: 'Simulação de Adicional Noturno', subtitulo: res.config.fundamento + ' · documento de simulação', competencia: U.compBR(res.competencia) });
    statusAviso(D, res);
    var V = res.valores, J = res.jornada, S = res.dsr;
    D.secao('Dados da simulação');
    var p = [
      ['Competência', U.compExtenso(res.competencia)], ['Regime', ({ urbano: 'Urbano', ruralLavoura: 'Rural – lavoura', ruralPecuaria: 'Rural – pecuária', personalizado: 'Personalizado' })[res.config.regime]],
      ['Período noturno', res.config.inicio + ' às ' + res.config.fim], ['Hora noturna', res.reduzida ? U.numFlex(res.config.minutosHora, 2) + ' minutos (reduzida)' : '60 minutos'],
      ['Modalidade', res.modo === 'jornada' ? 'Por jornada' : 'Simplificada'], ['Divisor mensal', U.numFlex(V.divisor, 2) + ' horas']
    ];
    if (J) p.push(['Jornada', J.inicio + ' às ' + J.fim + (J.intInicio ? ', intervalo ' + J.intInicio + ' às ' + J.intFim : ', sem intervalo')], ['Dias trabalhados', String(J.dias)]);
    D.pares(p);
    D.caixas([['Adicional noturno', brl(V.adicional)], ['Reflexo sobre o DSR', brl(V.dsr)], ['Total', brl(V.total), true]]);
    D.secao('Demonstrativo');
    D.tabela([{ titulo: 'Descrição', w: 68 }, { titulo: 'Resultado', w: 32, alinhar: 'dir' }], [
      ['Salário-base', brl(V.salario)], ['Divisor mensal', U.numFlex(V.divisor, 2) + 'h'], ['Valor da hora normal', 'R$ ' + U.num(V.valorHora, 4)],
      ['Percentual informado', U.pct(V.percentual)], ['Valor do adicional por hora', 'R$ ' + U.num(V.adicionalHora, 4)],
      ['Horas noturnas efetivamente trabalhadas', U.hhmm(V.horasReais)], ['Horas noturnas convertidas', U.hhmm(V.horasApuradas)],
      ['Valor do adicional noturno', brl(V.adicional)], ['Reflexo sobre DSR', S.calcular ? brl(V.dsr) : 'não calculado']
    ].map(function (x) { return { c: x }; }).concat([{ c: ['Total do adicional noturno e DSR', brl(V.total)], tipo: 'destaque' }]), { zebra: true });
    D.secao('Memória de cálculo');
    var mem = [
      ['Valor da hora normal', brl(V.salario) + ' ÷ ' + U.numFlex(V.divisor, 2) + ' = R$ ' + U.num(V.valorHora, 4), null],
      ['Adicional por hora', 'R$ ' + U.num(V.valorHora, 4) + ' × ' + U.pct(V.percentual) + ' = R$ ' + U.num(V.adicionalHora, 4), null]
    ];
    if (J) {
      mem.push(['Jornada diária', 'Trabalhados ' + U.hhmm(J.minTrabalhadosDia / 60) + ' por dia; no período noturno ' + U.hhmm(J.minNoturnosDia / 60) + (J.minIntervaloNoturnoDia ? ' (descontado intervalo noturno de ' + U.hhmm(J.minIntervaloNoturnoDia / 60) + ')' : '') + (J.minProrrogacaoDia ? '; prorrogação após ' + J.prorrogInfo.depoisDe + ': ' + U.hhmm(J.minProrrogacaoDia / 60) : '') + '.', null]);
      mem.push(['Conversão', J.minTotalDia + ' minutos ÷ ' + U.numFlex(res.minutosHora, 2) + ' = ' + U.num(J.horasConvertidasDia, 4) + ' h por dia × ' + J.dias + ' dias = ' + U.num(V.horasApuradas, 4) + ' h no mês.', null]);
    } else {
      mem.push(['Horas', res.entradas.jaConvertidas ? 'Horas informadas já convertidas: ' + U.num(V.horasApuradas, 4) + ' h.' : U.num(V.horasReais, 4) + ' h no relógio' + (res.reduzida ? ' × ' + U.num(res.fator, 6) + ' = ' + U.num(V.horasApuradas, 4) + ' h convertidas.' : ' (sem redução ficta).'), null]);
    }
    mem.push(['Adicional noturno', U.num(V.horasApuradas, 4) + ' h × R$ ' + U.num(V.adicionalHora, 4) + ' = ' + brl(V.adicional), brl(V.adicional)]);
    if (S.calcular) mem.push(['Reflexo sobre o DSR', brl(V.adicional) + ' ÷ ' + S.uteis + ' dias úteis × ' + S.descanso + ' repousos' + (S.calendario.feriados.length ? ' (feriados: ' + S.calendario.feriados.map(function (f) { return f.dia + ' – ' + f.nome; }).join('; ') + ')' : '') + ' = ' + brl(V.dsr), brl(V.dsr)]);
    D.memoria(mem);
    return D.finalizar(res);
  }

  /* ---------- Horas extras ---------- */
  async function horasExtras(res, PDFLib) {
    var D = await documento(PDFLib, { titulo: 'Simulação de Horas Extras', subtitulo: res.regra.rotulo + ' · redução da jornada da EC 141/2026 · documento de simulação', competencia: U.compBR(res.competencia) });
    statusAviso(D, res);
    var R = res.regra, S = res.dsr;
    D.secao('Dados da simulação');
    D.pares([
      ['Competência', U.compExtenso(res.competencia)], ['Jornada', R.rotulo + (R.acordo ? ' (8h24/dia por norma coletiva)' : '')],
      ['Limites', U.hhmm(R.diario) + ' por dia e ' + R.semanal + 'h por semana'], ['Divisor mensal', U.numFlex(res.divisor, 2) + ' horas'],
      ['Base da hora', brl(res.baseHora)], ['Valor da hora normal', 'R$ ' + U.num(res.valorHora, 4)],
      ['Modalidade', res.modo === 'semana' ? 'Semana de trabalho (' + U.num(res.semanas, 4) + ' semanas no mês)' : 'Horas informadas'], ['Reflexo no DSR', S.calcular ? S.uteis + ' dias úteis e ' + S.descanso + ' repousos' : 'não calculado']
    ]);
    D.caixas([['Horas extras', brl(res.totalHE)], ['Reflexo sobre o DSR', brl(S.valor)], ['Total', brl(res.total), true]]);
    D.secao('Demonstrativo');
    var ls = res.linhas.map(function (x) { return { c: [x.rotulo, U.hhmm(x.horas), 'R$ ' + U.num(x.valorHora, 4), brl(x.total)], tipo: x.horas ? 'normal' : 'suave' }; });
    ls.push({ c: ['Total de horas extras', U.hhmm(res.horas), '', brl(res.totalHE)], tipo: 'total' });
    ls.push({ c: ['Reflexo sobre o DSR', '', '', brl(S.valor)] });
    ls.push({ c: ['Total de horas extras e DSR', '', '', brl(res.total)], tipo: 'destaque' });
    D.tabela([{ titulo: 'Descrição', w: 48 }, { titulo: 'Horas', w: 14, alinhar: 'dir' }, { titulo: 'Valor da hora', w: 18, alinhar: 'dir' }, { titulo: 'Total', w: 20, alinhar: 'dir' }], ls);
    if (res.semana) {
      D.secao('Semana de trabalho');
      var sl = res.semana.linhas.map(function (d) { return { c: [d.nome, d.repouso ? 'repouso' : 'trabalho', U.hhmm(d.horas), U.hhmm(d.normal), U.hhmm(d.extraDiaria), U.hhmm(d.extraRepouso)], tipo: d.horas ? 'normal' : 'suave' }; });
      sl.push({ c: ['Semana', '', U.hhmm(res.semana.trabalhadas), U.hhmm(res.semana.normais), U.hhmm(res.semana.extraDiaria) + (res.semana.extraSemanal ? ' + ' + U.hhmm(res.semana.extraSemanal) + ' semanal' : ''), U.hhmm(res.semana.extraRepouso)], tipo: 'total' });
      D.tabela([{ titulo: 'Dia', w: 16 }, { titulo: 'Tipo', w: 14 }, { titulo: 'Horas', w: 14, alinhar: 'dir' }, { titulo: 'Normais', w: 14, alinhar: 'dir' }, { titulo: 'Excesso', w: 24, alinhar: 'dir' }, { titulo: 'Em repouso', w: 18, alinhar: 'dir' }], sl);
    }
    D.secao('Impacto da redução da jornada (mesmas horas)');
    D.tabela([{ titulo: 'Jornada', w: 34 }, { titulo: 'Divisor', w: 9, alinhar: 'dir' }, { titulo: 'Valor hora', w: 13, alinhar: 'dir' }, { titulo: 'HE no mês', w: 12, alinhar: 'dir' }, { titulo: 'Total c/ DSR', w: 16, alinhar: 'dir' }, { titulo: 'x 44h', w: 16, alinhar: 'dir' }],
      res.comparacao.map(function (c) { return { c: [c.rotulo + (c.inicio ? ' (desde ' + U.dataISOparaBR(c.inicio) + ')' : ''), String(c.divisor), 'R$ ' + U.num(c.valorHora, 4), U.hhmm(c.horas), brl(c.total), (c.diferenca >= 0 ? '+' : '') + brl(c.diferenca)], tipo: c.tipo === R.tipo ? 'total' : 'normal' }; }));
    D.paragrafo('Cada linha aplica à mesma escala (ou às mesmas horas informadas) o limite, o divisor e os dias de repouso de cada etapa da EC 141/2026, com o salário mantido.', { tam: 7.8, cor: D.C.suave });
    return D.finalizar(res);
  }

  function gerar(res, PDFLib) {
    if (!res || !res.ok) throw new Error('Cálculo inválido: corrija os erros antes de gerar o PDF.');
    if (res.tipo === 'salario') return salario(res, PDFLib);
    if (res.tipo === 'noturno') return noturno(res, PDFLib);
    return horasExtras(res, PDFLib);
  }

  return { gerar: gerar };
});
