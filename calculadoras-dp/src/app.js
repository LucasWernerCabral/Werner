/*
 * INTERFACE — Calculadoras Trabalhistas
 * Lê os formulários, chama os motores (funções puras) e desenha os
 * demonstrativos. Também cuida de histórico, comparação de cenários,
 * exportações, compartilhamento, tema e painel administrativo.
 */
(function () {
  'use strict';
  var U = window.DPUtil, Param = window.DPParam, Cal = window.DPCal;
  var Sal = window.DPSalario, Not = window.DPNoturno, HE = window.DPHorasExtras;
  var brl = U.brl, esc = U.esc;
  function $(id) { return document.getElementById(id); }
  function qa(sel, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(sel)); }

  /* ------------------------- armazenamento local ------------------------- */
  var PREF = 'dp-calculadoras:';
  function lerLS(k, padrao) { try { var v = localStorage.getItem(PREF + k); return v == null ? padrao : JSON.parse(v); } catch (e) { return padrao; } }
  function gravarLS(k, v) { try { localStorage.setItem(PREF + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function apagarLS(k) { try { localStorage.removeItem(PREF + k); } catch (e) { /* sem armazenamento */ } }

  var estado = {
    versoes: lerLS('versoes', []),
    teste: null,
    guardar: !!lerLS('guardarHistorico', false),
    historico: [],
    ultimo: { salario: null, noturno: null, horas: null },
    adminAberto: false, editando: null
  };
  if (estado.guardar) estado.historico = lerLS('historico', []);

  function versaoPara(comp) {
    if (estado.teste) return { versao: estado.teste, aviso: null, teste: true };
    return Param.resolver(comp, estado.versoes);
  }

  /* ------------------------------ avisos ------------------------------ */
  var tToast;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(tToast); tToast = setTimeout(function () { t.classList.remove('on'); }, 4200);
  }

  /* ------------------------------ tema ------------------------------ */
  var TEMAS = ['auto', 'light', 'dark'], NOMES_TEMA = { auto: 'automático', light: 'claro', dark: 'escuro' };
  var tema = lerLS('tema', 'auto');
  function aplicarTema() {
    if (tema === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', tema);
    $('btnTema').textContent = 'Tema: ' + NOMES_TEMA[tema];
  }
  $('btnTema').addEventListener('click', function () { tema = TEMAS[(TEMAS.indexOf(tema) + 1) % 3]; gravarLS('tema', tema); aplicarTema(); });
  if (tema !== 'auto') aplicarTema();

  /* ------------------------------ abas ------------------------------ */
  var ABAS = { salario: 'salario', noturno: 'noturno', 'horas-extras': 'horas', historico: 'historico', parametros: 'admin' };
  var HASH_DE = { salario: 'salario', noturno: 'noturno', horas: 'horas-extras', historico: 'historico', admin: 'parametros' };
  function mostrarAba(id, semHash) {
    qa('[role=tab]').forEach(function (b) { b.setAttribute('aria-selected', String(b.id === 'aba-' + id)); });
    qa('[role=tabpanel]').forEach(function (p) { p.hidden = p.id !== 'painel-' + id; });
    if (id === 'historico') desenharHistorico();
    if (id === 'admin') desenharAdmin();
    if (!semHash) { try { history.replaceState(null, '', '#' + HASH_DE[id]); } catch (e) { /* sem histórico */ } }
  }
  qa('[role=tab]').forEach(function (b) { b.addEventListener('click', function () { mostrarAba(b.id.replace('aba-', '')); }); });

  /* --------------------- componentes de formulário --------------------- */
  function montarComp(caixa, valor) {
    var p = U.lerComp(valor) || U.lerComp(U.compAtual());
    var mes = '<select class="inp" aria-label="Mês">' + U.MESES.map(function (m, i) { return '<option value="' + U.pad(i + 1) + '"' + (i + 1 === p.mes ? ' selected' : '') + '>' + m.charAt(0).toUpperCase() + m.slice(1) + '</option>'; }).join('') + '</select>';
    var anos = [];
    for (var a = 2025; a <= 2030; a++) anos.push(a);
    var ano = '<select class="inp" aria-label="Ano">' + anos.map(function (a) { return '<option' + (a === p.ano ? ' selected' : '') + '>' + a + '</option>'; }).join('') + '</select>';
    caixa.innerHTML = mes + ano;
  }
  function lerCompCaixa(nome) { var s = qa('select', document.querySelector('[data-comp="' + nome + '"]')); return s[1].value + '-' + s[0].value; }
  function definirComp(nome, comp) { var c = U.lerComp(comp); if (!c) return; var s = qa('select', document.querySelector('[data-comp="' + nome + '"]')); s[0].value = U.pad(c.mes); s[1].value = String(c.ano); }

  function seg(nome) { var b = document.querySelector('[data-seg="' + nome + '"] [aria-pressed=true]'); return b ? b.getAttribute('data-v') : null; }
  function definirSeg(nome, v) { qa('[data-seg="' + nome + '"] button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === v)); }); }
  qa('[data-seg] button').forEach(function (b) {
    b.addEventListener('click', function () {
      definirSeg(b.parentNode.getAttribute('data-seg'), b.getAttribute('data-v'));
      b.closest('form').dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  function nval(id) { var el = $(id); return el ? U.lerNumero(el.value) : null; }
  function hval(id) { var el = $(id); return el ? U.lerHoras(el.value) : null; }
  function ival(id) { var el = $(id); if (!el || el.value === '') return null; var n = Number(el.value); return isFinite(n) ? n : NaN; }
  function fmtMoedaCampo(el) { var v = U.lerNumero(el.value); if (v != null && isFinite(v)) el.value = U.num(v, 2); }
  function marcarErros(form, erros) {
    qa('[aria-invalid=true]', form).forEach(function (el) { el.removeAttribute('aria-invalid'); });
    qa('.erro', form).forEach(function (el) { el.textContent = ''; });
    erros.forEach(function (e) {
      var c = $(e.campo), alvo = $('err-' + e.campo);
      if (c) c.setAttribute('aria-invalid', 'true');
      if (alvo && !alvo.textContent) alvo.textContent = e.msg;
      else if (!alvo && c) { var x = c.parentNode.querySelector('.erro'); if (x) x.textContent = e.msg; }
    });
  }
  var MOEDA = ['salario', 'pensao', 'vtCusto', 'vtValor', 'salarioN', 'salarioH', 'adicionaisBase'];

  /* =========================== SALÁRIO LÍQUIDO =========================== */
  var PROV_EXTRA = Sal.PROVENTOS.filter(function (p) { return p.campo !== 'salario'; });
  var DESC_EXTRA = Sal.DESCONTOS.filter(function (d) { return d.campo !== 'valeTransporte'; });
  function chipsHtml(campo, desconto) {
    return '<div class="chips" data-incid="' + campo + '"' + (desconto ? ' data-desc' : '') + '>' + (desconto ? 'Reduz a base de:' : 'Incide em:') +
      ['inss', 'irrf', 'fgts'].map(function (k) { return '<button type="button" class="chip" data-k="' + k + '" aria-pressed="false">' + k.toUpperCase() + '</button>'; }).join('') + '</div>';
  }
  $('proventosSal').innerHTML = PROV_EXTRA.map(function (p) {
    MOEDA.push(p.campo);
    return '<div class="campo"><label for="' + p.campo + '">' + p.descricao + ' (R$)</label><input type="text" inputmode="decimal" class="din" id="' + p.campo + '" placeholder="0,00"><span class="erro" id="err-' + p.campo + '"></span>' + chipsHtml(p.campo) + '</div>';
  }).join('');
  $('descontosSal').innerHTML = DESC_EXTRA.map(function (d) {
    MOEDA.push(d.campo);
    return '<div class="campo"><label for="' + d.campo + '">' + d.descricao + ' (R$)</label><input type="text" inputmode="decimal" class="din" id="' + d.campo + '" placeholder="0,00"><span class="erro" id="err-' + d.campo + '"></span>' + chipsHtml(d.campo, true) + '</div>';
  }).join('');
  $('vtValor').parentNode.insertAdjacentHTML('afterend', '<div class="campo largo">' + chipsHtml('valeTransporte', true) + '</div>');
  qa('.chip[data-k]').forEach(function (c) {
    c.addEventListener('click', function () {
      c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true'));
      c.parentNode.setAttribute('data-custom', '1');
      qa('.chip', c.parentNode).forEach(function (x) { x.classList.add('custom'); });
      $('formSalario').dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
  function chipsPadrao(P, forcar) {
    qa('[data-incid]').forEach(function (g) {
      if (g.getAttribute('data-custom') && !forcar) return;
      var campo = g.getAttribute('data-incid'), d = (P.incidencias || Param.INCIDENCIAS_PADRAO)[campo] || {};
      qa('.chip', g).forEach(function (c) { c.setAttribute('aria-pressed', String(!!d[c.getAttribute('data-k')])); c.classList.remove('custom'); });
      if (forcar) g.removeAttribute('data-custom');
    });
  }
  function lerIncid() {
    var o = {};
    qa('[data-incid]').forEach(function (g) {
      var x = {};
      qa('.chip', g).forEach(function (c) { x[c.getAttribute('data-k')] = c.getAttribute('aria-pressed') === 'true'; });
      o[g.getAttribute('data-incid')] = x;
    });
    return o;
  }
  function lerSalario() {
    var e = { competencia: lerCompCaixa('competencia'), salario: nval('salario'), temDependentes: seg('temDependentes') === 'sim', dependentes: ival('dependentes'), pensao: nval('pensao'), vtModo: seg('vtModo'), vtPercentual: nval('vtPercentual'), vtCusto: nval('vtCusto'), vtValor: nval('vtValor'), incid: lerIncid() };
    PROV_EXTRA.concat(DESC_EXTRA).forEach(function (p) { e[p.campo] = nval(p.campo); });
    return e;
  }
  function preencherSalario(e) {
    definirComp('competencia', e.competencia);
    MOEDA.forEach(function (id) { if (e.hasOwnProperty(id) && $(id) && !/N$|H$|adicionaisBase/.test(id)) $(id).value = e[id] == null ? '' : U.num(e[id], 2); });
    definirSeg('temDependentes', e.temDependentes ? 'sim' : 'nao');
    $('dependentes').value = e.dependentes == null ? 1 : e.dependentes;
    definirSeg('vtModo', e.vtModo || 'percentual');
    $('vtPercentual').value = e.vtPercentual == null ? '' : U.numFlex(e.vtPercentual, 2);
    if (e.incid) qa('[data-incid]').forEach(function (g) {
      var x = e.incid[g.getAttribute('data-incid')]; if (!x) return;
      qa('.chip', g).forEach(function (c) { c.setAttribute('aria-pressed', String(!!x[c.getAttribute('data-k')])); });
      g.setAttribute('data-custom', '1');
    });
  }

  function rotuloVersao(sel, r) {
    var el = document.querySelector('[data-versao="' + sel + '"]');
    if (el) el.textContent = r.teste ? 'Testando o rascunho "' + r.versao.nome + '".' : 'Parâmetros: ' + r.versao.nome + ' (' + Param.rotuloVigencia(r.versao) + ').';
  }

  var ICON = {
    pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/></svg>',
    xls: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>',
    imp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2"/><rect x="6" y="14" width="12" height="7"/></svg>',
    comp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
    salvar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/></svg>'
  };
  function acoesHtml(calc) {
    return '<div class="acoes" data-acoes="' + calc + '">' +
      '<button type="button" class="btn prim" data-acao="salvar">' + ICON.salvar + '<span>Salvar no histórico</span></button>' +
      '<button type="button" class="btn" data-acao="nova">Nova simulação</button>' +
      '<button type="button" class="btn" data-acao="limpar">Limpar campos</button>' +
      '<button type="button" class="btn" data-acao="pdf">' + ICON.pdf + '<span>PDF</span></button>' +
      '<button type="button" class="btn" data-acao="xlsx">' + ICON.xls + '<span>Excel</span></button>' +
      '<button type="button" class="btn" data-acao="imprimir">' + ICON.imp + '<span>Imprimir</span></button>' +
      '<button type="button" class="btn" data-acao="compartilhar">' + ICON.comp + '<span>Compartilhar</span></button></div>';
  }
  var ROT_AVISO = { atencao: 'Atenção', juridico: 'Jurídico', info: 'Info', erro: 'Erro' };
  function avisosHtml(lista, extra) {
    var l = (extra || []).concat(lista || []);
    if (!l.length) return '';
    return '<div class="avisos">' + l.map(function (a) { return '<div class="aviso ' + a.tipo + '"><span class="tipo">' + ROT_AVISO[a.tipo] + '</span><span>' + esc(a.msg) + '</span></div>'; }).join('') + '</div>';
  }
  function rodapeRes(r) {
    return '<p class="rodape-res">Competência ' + U.compBR(r.competencia) + ' · parâmetros "' + esc(r.parametros.nome) + '" (' + esc(r.parametros.vigencia) + (r.parametros.status === 'rascunho' ? ', rascunho em teste' : '') + ') · ' + esc(r.parametros.fonte) + '. Resultado de simulação.</p>';
  }
  function vazioHtml(msg) { return '<div class="painel vazio">' + esc(msg) + '</div>'; }
  function fundHtml(r) { return '<details class="mem"><summary>Fundamentação legal</summary><div class="corpo"><ul class="fund">' + r.fundamentos.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul></div></details>'; }

  function calcularSalario() {
    var e = lerSalario();
    var rv = versaoPara(U.lerComp(e.competencia) ? e.competencia : U.compAtual());
    rotuloVersao('salario', rv);
    chipsPadrao(rv.versao);
    e.incid = lerIncid();
    $('dicaDependente').textContent = 'Dedução de ' + brl(rv.versao.irrf.dependente) + ' por dependente.';
    var r = Sal.calcular(e, rv.versao);
    marcarErros($('formSalario'), r.erros);
    estado.ultimo.salario = r.ok ? r : null;
    var box = $('resSalario');
    if (!r.ok) { box.innerHTML = vazioHtml('Preencha os campos destacados para ver o demonstrativo.'); return; }
    var T = r.totais;
    var extra = rv.aviso ? [{ tipo: 'atencao', msg: rv.aviso }] : [];
    var tot = Math.max(T.proventos, 0.01);
    var cores = { liquido: '#9CC3F5', inss: '#F39A5E', irrf: '#62D2E2', outros: '#C9D2DE' };
    var comp = r.composicao.map(function (c) { return { c: c, p: c.valor / tot * 100 }; });
    var h = '<div class="hero"><div class="hero-top"><div><div class="rot">Salário líquido <span class="selo-sim">SIMULAÇÃO</span></div><div class="valor">' + brl(T.liquido) + '</div></div>' +
      '<div class="lado"><div><span class="rot">Proventos</span><b>' + brl(T.proventos) + '</b></div><div><span class="rot">Descontos</span><b>' + brl(T.descontos) + '</b></div><div><span class="rot">FGTS do mês</span><b>' + brl(T.fgts) + '</b></div></div></div>' +
      '<div class="barra" role="img" aria-label="Composição do salário bruto">' + comp.map(function (x) { return x.p > 0 ? '<span style="width:' + x.p.toFixed(3) + '%;background:' + cores[x.c.chave] + '" title="' + esc(x.c.rotulo) + '"></span>' : ''; }).join('') + '</div>' +
      '<div class="legenda">' + comp.map(function (x) { return '<span><i style="background:' + cores[x.c.chave] + '"></i>' + esc(x.c.rotulo) + ' <b>' + brl(x.c.valor) + '</b> · ' + U.num(x.p, 1) + '%</span>'; }).join('') + '</div></div>';
    h += avisosHtml(r.alertas, extra);
    h += '<div class="painel"><div class="contra-cab"><span><b>Demonstrativo de pagamento</b> · competência ' + U.compBR(r.competencia) + '</span><span>Parâmetros: ' + esc(r.parametros.nome) + '</span></div>' +
      '<div class="scroll"><table class="stack"><thead><tr><th>Descrição</th><th>Referência</th><th class="n">Proventos</th><th class="n">Descontos</th></tr></thead><tbody>' +
      r.proventos.map(function (p) { var inc = [p.inss && 'INSS', p.irrf && 'IRRF', p.fgts && 'FGTS'].filter(Boolean).join(' · ') || 'sem incidência'; return '<tr><td>' + esc(p.descricao) + '</td><td><span class="ref">' + inc + '</span></td><td class="n">' + brl(p.valor) + '</td><td class="n"></td></tr>'; }).join('') +
      r.descontos.map(function (d) { return '<tr><td>' + esc(d.descricao) + '</td><td><span class="ref">' + esc(d.referencia || '') + '</span></td><td class="n"></td><td class="n">' + brl(d.valor) + '</td></tr>'; }).join('') +
      '<tr class="tot"><td>Totais</td><td></td><td class="n">' + brl(T.proventos) + '</td><td class="n">' + brl(T.descontos) + '</td></tr>' +
      '<tr class="liq"><td colspan="3">Salário líquido</td><td class="n">' + brl(T.liquido) + '</td></tr></tbody></table></div>' +
      '<div class="bases">' + [['Salário-base', T.salarioBase], ['Proventos adicionais', T.adicionais], ['Total de proventos', T.proventos], ['Base de cálculo INSS', T.baseInss], ['Desconto INSS', T.inss], ['Dedução por dependentes', T.deducaoDependentes], ['Base de cálculo IRRF', T.baseIrrf], ['Desconto IRRF', T.irrf], ['Outros descontos', T.outrosDescontos], ['Total de descontos', T.descontos], ['Salário líquido', T.liquido], ['Depósito estimado de FGTS', T.fgts]]
        .map(function (x) { return '<div><span>' + x[0] + '</span><b>' + brl(x[1]) + '</b></div>'; }).join('') + '</div></div>';
    var I = r.irrf;
    h += '<details class="mem"><summary>Memória de cálculo</summary><div class="corpo">' +
      '<div><h4>INSS — faixas utilizadas</h4><div class="scroll"><table><thead><tr><th>Faixa</th><th class="n">Salário de contribuição</th><th class="n">Alíquota</th><th class="n">Na faixa</th><th class="n">Contribuição</th></tr></thead><tbody>' +
      r.inss.faixas.map(function (f) { return '<tr' + (f.valorNaFaixa ? '' : ' class="suave"') + '><td>' + f.n + 'ª</td><td class="n">' + (f.n > 1 ? U.num(f.de) + ' a ' : 'até ') + U.num(f.ate) + '</td><td class="n">' + U.pct(f.aliquota) + '</td><td class="n">' + U.num(f.valorNaFaixa) + '</td><td class="n">' + U.num(f.exato, 4) + '</td></tr>'; }).join('') +
      '<tr class="tot"><td colspan="4">INSS (soma arredondada) · base ' + brl(r.inss.base) + (r.inss.excedeTeto ? ', limitada ao teto' : '') + '</td><td class="n">' + brl(r.inss.valor) + '</td></tr></tbody></table></div></div>' +
      '<div><h4>IRRF — deduções legais × desconto simplificado</h4><div class="scroll"><table class="stack"><thead><tr><th>Opção</th><th class="n">Dedução</th><th class="n">Base</th><th class="n">Alíquota</th><th class="n">Tabela</th><th class="n">Após redução</th></tr></thead><tbody>' +
      [['Deduções legais', I.legal, I.opcao === 'legal'], ['Desconto simplificado', I.simplificadoCalc, I.opcao === 'simplificado']].map(function (x) { return '<tr' + (x[2] ? ' class="tot"' : '') + '><td>' + x[0] + (x[2] ? ' (aplicada)' : '') + '</td><td class="n">' + brl(x[1].deducao) + '</td><td class="n">' + brl(x[1].base) + '</td><td class="n">' + U.pct(x[1].faixa.aliquota) + '</td><td class="n">' + brl(x[1].impostoTabela) + '</td><td class="n">' + brl(x[1].imposto) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' +
      '<p class="formula">Deduções legais = INSS ' + brl(r.inss.valor) + ' + ' + I.dependentes + ' × ' + brl(I.valorPorDependente) + ' + pensão ' + brl(I.pensao) + ' = ' + brl(I.deducoesLegais) + '<br>Base = ' + brl(I.rendimento) + ' − ' + brl(I.deducaoAplicada) + ' = ' + brl(I.base) + '<br>Imposto = ' + brl(I.base) + ' × ' + U.pct(I.faixa.aliquota) + ' − ' + brl(I.faixa.deduzir) + ' = ' + brl(I.impostoTabela) + '<br>Redução: ' + esc(I.reducao.regra) + ' → ' + brl(I.reducao.valor) + '<br>IRRF = ' + brl(I.valor) + (I.dispensado ? ' (retenção dispensada)' : '') + '</p></div>' +
      '<div><h4>FGTS e vale-transporte</h4><p class="formula">FGTS = ' + brl(r.fgts.base) + ' × ' + U.pct(r.fgts.aliquota) + ' = ' + brl(r.fgts.valor) + ' (depósito do empregador)<br>Vale-transporte = ' + brl(r.vt.valor) + (r.vt.referencia ? ' · ' + esc(r.vt.referencia) : '') +
      (r.consignado ? '<br>Consignado ' + brl(r.consignado.valor) + ' · margem de ' + U.pct(rv.versao.percentuais.margemConsignavel) + ' sobre ' + brl(r.consignado.disponivel) + ' = ' + brl(r.consignado.margem) : '') + '</p></div>' +
      '</div></details>' + fundHtml(r) + acoesHtml('salario') + rodapeRes(r);
    box.innerHTML = h;
  }

  /* =========================== ADICIONAL NOTURNO =========================== */
  var DIVS = Not.DIVISORES;
  function opcoesDivisor(sel, extraAuto) {
    sel.innerHTML = (extraAuto ? '<option value="auto">Automático</option>' : '') + DIVS.map(function (d) { return '<option value="' + d + '">' + d + ' horas' + (d === 220 ? ' (44h)' : d === 210 ? ' (42h)' : d === 200 ? ' (40h)' : d === 180 ? ' (36h)' : d === 150 ? ' (30h)' : d === 120 ? ' (24h)' : '') + '</option>'; }).join('') + '<option value="custom">Personalizado</option>';
  }
  opcoesDivisor($('divisorN'));
  $('pctRapidos').innerHTML = [20, 25, 30, 35, 40, 50].map(function (p) { return '<button type="button" class="chip" data-pct="' + p + '" aria-pressed="false">' + p + '%</button>'; }).join('');
  qa('[data-pct]').forEach(function (b) { b.addEventListener('click', function () { $('percentual').value = b.getAttribute('data-pct'); $('formNoturno').dispatchEvent(new Event('input', { bubbles: true })); }); });
  $('escalaDsr').innerHTML = Object.keys(Cal.ESCALAS).map(function (k) { return '<option value="' + k + '">' + Cal.ESCALAS[k] + '</option>'; }).join('');
  var SEMANA_ORD = [1, 2, 3, 4, 5, 6, 0], NOME_CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  $('folgasDsr').innerHTML = SEMANA_ORD.map(function (d) { return '<button type="button" class="chip" data-folga="' + d + '" aria-pressed="' + (d === 0 || d === 6) + '">' + NOME_CURTO[d] + '</button>'; }).join('');
  qa('[data-folga]').forEach(function (b) { b.addEventListener('click', function () { b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); $('formNoturno').dispatchEvent(new Event('input', { bubbles: true })); }); });

  function lerNoturno() {
    var dv = $('divisorN').value;
    return {
      competencia: lerCompCaixa('competenciaN'), salario: nval('salarioN'), divisor: dv === 'custom' ? nval('divisorCustom') : +dv, divisorSel: dv,
      percentual: nval('percentual'), regime: $('regime').value,
      pers: { inicio: $('persInicio').value, fim: $('persFim').value, minutosHora: nval('persMinutos'), percentualMinimo: nval('persMinimo') },
      horaReduzida: $('horaReduzida').checked, modo: seg('modoN'), horas: hval('horasNoturnas'), jaConvertidas: $('jaConvertidas').checked,
      inicio: $('jorInicio').value, fim: $('jorFim').value, intInicio: $('intInicio').value, intFim: $('intFim').value, dias: ival('diasTrab'),
      prorrogacao: $('prorrogacao').checked, criterioProrrogacao: $('criterioProrrogacao').value,
      dsr: $('dsrN').checked, escalaDsr: $('escalaDsr').value, folgasDsr: qa('[data-folga][aria-pressed=true]').map(function (b) { return +b.getAttribute('data-folga'); }),
      feriadosExtras: ival('feriadosExtras'), uteisManual: ival('uteisManual'), descansoManual: ival('descansoManual')
    };
  }
  function preencherNoturno(e) {
    definirComp('competenciaN', e.competencia);
    $('salarioN').value = e.salario == null ? '' : U.num(e.salario, 2);
    var sel = e.divisorSel || (DIVS.indexOf(e.divisor) >= 0 ? String(e.divisor) : 'custom');
    $('divisorN').value = sel; $('divisorCustom').value = sel === 'custom' && e.divisor ? U.numFlex(e.divisor, 2) : '';
    $('percentual').value = e.percentual == null ? '' : U.numFlex(e.percentual, 2);
    $('regime').value = e.regime || 'urbano';
    var p = e.pers || {};
    $('persInicio').value = p.inicio || '22:00'; $('persFim').value = p.fim || '05:00';
    $('persMinutos').value = p.minutosHora == null ? '52,5' : U.numFlex(p.minutosHora, 2); $('persMinimo').value = p.percentualMinimo == null ? '' : U.numFlex(p.percentualMinimo, 2);
    $('horaReduzida').checked = !!e.horaReduzida; definirSeg('modoN', e.modo || 'jornada');
    $('horasNoturnas').value = e.horas == null ? '' : U.numFlex(e.horas, 4); $('jaConvertidas').checked = !!e.jaConvertidas;
    $('jorInicio').value = e.inicio || ''; $('jorFim').value = e.fim || ''; $('intInicio').value = e.intInicio || ''; $('intFim').value = e.intFim || '';
    $('diasTrab').value = e.dias == null ? '' : e.dias; $('prorrogacao').checked = !!e.prorrogacao; $('criterioProrrogacao').value = e.criterioProrrogacao || 'integral';
    $('dsrN').checked = !!e.dsr; $('escalaDsr').value = e.escalaDsr || 'auto';
    qa('[data-folga]').forEach(function (b) { b.setAttribute('aria-pressed', String((e.folgasDsr || [6, 0]).indexOf(+b.getAttribute('data-folga')) >= 0)); });
    $('feriadosExtras').value = e.feriadosExtras == null ? 0 : e.feriadosExtras; $('uteisManual').value = e.uteisManual == null ? '' : e.uteisManual; $('descansoManual').value = e.descansoManual == null ? '' : e.descansoManual;
  }

  /** Faixa de 24h (de 12h a 12h) com o período noturno e a jornada. */
  function linhaDoTempo(r) {
    var J = r.jornada, cfg = r.config;
    if (!J) return '';
    var ini = U.horaParaMin(J.inicio), fim = U.horaParaMin(J.fim);
    function pos(m) { return ((m - 720) % 1440 + 1440) % 1440 / 1440 * 100; }
    function faixa(a, b, cls, tit) {
      var pa = pos(a), pb = pos(b);
      if (b > a && b - a >= 1440) { pa = 0; pb = 100; }
      var w = pb > pa ? pb - pa : 100 - pa;
      var out = '<span class="' + cls + '" style="left:' + pa.toFixed(3) + '%;width:' + w.toFixed(3) + '%" title="' + esc(tit) + '"></span>';
      if (pb <= pa && pb > 0) out += '<span class="' + cls + '" style="left:0;width:' + pb.toFixed(3) + '%" title="' + esc(tit) + '"></span>';
      return out;
    }
    var noite = faixa(U.horaParaMin(cfg.inicio), U.horaParaMin(cfg.fim), 'lt-noite', 'Período noturno ' + cfg.inicio + '–' + cfg.fim);
    var trab = faixa(ini, fim, 'lt-trab', 'Jornada ' + J.inicio + '–' + J.fim);
    var inter = J.intInicio && J.intFim ? faixa(U.horaParaMin(J.intInicio), U.horaParaMin(J.intFim), 'lt-int', 'Intervalo') : '';
    var marcas = [12, 15, 18, 21, 0, 3, 6, 9].map(function (hh, i) { return '<span style="left:' + (i * 12.5) + '%">' + U.pad(hh) + 'h</span>'; }).join('');
    return '<div class="painel"><div class="contra-cab"><span><b>Jornada e período noturno</b> · ' + J.inicio + ' às ' + J.fim + (J.intInicio ? ', intervalo ' + J.intInicio + '–' + J.intFim : '') + '</span><span>' + U.hhmm(J.minTotalDia / 60) + ' noturnas por dia no relógio</span></div>' +
      '<div class="lt"><div class="lt-trilho">' + noite + trab + inter + '</div><div class="lt-marcas">' + marcas + '</div></div>' +
      '<div class="lt-leg"><span><i class="lt-noite"></i>Período noturno (' + cfg.inicio + '–' + cfg.fim + ')</span><span><i class="lt-trab"></i>Jornada</span><span><i class="lt-int"></i>Intervalo</span></div></div>';
  }

  function calcularNoturno() {
    var e = lerNoturno();
    $('campoDivisorCustom').hidden = e.divisorSel !== 'custom';
    qa('[data-pers]').forEach(function (el) { el.hidden = e.regime !== 'personalizado'; });
    qa('[data-modo-n]').forEach(function (el) { el.hidden = el.getAttribute('data-modo-n') !== e.modo; });
    qa('[data-dsr=N]').forEach(function (el) { el.hidden = !e.dsr; });
    $('folgasDsrBox').hidden = e.escalaDsr !== 'personalizada';
    var rural = /^rural/.test(e.regime);
    $('horaReduzida').disabled = rural;
    $('dicaReduzida').textContent = rural ? '(não se aplica ao rural: hora de 60 minutos)' : e.regime === 'personalizado' ? '(duração definida acima)' : '(52min30s, fator 1,142857)';
    qa('[data-pct]').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-pct') === e.percentual)); });
    var rv = versaoPara(U.lerComp(e.competencia) ? e.competencia : U.compAtual());
    rotuloVersao('noturno', rv);
    var cal = U.lerComp(e.competencia) ? Cal.resumoMes(e.competencia, e.feriadosExtras > 0 ? e.feriadosExtras : 0, { tipo: e.escalaDsr, folgas: e.folgasDsr, mudanca: (rv.versao.jornada || Param.JORNADA_PADRAO).fase42.inicio }) : null;
    if (cal) { $('uteisManual').placeholder = String(cal.uteis); $('descansoManual').placeholder = String(cal.descanso); }
    var r = Not.calcular(e, rv.versao);
    marcarErros($('formNoturno'), r.erros);
    estado.ultimo.noturno = r.ok ? r : null;
    var box = $('resNoturno');
    if (!r.ok) { box.innerHTML = vazioHtml('Preencha os campos destacados para ver o cálculo do adicional noturno.'); return; }
    var V = r.valores, D = r.dsr;
    var h = '<div class="hero"><div class="hero-top"><div><div class="rot">Total do adicional noturno e DSR <span class="selo-sim">SIMULAÇÃO</span></div><div class="valor">' + brl(V.total) + '</div></div>' +
      '<div class="lado"><div><span class="rot">Adicional noturno</span><b>' + brl(V.adicional) + '</b></div><div><span class="rot">Reflexo no DSR</span><b>' + (D.calcular ? brl(V.dsr) : '—') + '</b></div><div><span class="rot">Horas convertidas</span><b>' + U.hhmm(V.horasApuradas) + '</b></div></div></div></div>';
    h += avisosHtml(r.alertas, rv.aviso ? [{ tipo: 'atencao', msg: rv.aviso }] : []);
    h += linhaDoTempo(r);
    h += '<div class="painel"><div class="contra-cab"><span><b>Demonstrativo</b> · competência ' + U.compBR(r.competencia) + '</span><span>' + esc(Not.REGIMES[r.config.regime]) + '</span></div><div class="scroll"><table><thead><tr><th>Descrição</th><th class="n">Resultado</th></tr></thead><tbody>' +
      [['Salário-base', brl(V.salario)], ['Divisor mensal', U.numFlex(V.divisor, 2) + 'h'], ['Valor da hora normal', 'R$ ' + U.num(V.valorHora, 4)], ['Percentual informado', U.pct(V.percentual)], ['Valor do adicional por hora', 'R$ ' + U.num(V.adicionalHora, 4)],
        ['Horas noturnas efetivamente trabalhadas', U.hhmm(V.horasReais)], ['Horas noturnas convertidas', U.hhmm(V.horasApuradas)], ['Valor do adicional noturno', brl(V.adicional)], ['Reflexo sobre DSR', D.calcular ? brl(V.dsr) : 'não calculado']]
        .map(function (x) { return '<tr><td>' + x[0] + '</td><td class="n">' + x[1] + '</td></tr>'; }).join('') +
      '<tr class="liq"><td>Total do adicional noturno e DSR</td><td class="n">' + brl(V.total) + '</td></tr></tbody></table></div></div>';
    h += '<div class="transf"><p>Levar ' + brl(V.adicional) + (D.calcular ? ' + DSR ' + brl(V.dsr) : '') + ' para o contracheque</p><button type="button" class="btn prim" id="btnTransfN">Transferir para a Calculadora de Salário Líquido</button></div>';
    var J = r.jornada;
    var mem = '<p class="formula">Valor da hora = ' + brl(V.salario) + ' ÷ ' + U.numFlex(V.divisor, 2) + ' = R$ ' + U.num(V.valorHora, 4) + '<br>Adicional por hora = R$ ' + U.num(V.valorHora, 4) + ' × ' + U.pct(V.percentual) + ' = R$ ' + U.num(V.adicionalHora, 4) + '<br>';
    if (J) mem += 'Por dia: ' + J.minTrabalhadosDia + ' min trabalhados; ' + J.minNoturnosDia + ' min no período noturno' + (J.minIntervaloNoturnoDia ? ' (já sem ' + J.minIntervaloNoturnoDia + ' min de intervalo)' : '') + (J.minProrrogacaoDia ? ' + ' + J.minProrrogacaoDia + ' min de prorrogação' : '') + '<br>Conversão: ' + J.minTotalDia + ' min ÷ ' + U.numFlex(r.minutosHora, 2) + ' = ' + U.num(J.horasConvertidasDia, 4) + ' h × ' + J.dias + ' dias = ' + U.num(V.horasApuradas, 4) + ' h<br>';
    else mem += (r.entradas.jaConvertidas ? 'Horas informadas já convertidas: ' + U.num(V.horasApuradas, 4) + ' h' : 'Horas no relógio ' + U.num(V.horasReais, 4) + (r.reduzida ? ' × ' + U.num(r.fator, 6) + ' = ' + U.num(V.horasApuradas, 4) + ' h' : ' h (sem redução ficta)')) + '<br>';
    mem += 'Adicional = ' + U.num(V.horasApuradas, 4) + ' h × R$ ' + U.num(V.adicionalHora, 4) + ' = ' + brl(V.adicional);
    if (D.calcular) mem += '<br>DSR = ' + brl(V.adicional) + ' ÷ ' + D.uteis + ' dias úteis × ' + D.descanso + ' repousos = ' + brl(V.dsr);
    mem += '</p>';
    var calTxt = '<p class="nota">Calendário de ' + U.compExtenso(r.competencia) + ': ' + D.calendario.total + ' dias, ' + D.calendario.repousosSemanais + ' dias de repouso semanal' + (D.calendario.feriados.length ? ', feriados em dia de trabalho: ' + D.calendario.feriados.map(function (f) { return f.dia + ' (' + esc(f.nome) + ')'; }).join(', ') : ', sem feriado nacional em dia de trabalho') + (D.calendario.feriadosExtras ? ', mais ' + D.calendario.feriadosExtras + ' feriado(s) local(is)' : '') + '.' + (D.manual ? ' Dias úteis e repousos informados manualmente.' : '') + '</p>';
    h += '<details class="mem"><summary>Memória de cálculo</summary><div class="corpo">' + mem + calTxt + '</div></details>' + fundHtml(r) + acoesHtml('noturno') + rodapeRes(r);
    box.innerHTML = h;
    $('btnTransfN').addEventListener('click', function () { transferir('noturno'); });
  }

  /* =========================== HORAS EXTRAS =========================== */
  $('regimeJornada').innerHTML = ['auto', '44', '42', '40', 'personalizada'].map(function (k) { return '<option value="' + k + '">' + HE.REGIMES[k] + '</option>'; }).join('');
  opcoesDivisor($('divisorH'), true);
  $('divisorH').querySelector('[value=custom]').id = 'divHCustomOpt';
  $('semanaGrid').innerHTML = HE.DIAS.map(function (d) {
    return '<div class="dia" data-dia="' + d.id + '"><span>' + d.nome + '</span><input type="text" inputmode="decimal" class="inp din" id="sem-' + d.id + '" placeholder="0:00" aria-label="Horas de ' + d.nome + '"><label class="rep"><input type="checkbox" id="rep-' + d.id + '"> repouso</label></div>';
  }).join('');
  var PRESETS = {
    '44a': { horas: ['8:48', '8:48', '8:48', '8:48', '8:48', '', ''] },
    '44b': { horas: ['8:00', '8:00', '8:00', '8:00', '8:00', '4:00', ''] },
    '40': { horas: ['8:00', '8:00', '8:00', '8:00', '8:00', '', ''] }
  };
  function regraAtualH() { var e = lerHoras(); var rv = versaoPara(U.lerComp(e.competencia) ? e.competencia : U.compAtual()); return HE.regra(e, rv.versao); }
  function aplicarRepousos() { var R = regraAtualH(); HE.DIAS.forEach(function (d) { $('rep-' + d.id).checked = R.folgasPadrao.indexOf(d.id) >= 0; }); }
  qa('[data-preset]').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.getAttribute('data-preset');
      if (k !== 'rep') HE.DIAS.forEach(function (d, i) { $('sem-' + d.id).value = PRESETS[k].horas[i]; });
      aplicarRepousos();
      $('formHoras').dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
  function lerHoras() {
    var dv = $('divisorH').value, semana = {};
    HE.DIAS.forEach(function (d) { semana[d.id] = { horas: hval('sem-' + d.id), repouso: $('rep-' + d.id).checked }; });
    return {
      competencia: lerCompCaixa('competenciaH'), salario: nval('salarioH'), adicionaisBase: nval('adicionaisBase'),
      regimeJornada: $('regimeJornada').value, semanalPers: nval('semanalPers'), diarioPers: hval('diarioPers'), acordo42: $('acordo42').checked,
      divisor: dv === 'auto' ? null : dv === 'custom' ? nval('divisorHCustom') : +dv, divisorSel: dv,
      modo: seg('modoH'), semana: semana, semanasMes: nval('semanasMes'),
      he50: hval('he50'), he100: hval('he100'), heOutras: hval('heOutras'), pctOutras: nval('pctOutras'),
      pctUtil: nval('pctUtil'), pctRepouso: nval('pctRepouso'),
      dsr: $('dsrH').checked, feriadosExtrasH: ival('feriadosExtrasH'), uteisManualH: ival('uteisManualH'), descansoManualH: ival('descansoManualH')
    };
  }
  function preencherHoras(e) {
    definirComp('competenciaH', e.competencia);
    $('salarioH').value = e.salario == null ? '' : U.num(e.salario, 2); $('adicionaisBase').value = e.adicionaisBase ? U.num(e.adicionaisBase, 2) : '';
    $('regimeJornada').value = e.regimeJornada || 'auto'; $('semanalPers').value = e.semanalPers == null ? '' : U.numFlex(e.semanalPers, 2); $('diarioPers').value = e.diarioPers == null ? '' : U.numFlex(e.diarioPers, 2);
    $('acordo42').checked = !!e.acordo42; $('divisorH').value = e.divisorSel || 'auto'; $('divisorHCustom').value = e.divisorSel === 'custom' && e.divisor ? U.numFlex(e.divisor, 2) : '';
    definirSeg('modoH', e.modo || 'semana');
    HE.DIAS.forEach(function (d) { var x = (e.semana || {})[d.id] || {}; $('sem-' + d.id).value = x.horas ? U.hhmm(x.horas).replace('h', ':') : ''; $('rep-' + d.id).checked = !!x.repouso; });
    $('semanasMes').value = e.semanasMes == null ? '' : U.numFlex(e.semanasMes, 4);
    ['he50', 'he100', 'heOutras'].forEach(function (k) { $(k).value = e[k] ? U.numFlex(e[k], 4) : ''; });
    $('pctOutras').value = e.pctOutras == null ? '' : U.numFlex(e.pctOutras, 2); $('pctUtil').value = e.pctUtil == null ? '50' : U.numFlex(e.pctUtil, 2); $('pctRepouso').value = e.pctRepouso == null ? '100' : U.numFlex(e.pctRepouso, 2);
    $('dsrH').checked = !!e.dsr; $('feriadosExtrasH').value = e.feriadosExtrasH == null ? 0 : e.feriadosExtrasH; $('uteisManualH').value = e.uteisManualH == null ? '' : e.uteisManualH; $('descansoManualH').value = e.descansoManualH == null ? '' : e.descansoManualH;
  }

  function calcularHoras() {
    var e = lerHoras();
    var rv = versaoPara(U.lerComp(e.competencia) ? e.competencia : U.compAtual());
    rotuloVersao('horas', rv);
    var J = rv.versao.jornada || Param.JORNADA_PADRAO;
    qa('[data-modo-h]').forEach(function (el) { el.hidden = el.getAttribute('data-modo-h') !== e.modo; });
    qa('[data-hpers]').forEach(function (el) { el.hidden = e.regimeJornada !== 'personalizada'; });
    qa('[data-dsr=H]').forEach(function (el) { el.hidden = !e.dsr; });
    $('campoDivisorHCustom').hidden = e.divisorSel !== 'custom';
    HE.DIAS.forEach(function (d) { $('sem-' + d.id).closest('.dia').classList.toggle('e-repouso', $('rep-' + d.id).checked); });
    var R = U.lerComp(e.competencia) ? HE.regra(e, rv.versao) : null;
    if (R) {
      $('boxAcordo42').hidden = R.tipo !== '42';
      $('divisorH').querySelector('[value=auto]').textContent = 'Automático (' + (R.tipo === 'personalizada' ? (e.semanalPers > 0 ? U.numFlex(e.semanalPers * 5, 2) : '—') : R.divisorPadrao) + ')';
      var fase = R.automatico ? 'Pela competência ' + U.compBR(e.competencia) + ': <b>' + esc(R.rotulo) + '</b>' : '<b>' + esc(R.rotulo) + '</b>';
      fase += ' · limite de ' + U.hhmm(R.diario) + ' por dia' + (R.tipo === 'personalizada' ? '' : ' · divisor ' + R.divisorPadrao) + '.';
      fase += '<br>EC 141/2026: 42h a partir de ' + U.dataISOparaBR(J.fase42.inicio) + ' e 40h a partir de ' + U.dataISOparaBR(J.fase40.inicio) + ', com dois dias de repouso e sem redução salarial.';
      $('faseInfo').innerHTML = fase;
      var dias = new Date(Date.UTC(+e.competencia.slice(0, 4), +e.competencia.slice(5), 0)).getUTCDate();
      $('semanasMes').placeholder = U.num(dias / 7, 4);
      $('dicaSemanas').textContent = 'Em branco: ' + dias + ' dias ÷ 7 = ' + U.num(dias / 7, 4) + ' semanas.';
    }
    var r = HE.calcular(e, rv.versao);
    marcarErros($('formHoras'), r.erros);
    estado.ultimo.horas = r.ok ? r : null;
    var box = $('resHoras');
    if (!r.ok) { box.innerHTML = vazioHtml('Preencha os campos destacados para ver o cálculo das horas extras.'); return; }
    var D = r.dsr;
    $('uteisManualH').placeholder = String(D.calendario.uteis); $('descansoManualH').placeholder = String(D.calendario.descanso);
    var h = '<div class="hero"><div class="hero-top"><div><div class="rot">Total de horas extras e DSR <span class="selo-sim">SIMULAÇÃO</span></div><div class="valor">' + brl(r.total) + '</div></div>' +
      '<div class="lado"><div><span class="rot">Horas extras</span><b>' + brl(r.totalHE) + '</b></div><div><span class="rot">Reflexo no DSR</span><b>' + (D.calcular ? brl(D.valor) : '—') + '</b></div><div><span class="rot">Horas no mês</span><b>' + U.hhmm(r.horas) + '</b></div></div></div>' +
      '<div class="legenda"><span>' + esc(r.regra.rotulo) + (r.regra.acordo ? ' · 8h24 por dia' : '') + ' · divisor ' + U.numFlex(r.divisor, 2) + ' · hora normal <b>R$ ' + U.num(r.valorHora, 4) + '</b></span></div></div>';
    h += avisosHtml(r.alertas, rv.aviso ? [{ tipo: 'atencao', msg: rv.aviso }] : []);
    h += '<div class="painel"><div class="contra-cab"><span><b>Demonstrativo</b> · competência ' + U.compBR(r.competencia) + '</span><span>Base da hora ' + brl(r.baseHora) + '</span></div><div class="scroll"><table class="stack"><thead><tr><th>Descrição</th><th class="n">Horas</th><th class="n">Valor da hora</th><th class="n">Total</th></tr></thead><tbody>' +
      r.linhas.map(function (x) { return '<tr' + (x.horas ? '' : ' class="suave"') + '><td>' + esc(x.rotulo) + '</td><td class="n">' + U.hhmm(x.horas) + '</td><td class="n">R$ ' + U.num(x.valorHora, 4) + '</td><td class="n">' + brl(x.total) + '</td></tr>'; }).join('') +
      '<tr class="tot"><td>Total de horas extras</td><td class="n">' + U.hhmm(r.horas) + '</td><td></td><td class="n">' + brl(r.totalHE) + '</td></tr>' +
      '<tr><td>Reflexo sobre o DSR' + (D.calcular ? ' <span class="ref">' + D.uteis + ' dias úteis · ' + D.descanso + ' repousos e feriados</span>' : '') + '</td><td></td><td></td><td class="n">' + (D.calcular ? brl(D.valor) : '—') + '</td></tr>' +
      '<tr class="liq"><td colspan="3">Total de horas extras e DSR</td><td class="n">' + brl(r.total) + '</td></tr></tbody></table></div></div>';
    if (r.semana) {
      var S = r.semana;
      h += '<div class="painel"><div class="contra-cab"><span><b>Semana de trabalho</b> · ' + U.num(r.semanas, 4) + ' semanas no mês</span><span>' + U.hhmm(S.trabalhadas) + ' trabalhadas por semana</span></div><div class="scroll"><table><thead><tr><th>Dia</th><th class="n">Horas</th><th class="n">Normais</th><th class="n">Excesso</th><th class="n">Em repouso</th></tr></thead><tbody>' +
        S.linhas.map(function (d) { return '<tr' + (d.horas ? '' : ' class="suave"') + '><td>' + d.nome + (d.repouso ? ' <span class="ref">repouso</span>' : '') + '</td><td class="n">' + U.hhmm(d.horas) + '</td><td class="n">' + U.hhmm(d.normal) + '</td><td class="n">' + U.hhmm(d.extraDiaria) + '</td><td class="n">' + U.hhmm(d.extraRepouso) + '</td></tr>'; }).join('') +
        '<tr class="tot"><td>Semana</td><td class="n">' + U.hhmm(S.trabalhadas) + '</td><td class="n">' + U.hhmm(S.normais) + '</td><td class="n">' + U.hhmm(S.extraDiaria) + (S.extraSemanal ? ' + ' + U.hhmm(S.extraSemanal) + ' sem.' : '') + '</td><td class="n">' + U.hhmm(S.extraRepouso) + '</td></tr></tbody></table></div>' +
        '<p class="nota">Excesso diário: horas acima de ' + U.hhmm(r.regra.diario) + ' em dia de trabalho. Excesso semanal: horas normais acima de ' + r.regra.semanal + 'h na semana. Horas em dia de repouso: adicional de repouso.</p></div>';
    }
    var cmp = r.comparacao, max = Math.max.apply(null, cmp.map(function (c) { return c.total; }).concat([0.01]));
    h += '<div class="painel"><div class="painel-cab"><h2>Impacto da redução da jornada</h2></div><p class="nota" style="margin:-6px 0 12px">' + (r.modo === 'semana' ? 'A mesma semana' : 'As mesmas horas') + ' em cada etapa da EC 141/2026, com o salário mantido: muda o divisor' + (r.modo === 'semana' ? ', o limite semanal e os dias de repouso' : '') + '.</p>' +
      '<div class="cmp-barras">' + cmp.map(function (c) { return '<div class="lin' + (c.tipo === r.regra.tipo ? ' atual' : '') + '"><span>' + ({ '44': '44h · 6x1', '42': '42h · 5x2', '40': '40h · 5x2' })[c.tipo] + '</span><div class="trilho"><span style="width:' + (c.total / max * 100).toFixed(2) + '%"></span></div><b>' + brl(c.total) + '</b></div>'; }).join('') + '</div>' +
      '<div class="scroll"><table class="stack"><thead><tr><th>Jornada</th><th class="n">Divisor</th><th class="n">Hora normal</th><th class="n">Horas extras</th><th class="n">Total com DSR</th><th class="n">Diferença x 44h</th></tr></thead><tbody>' +
      cmp.map(function (c) { return '<tr' + (c.tipo === r.regra.tipo ? ' class="tot"' : '') + '><td>' + esc(c.rotulo) + (c.inicio ? '<span class="ref">desde ' + U.dataISOparaBR(c.inicio) + '</span>' : '<span class="ref">até ' + U.dataISOparaBR(J.fase42.inicio, -1) + '</span>') + '</td><td class="n">' + c.divisor + '</td><td class="n">R$ ' + U.num(c.valorHora, 2) + '</td><td class="n">' + U.hhmm(c.horas) + '</td><td class="n">' + brl(c.total) + '</td><td class="n">' + (c.diferenca > 0 ? '+' : '') + brl(c.diferenca) + '</td></tr>'; }).join('') +
      '</tbody></table></div></div>';
    h += '<div class="transf"><p>Levar ' + brl(r.totalHE) + (D.calcular ? ' + DSR ' + brl(D.valor) : '') + ' para o contracheque</p><button type="button" class="btn prim" id="btnTransfH">Transferir para a Calculadora de Salário Líquido</button></div>';
    var mem = '<p class="formula">Base da hora = ' + brl(r.entradas.salario) + (r.entradas.adicionaisBase ? ' + ' + brl(r.entradas.adicionaisBase) : '') + ' = ' + brl(r.baseHora) + '<br>Valor da hora = ' + brl(r.baseHora) + ' ÷ ' + U.numFlex(r.divisor, 2) + ' = R$ ' + U.num(r.valorHora, 4) + '<br>' +
      r.linhas.filter(function (x) { return x.horas; }).map(function (x) { return esc(x.rotulo) + ': ' + U.num(x.horas, 4) + ' h × R$ ' + U.num(x.valorHora, 4) + ' = ' + brl(x.total); }).join('<br>') +
      (r.semana ? '<br>Semana: ' + U.num(r.semana.extraUteis, 4) + ' h em dia de trabalho e ' + U.num(r.semana.extraRepouso, 4) + ' h em repouso × ' + U.num(r.semanas, 4) + ' semanas' : '') +
      (D.calcular ? '<br>DSR = ' + brl(r.totalHE) + ' ÷ ' + D.uteis + ' × ' + D.descanso + ' = ' + brl(D.valor) : '') + '</p>' +
      '<p class="nota">Calendário de ' + U.compExtenso(r.competencia) + ': ' + D.calendario.repousosSemanais + ' dias de repouso semanal' + (D.calendario.misto ? ' (troca de 6x1 para 5x2 em ' + U.dataISOparaBR(J.fase42.inicio) + ')' : '') + (D.calendario.feriados.length ? '; feriados em dia de trabalho: ' + D.calendario.feriados.map(function (f) { return f.dia + ' (' + esc(f.nome) + ')'; }).join(', ') : '') + '.</p>';
    h += '<details class="mem"><summary>Memória de cálculo</summary><div class="corpo">' + mem + '</div></details>' + fundHtml(r) + acoesHtml('horas') + rodapeRes(r);
    box.innerHTML = h;
    $('btnTransfH').addEventListener('click', function () { transferir('horas'); });
  }

  /* ------------------------ integração entre telas ------------------------ */
  function transferir(origem) {
    var r = estado.ultimo[origem === 'noturno' ? 'noturno' : 'horas'];
    if (!r) return;
    var campos = origem === 'noturno' ? [['adicionalNoturno', r.valores.adicional], ['dsrNoturno', r.valores.dsr]] : [['horasExtras', r.totalHE], ['dsrHorasExtras', r.dsr.valor]];
    campos.forEach(function (c) { $(c[0]).value = c[1] ? U.num(c[1], 2) : ''; });
    var sal = U.lerNumero($('salario').value);
    var salOrig = origem === 'noturno' ? r.valores.salario : +r.entradas.salario;
    if (!(sal > 0)) $('salario').value = U.num(salOrig, 2);
    definirComp('competencia', r.competencia);
    mostrarAba('salario');
    calcularSalario();
    campos.forEach(function (c) { var el = $(c[0]); el.style.transition = 'background .6s'; el.style.background = 'var(--ok-soft)'; setTimeout(function () { el.style.background = ''; }, 1600); });
    $(campos[0][0]).scrollIntoView({ block: 'center', behavior: 'smooth' });
    toast((origem === 'noturno' ? 'Adicional noturno' : 'Horas extras') + ' e DSR transferidos para o salário líquido.');
  }

  /* ------------------------------ eventos ------------------------------ */
  var CALC = { salario: calcularSalario, noturno: calcularNoturno, horas: calcularHoras };
  var FORM = { salario: 'formSalario', noturno: 'formNoturno', horas: 'formHoras' };
  var timers = {};
  Object.keys(FORM).forEach(function (k) {
    var f = $(FORM[k]);
    function agenda() { clearTimeout(timers[k]); timers[k] = setTimeout(function () { CALC[k](); salvarRascunhos(); }, 140); }
    f.addEventListener('input', agenda);
    f.addEventListener('change', agenda);
    f.addEventListener('submit', function (ev) { ev.preventDefault(); });
  });
  MOEDA.forEach(function (id) { var el = $(id); if (el) el.addEventListener('blur', function () { fmtMoedaCampo(el); }); });
  $('formSalario').addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-seg="temDependentes"] button, [data-seg="vtModo"] button');
    if (!b) return;
    var dep = seg('temDependentes') === 'sim';
    $('campoDependentes').hidden = !dep;
    var vt = seg('vtModo');
    qa('[data-vt]').forEach(function (el) { el.hidden = el.getAttribute('data-vt') !== vt; });
  });
  function syncSalarioVisivel() {
    $('campoDependentes').hidden = seg('temDependentes') !== 'sim';
    var vt = seg('vtModo'); qa('[data-vt]').forEach(function (el) { el.hidden = el.getAttribute('data-vt') !== vt; });
  }
  $('regimeJornada').addEventListener('change', function () { if (seg('modoH') === 'semana') aplicarRepousos(); });
  qa('select', document.querySelector('[data-comp="competenciaH"]')).forEach(function (s) { s.addEventListener('change', function () { if (seg('modoH') === 'semana' && $('regimeJornada').value === 'auto') aplicarRepousos(); }); });
  qa('select', document.querySelector('[data-comp="competenciaN"]')).forEach(function (s) {
    s.addEventListener('change', function () {
      if ($('divisorN').getAttribute('data-manual')) return;
      var rv = versaoPara(lerCompCaixa('competenciaN'));
      var f = HE.faseDaCompetencia(lerCompCaixa('competenciaN'), rv.versao.jornada || Param.JORNADA_PADRAO).fase;
      $('divisorN').value = f === '44' ? '220' : f === '42' ? '210' : '200';
    });
  });
  $('divisorN').addEventListener('change', function () { $('divisorN').setAttribute('data-manual', '1'); });

  /* ------------------------ rascunho dos formulários ------------------------ */
  function salvarRascunhos() {
    if (!estado.guardar) return;
    gravarLS('formularios', { salario: lerSalario(), noturno: lerNoturno(), horas: lerHoras() });
  }

  /* ------------------------------ exportação ------------------------------ */
  var downloadsP = null;
  function capacidadeDownloads() {
    if (!downloadsP) {
      downloadsP = (window.claude && typeof window.claude.use === 'function')
        ? Promise.resolve(window.claude.use('downloads')).catch(function () { return null; })
        : Promise.resolve(undefined);
    }
    return downloadsP;
  }
  function noClaude() { return !!(window.claude && typeof window.claude.use === 'function'); }
  async function salvarArquivo(nome, dados, mime) {
    var dl = await capacidadeDownloads();
    if (dl) {
      try {
        var res = await dl.save({ filename: nome, data: dados });
        if (res && res.status === 'saved') toast('Arquivo salvo: ' + nome);
      } catch (err) {
        var c = err && err.code;
        toast(c === 'declined' ? 'Download cancelado.' : c === 'rate_limited' ? 'Já há um download aguardando confirmação. Tente de novo em instantes.' : 'Não foi possível salvar o arquivo nesta visualização.');
      }
      return;
    }
    if (dl === null) { toast('Downloads indisponíveis nesta visualização. Abra a calculadora pelo link do GitHub para exportar.'); return; }
    var url = URL.createObjectURL(new Blob([dados], { type: mime }));
    var a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    toast('Arquivo gerado: ' + nome);
  }
  var NOME_ARQ = { salario: 'Salario_liquido', noturno: 'Adicional_noturno', horas: 'Horas_extras' };
  async function exportar(calc, tipo, botao) {
    var r = estado.ultimo[calc];
    if (!r) { toast('Corrija os dados destacados antes de exportar.'); return; }
    var span = botao.querySelector('span'), txt = span ? span.textContent : '';
    botao.disabled = true; if (span) span.textContent = 'Gerando…';
    try {
      var nome = NOME_ARQ[calc] + '_' + r.competencia + '.' + tipo;
      if (tipo === 'pdf') {
        if (!window.PDFLib) throw new Error('A biblioteca de PDF não carregou. Verifique a conexão e recarregue a página.');
        await salvarArquivo(nome, await window.DPPdf.gerar(r, window.PDFLib), 'application/pdf');
      } else {
        if (!window.JSZip) throw new Error('A biblioteca de planilhas não carregou. Verifique a conexão e recarregue a página.');
        var u8 = calc === 'salario' ? await window.DPXlsx.gerarSalario(r, window.JSZip, versaoPara(r.competencia).versao)
          : calc === 'noturno' ? await window.DPXlsx.gerarNoturno(r, window.JSZip) : await window.DPXlsx.gerarHorasExtras(r, window.JSZip);
        await salvarArquivo(nome, u8, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      }
    } catch (err) { toast(err && err.message ? err.message : 'Falha ao gerar o arquivo.'); }
    finally { botao.disabled = false; if (span) span.textContent = txt; }
  }

  /* --------------------------- compartilhamento --------------------------- */
  function resumoTexto(calc, r) {
    var l = [];
    if (calc === 'salario') l = ['Simulação de salário líquido — ' + U.compBR(r.competencia), 'Proventos: ' + brl(r.totais.proventos), 'INSS: ' + brl(r.totais.inss) + ' · IRRF: ' + brl(r.totais.irrf), 'Outros descontos: ' + brl(r.totais.outrosDescontos), 'Salário líquido: ' + brl(r.totais.liquido), 'FGTS do mês (empregador): ' + brl(r.totais.fgts)];
    else if (calc === 'noturno') l = ['Simulação de adicional noturno — ' + U.compBR(r.competencia), 'Salário ' + brl(r.valores.salario) + ' · divisor ' + r.valores.divisor + ' · ' + U.pct(r.valores.percentual), 'Horas convertidas: ' + U.hhmm(r.valores.horasApuradas), 'Adicional: ' + brl(r.valores.adicional) + ' · DSR: ' + brl(r.valores.dsr), 'Total: ' + brl(r.valores.total)];
    else l = ['Simulação de horas extras — ' + U.compBR(r.competencia), r.regra.rotulo + ' · divisor ' + r.divisor, 'Horas extras: ' + U.hhmm(r.horas) + ' = ' + brl(r.totalHE) + ' · DSR: ' + brl(r.dsr.valor), 'Total: ' + brl(r.total)];
    l.push('Parâmetros: ' + r.parametros.nome + '. Valores de simulação.');
    return l.join('\n');
  }
  function linkCompartilhado(calc) {
    var e = calc === 'salario' ? lerSalario() : calc === 'noturno' ? lerNoturno() : lerHoras();
    try {
      var json = JSON.stringify({ c: calc, e: e });
      var b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return location.href.split('#')[0] + '#s=' + b64;
    } catch (err) { return null; }
  }
  async function compartilhar(calc) {
    var r = estado.ultimo[calc]; if (!r) return;
    var texto = resumoTexto(calc, r);
    var link = noClaude() ? null : linkCompartilhado(calc);
    if (!noClaude() && navigator.share) {
      try { await navigator.share({ title: 'Simulação', text: texto, url: link || undefined }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(texto + (link ? '\n\nAbrir a simulação: ' + link : ''));
      toast(link ? 'Resumo e link copiados. O link leva os valores digitados: compartilhe com cuidado.' : 'Resumo copiado para a área de transferência.');
    } catch (err) { toast('Não foi possível copiar. Use o PDF para compartilhar.'); }
  }
  function lerLinkCompartilhado() {
    var m = /^#s=([A-Za-z0-9_-]+)$/.exec(location.hash || '');
    if (!m) return false;
    try {
      var s = m[1].replace(/-/g, '+').replace(/_/g, '/');
      var o = JSON.parse(decodeURIComponent(escape(atob(s))));
      if (o.c === 'salario') preencherSalario(o.e); else if (o.c === 'noturno') preencherNoturno(o.e); else if (o.c === 'horas') preencherHoras(o.e); else return false;
      syncSalarioVisivel();
      mostrarAba(o.c, true);
      toast('Simulação compartilhada carregada.');
      return true;
    } catch (err) { return false; }
  }

  /* ------------------------------ ações ------------------------------ */
  var LIMPAR = {
    salario: function () {
      MOEDA.forEach(function (id) { if ($(id) && !/N$|H$|adicionaisBase/.test(id)) $(id).value = ''; });
      definirSeg('temDependentes', 'nao'); $('dependentes').value = 1; definirSeg('vtModo', 'percentual'); $('vtPercentual').value = '0';
      chipsPadrao(versaoPara(lerCompCaixa('competencia')).versao, true); syncSalarioVisivel();
    },
    noturno: function () {
      ['salarioN', 'divisorCustom', 'horasNoturnas', 'jorInicio', 'jorFim', 'intInicio', 'intFim', 'uteisManual', 'descansoManual'].forEach(function (id) { $(id).value = ''; });
      $('percentual').value = '20'; $('regime').value = 'urbano'; $('horaReduzida').checked = true; $('prorrogacao').checked = false; $('jaConvertidas').checked = false; $('diasTrab').value = ''; $('feriadosExtras').value = 0; $('escalaDsr').value = 'auto';
    },
    horas: function () {
      ['salarioH', 'adicionaisBase', 'semanasMes', 'he50', 'he100', 'heOutras', 'pctOutras', 'uteisManualH', 'descansoManualH', 'divisorHCustom'].forEach(function (id) { $(id).value = ''; });
      HE.DIAS.forEach(function (d) { $('sem-' + d.id).value = ''; }); aplicarRepousos();
      $('pctUtil').value = '50'; $('pctRepouso').value = '100'; $('regimeJornada').value = 'auto'; $('divisorH').value = 'auto'; $('acordo42').checked = false; $('feriadosExtrasH').value = 0;
    }
  };
  var LER = { salario: lerSalario, noturno: lerNoturno, horas: lerHoras };
  var PREENCHER = { salario: preencherSalario, noturno: preencherNoturno, horas: preencherHoras };
  var TIPO_NOME = { salario: 'Salário líquido', noturno: 'Adicional noturno', horas: 'Horas extras' };
  function principal(calc, r) {
    if (calc === 'salario') return { v: r.totais.liquido, d: 'Bruto ' + brl(r.totais.proventos) + ' · INSS ' + brl(r.totais.inss) + ' · IRRF ' + brl(r.totais.irrf) };
    if (calc === 'noturno') return { v: r.valores.total, d: U.hhmm(r.valores.horasApuradas) + ' convertidas · ' + U.pct(r.valores.percentual) + ' · divisor ' + r.valores.divisor };
    return { v: r.total, d: r.regra.rotulo + ' · ' + U.hhmm(r.horas) + ' extras' };
  }
  function salvarHistorico(calc, silencioso) {
    var r = estado.ultimo[calc];
    if (!r) { if (!silencioso) toast('Nada para salvar: corrija os dados destacados.'); return false; }
    var p = principal(calc, r);
    estado.historico.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tipo: calc, em: new Date().toISOString(), competencia: r.competencia, valor: p.v, detalhe: p.d, rotulo: TIPO_NOME[calc] + ' · ' + U.compBR(r.competencia), entradas: LER[calc]() });
    estado.historico = estado.historico.slice(0, 60);
    if (estado.guardar) gravarLS('historico', estado.historico);
    if (!silencioso) toast('Simulação salva no histórico' + (estado.guardar ? '.' : ' desta sessão.'));
    return true;
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-acao]');
    if (!b) return;
    var calc = b.closest('[data-acoes]').getAttribute('data-acoes'), acao = b.getAttribute('data-acao');
    if (acao === 'salvar') salvarHistorico(calc);
    else if (acao === 'nova') { var ok = salvarHistorico(calc, true); LIMPAR[calc](); CALC[calc](); window.scrollTo({ top: 0, behavior: 'smooth' }); toast(ok ? 'Simulação anterior guardada no histórico. Comece a nova.' : 'Formulário pronto para uma nova simulação.'); }
    else if (acao === 'limpar') { LIMPAR[calc](); CALC[calc](); toast('Campos limpos.'); }
    else if (acao === 'pdf' || acao === 'xlsx') exportar(calc, acao, b);
    else if (acao === 'imprimir') {
      if (noClaude()) { toast('A visualização do Claude não permite imprimir direto: gerando o PDF para você imprimir.'); exportar(calc, 'pdf', b); return; }
      qa('details.mem').forEach(function (d) { d.setAttribute('data-estava', d.open ? '1' : ''); d.open = true; });
      window.print();
      qa('details.mem').forEach(function (d) { d.open = !!d.getAttribute('data-estava'); });
    } else if (acao === 'compartilhar') compartilhar(calc);
  });

  /* ------------------------------ histórico ------------------------------ */
  var selecionados = {};
  $('guardarHist').checked = estado.guardar;
  $('guardarHist').addEventListener('change', function () {
    estado.guardar = this.checked;
    gravarLS('guardarHistorico', estado.guardar);
    if (estado.guardar) { gravarLS('historico', estado.historico); salvarRascunhos(); toast('Histórico guardado neste navegador.'); }
    else { apagarLS('historico'); apagarLS('formularios'); toast('Histórico apagado deste navegador; segue só nesta sessão.'); }
  });
  $('btnLimparHist').addEventListener('click', function () {
    if (!estado.historico.length) return;
    if (this.getAttribute('data-conf') !== '1') { this.setAttribute('data-conf', '1'); this.textContent = 'Confirmar: apagar tudo'; var bt = this; setTimeout(function () { bt.removeAttribute('data-conf'); bt.textContent = 'Apagar histórico'; }, 4000); return; }
    estado.historico = []; selecionados = {}; apagarLS('historico'); this.removeAttribute('data-conf'); this.textContent = 'Apagar histórico'; desenharHistorico(); $('comparacao').innerHTML = '';
  });
  function desenharHistorico() {
    var lista = $('histLista');
    if (!estado.historico.length) { lista.innerHTML = '<div class="vazio">Nenhuma simulação salva. Use "Salvar no histórico" ou "Nova simulação" em qualquer calculadora.</div>'; atualizarBotaoComparar(); return; }
    lista.innerHTML = estado.historico.map(function (h) {
      return '<div class="hist-item"><input type="checkbox" data-sel="' + h.id + '"' + (selecionados[h.id] ? ' checked' : '') + ' aria-label="Selecionar para comparar" style="width:22px;height:22px;accent-color:var(--ctps)">' +
        '<div><div class="t"><span class="tag">' + esc(TIPO_NOME[h.tipo]) + '</span>' + esc(U.compBR(h.competencia)) + '</div><div class="s">' + esc(h.detalhe) + ' · salva em ' + esc(U.dataHora(new Date(h.em))) + '</div></div>' +
        '<div class="v">' + brl(h.valor) + '</div><div class="bt"><button type="button" class="btn pequeno" data-abrir="' + h.id + '">Abrir na calculadora</button><button type="button" class="btn pequeno" data-excluir="' + h.id + '">Excluir</button></div></div>';
    }).join('');
    atualizarBotaoComparar();
  }
  function atualizarBotaoComparar() {
    var ids = Object.keys(selecionados).filter(function (k) { return selecionados[k]; });
    var tipos = {}; ids.forEach(function (id) { var h = achar(id); if (h) tipos[h.tipo] = 1; });
    $('btnComparar').disabled = !(ids.length >= 2 && ids.length <= 4 && Object.keys(tipos).length === 1);
    $('btnComparar').textContent = ids.length ? 'Comparar selecionadas (' + ids.length + ')' : 'Comparar selecionadas';
  }
  function achar(id) { return estado.historico.filter(function (h) { return h.id === id; })[0]; }
  $('histLista').addEventListener('change', function (ev) { var id = ev.target.getAttribute('data-sel'); if (id) { selecionados[id] = ev.target.checked; atualizarBotaoComparar(); } });
  $('histLista').addEventListener('click', function (ev) {
    var a = ev.target.getAttribute('data-abrir'), x = ev.target.getAttribute('data-excluir');
    if (a) { var h = achar(a); PREENCHER[h.tipo](h.entradas); syncSalarioVisivel(); mostrarAba(h.tipo); CALC[h.tipo](); toast('Simulação carregada.'); }
    if (x) { estado.historico = estado.historico.filter(function (h) { return h.id !== x; }); delete selecionados[x]; if (estado.guardar) gravarLS('historico', estado.historico); desenharHistorico(); }
  });
  var LINHAS_CMP = {
    salario: [['Competência', function (r) { return U.compBR(r.competencia); }], ['Salário-base', function (r) { return r.totais.salarioBase; }, 1], ['Total de proventos', function (r) { return r.totais.proventos; }, 1], ['INSS', function (r) { return r.totais.inss; }, 1], ['Base do IRRF', function (r) { return r.totais.baseIrrf; }, 1], ['IRRF', function (r) { return r.totais.irrf; }, 1], ['Outros descontos', function (r) { return r.totais.outrosDescontos; }, 1], ['Total de descontos', function (r) { return r.totais.descontos; }, 1], ['Salário líquido', function (r) { return r.totais.liquido; }, 1, 1], ['FGTS do mês', function (r) { return r.totais.fgts; }, 1]],
    noturno: [['Competência', function (r) { return U.compBR(r.competencia); }], ['Salário-base', function (r) { return r.valores.salario; }, 1], ['Divisor', function (r) { return r.valores.divisor + 'h'; }], ['Percentual', function (r) { return U.pct(r.valores.percentual); }], ['Horas convertidas', function (r) { return U.hhmm(r.valores.horasApuradas); }], ['Adicional noturno', function (r) { return r.valores.adicional; }, 1], ['Reflexo no DSR', function (r) { return r.valores.dsr; }, 1], ['Total', function (r) { return r.valores.total; }, 1, 1]],
    horas: [['Competência', function (r) { return U.compBR(r.competencia); }], ['Jornada', function (r) { return r.regra.rotulo; }], ['Divisor', function (r) { return String(r.divisor); }], ['Valor da hora', function (r) { return 'R$ ' + U.num(r.valorHora, 4); }], ['Horas extras', function (r) { return U.hhmm(r.horas); }], ['Valor das horas extras', function (r) { return r.totalHE; }, 1], ['Reflexo no DSR', function (r) { return r.dsr.valor; }, 1], ['Total', function (r) { return r.total; }, 1, 1]]
  };
  $('btnComparar').addEventListener('click', function () {
    var ids = Object.keys(selecionados).filter(function (k) { return selecionados[k]; });
    var hs = ids.map(achar).filter(Boolean);
    if (hs.length < 2) return;
    var tipo = hs[0].tipo, MOT = { salario: Sal, noturno: Not, horas: HE };
    var rs = hs.map(function (h) { return MOT[tipo].calcular(h.entradas, versaoPara(h.entradas.competencia).versao); });
    if (rs.some(function (r) { return !r.ok; })) { toast('Uma das simulações não pôde ser recalculada.'); return; }
    var linhas = LINHAS_CMP[tipo];
    var html = '<div class="painel"><div class="painel-cab"><h2>Comparação de cenários · ' + esc(TIPO_NOME[tipo]) + '</h2></div><div class="scroll"><table><thead><tr><th></th>' +
      hs.map(function (h, i) { return '<th class="n">Cenário ' + (i + 1) + '<span class="ref">' + esc(U.dataHora(new Date(h.em))) + '</span></th>'; }).join('') + '</tr></thead><tbody>' +
      linhas.map(function (l) {
        var vs = rs.map(function (r) { return l[1](r); });
        return '<tr' + (l[3] ? ' class="tot"' : '') + '><td>' + l[0] + '</td>' + vs.map(function (v, i) {
          if (!l[2]) return '<td class="n">' + esc(v) + '</td>';
          var dif = i ? U.r2(v - vs[0]) : 0;
          return '<td class="n">' + brl(v) + (i && dif ? '<span class="ref">' + (dif > 0 ? '+' : '') + brl(dif) + '</span>' : '') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div><p class="nota">Diferenças calculadas em relação ao cenário 1, recalculadas com os parâmetros de cada competência.</p></div>';
    $('comparacao').innerHTML = html;
    $('comparacao').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ======================== PAINEL ADMINISTRATIVO ======================== */
  async function hashPin(p) {
    try {
      var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('dp-calc:' + p));
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    } catch (e) { var h = 0; for (var i = 0; i < p.length; i++) h = (h * 31 + p.charCodeAt(i)) | 0; return 'x' + h; }
  }
  function textoPin() {
    var tem = lerLS('pin', null);
    $('pinTexto').textContent = tem ? 'Digite o PIN para alterar tabelas e regras. O PIN evita alterações acidentais neste aparelho; não é um controle de segurança.'
      : 'Crie um PIN (4 a 8 dígitos) para proteger o painel neste aparelho contra alterações acidentais. As alterações ficam neste navegador e podem ser exportadas em JSON.';
    $('btnPin').textContent = tem ? 'Entrar' : 'Criar PIN e entrar';
  }
  $('btnPin').addEventListener('click', async function () {
    var p = $('pin').value.trim();
    if (!/^\d{4,8}$/.test(p)) { $('err-pin').textContent = 'Use de 4 a 8 dígitos.'; return; }
    var h = await hashPin(p), salvo = lerLS('pin', null);
    if (salvo && salvo !== h) { $('err-pin').textContent = 'PIN incorreto.'; return; }
    if (!salvo && !gravarLS('pin', h)) toast('Este navegador não guarda dados: o painel funciona só nesta sessão.');
    $('err-pin').textContent = ''; $('pin').value = '';
    estado.adminAberto = true; desenharAdmin();
  });
  $('pin').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); $('btnPin').click(); } });

  function todasVersoes() { return Param.VERSOES_OFICIAIS.concat(estado.versoes); }
  function persistirVersoes() { if (!gravarLS('versoes', estado.versoes)) toast('Não foi possível gravar neste navegador: exporte o JSON para não perder as alterações.'); }
  function vigenteHoje() { return Param.resolver(U.compAtual(), estado.versoes).versao.id; }

  function desenharAdmin() {
    textoPin();
    $('admTrava').hidden = estado.adminAberto;
    var c = $('admConteudo');
    c.hidden = !estado.adminAberto;
    if (!estado.adminAberto) return;
    if (estado.editando) { desenharEditor(); return; }
    var vh = vigenteHoje();
    var itens = todasVersoes().slice().sort(function (a, b) { return a.vigenciaInicio < b.vigenciaInicio ? 1 : a.vigenciaInicio > b.vigenciaInicio ? -1 : 0; });
    c.innerHTML = '<div class="painel"><div class="hist-topo"><h2>Versões de parâmetros</h2><div class="acoes"><button type="button" class="btn prim" id="admNova">Nova versão a partir da vigente</button><button type="button" class="btn" id="admExportar">Exportar JSON</button><button type="button" class="btn" id="admCopiar">Copiar JSON</button><label class="btn" style="cursor:pointer">Importar JSON<input type="file" accept="application/json,.json" id="admImportar" hidden></label><button type="button" class="btn" id="admSair">Bloquear painel</button></div></div>' +
      '<p class="nota" style="margin:0 0 12px">Cada versão vale para as competências da sua vigência; as anteriores ficam guardadas para simulações retroativas. Uma versão nova nasce como rascunho e só entra nos cálculos depois de validada e publicada. Versões criadas aqui ficam neste navegador: exporte o JSON para guardá-las no repositório.</p>' +
      '<div class="adm-lista">' + itens.map(function (v) {
        return '<div class="adm-item"><div><h3>' + esc(v.nome) + '<span class="st ' + v.status + '">' + ({ oficial: 'Oficial (embutida)', publicada: 'Publicada', rascunho: 'Rascunho' })[v.status] + '</span>' + (v.id === vh ? '<span class="st vigente">Vigente hoje</span>' : '') + '</h3>' +
          '<div class="nota">Vigência: ' + esc(Param.rotuloVigencia(v)) + ' · INSS teto ' + brl(v.inss.teto) + ' · IRRF isenção até ' + brl(v.irrf.faixas[0].ate) + (v.reducao && v.reducao.ativa ? ' + redução até ' + brl(v.reducao.limiteSuperior) : '') + '</div><div class="nota">Fonte: ' + esc(v.fonte || '—') + '</div></div>' +
          '<div class="acoes" style="align-content:start;justify-content:flex-end"><button type="button" class="btn pequeno" data-ver="' + v.id + '">' + (v.status === 'rascunho' ? 'Editar' : 'Ver') + '</button><button type="button" class="btn pequeno" data-dup="' + v.id + '">Duplicar</button>' + (v.status === 'rascunho' ? '<button type="button" class="btn pequeno" data-del="' + v.id + '">Excluir</button>' : '') + '</div></div>';
      }).join('') + '</div></div>';
    $('admNova').addEventListener('click', function () { var b = Param.resolver(U.compAtual(), estado.versoes).versao; abrirRascunho(Param.novoRascunho(b)); });
    $('admSair').addEventListener('click', function () { estado.adminAberto = false; desenharAdmin(); });
    $('admExportar').addEventListener('click', function () { salvarArquivo('parametros-calculadoras.json', new TextEncoder().encode(JSON.stringify(estado.versoes, null, 2)), 'application/json'); });
    $('admCopiar').addEventListener('click', function () { navigator.clipboard.writeText(JSON.stringify(estado.versoes, null, 2)).then(function () { toast('JSON das versões copiado.'); }, function () { toast('Não foi possível copiar.'); }); });
    $('admImportar').addEventListener('change', function () {
      var f = this.files[0]; if (!f) return;
      f.text().then(function (t) {
        var arr = JSON.parse(t); if (!Array.isArray(arr)) arr = [arr];
        var n = 0;
        arr.forEach(function (v) { if (v && v.inss && v.irrf && v.vigenciaInicio) { var r = Param.novoRascunho(v); r.nome = (v.nome || 'Importada') + ' (importada)'; estado.versoes.push(r); n++; } });
        persistirVersoes(); desenharAdmin(); toast(n + ' versão(ões) importada(s) como rascunho: valide e publique.');
      }).catch(function () { toast('Arquivo JSON inválido.'); });
    });
    qa('[data-ver]', c).forEach(function (b) { b.addEventListener('click', function () { var v = todasVersoes().filter(function (x) { return x.id === b.getAttribute('data-ver'); })[0]; estado.editando = v; desenharAdmin(); }); });
    qa('[data-dup]', c).forEach(function (b) { b.addEventListener('click', function () { var v = todasVersoes().filter(function (x) { return x.id === b.getAttribute('data-dup'); })[0]; abrirRascunho(Param.novoRascunho(v)); }); });
    qa('[data-del]', c).forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.getAttribute('data-conf') !== '1') { b.setAttribute('data-conf', '1'); b.textContent = 'Confirmar exclusão'; return; }
        estado.versoes = estado.versoes.filter(function (v) { return v.id !== b.getAttribute('data-del'); }); persistirVersoes(); desenharAdmin();
      });
    });
  }
  function abrirRascunho(v) { estado.versoes.push(v); persistirVersoes(); estado.editando = v; desenharAdmin(); }

  function fmtEd(v) {
    if (v == null || !isFinite(v)) return '';
    if (Number.isInteger(v)) return U.num(v, 0);
    return Math.abs(v * 100 - Math.round(v * 100)) < 1e-7 ? U.num(v, 2) : U.numFlex(v, 6);
  }
  function campoEd(rot, caminho, tipo, valor, ro, extra) {
    var v = valor;
    if (tipo === 'pct') v = v == null ? '' : U.numFlex(v * 100, 4);
    else if (tipo === 'num') v = fmtEd(v);
    var attrs = ' data-cam="' + caminho + '" data-tipo="' + tipo + '"' + (ro ? ' disabled' : '');
    if (tipo === 'bool') return '<label class="chk"><input type="checkbox"' + attrs + (valor ? ' checked' : '') + '><span>' + rot + '</span></label>';
    if (tipo === 'texto') return '<div class="campo largo"><label>' + rot + '</label><input type="text" class="inp"' + attrs + ' value="' + esc(v || '') + '"></div>';
    if (tipo === 'hora') return '<div class="campo"><label>' + rot + '</label><input type="time" class="inp"' + attrs + ' value="' + esc(v || '') + '"></div>';
    if (tipo === 'data') return '<div class="campo"><label>' + rot + '</label><input type="date" class="inp"' + attrs + ' value="' + esc(v || '') + '"></div>';
    if (tipo === 'comp') return '<div class="campo"><label>' + rot + '</label><input type="month" class="inp"' + attrs + ' value="' + esc(v || '') + '" placeholder="AAAA-MM">' + (extra || '') + '</div>';
    return '<div class="campo"><label>' + rot + '</label><input type="text" inputmode="decimal" class="inp din"' + attrs + ' value="' + esc(v) + '"></div>';
  }
  function pegar(o, cam) { return cam.split('.').reduce(function (x, k) { return x == null ? x : x[k]; }, o); }
  function por(o, cam, v) { var ks = cam.split('.'), u = ks.pop(); var alvo = ks.reduce(function (x, k) { return x[k]; }, o); alvo[u] = v; }

  function desenharEditor() {
    var v = estado.editando, ro = v.status !== 'rascunho', c = $('admConteudo');
    var NOMES_INC = { salario: 'Salário-base' };
    Sal.PROVENTOS.concat(Sal.DESCONTOS).forEach(function (p) { NOMES_INC[p.campo] = p.descricao; });
    var inss = '<table class="ed-tab"><thead><tr><th>Faixa</th><th class="n">Até (R$)</th><th class="n">Alíquota (%)</th><th></th></tr></thead><tbody>' + v.inss.faixas.map(function (f, i) {
      return '<tr><td>' + (i + 1) + 'ª</td><td><input data-cam="inss.faixas.' + i + '.ate" data-tipo="num" value="' + fmtEd(f.ate) + '"' + (ro ? ' disabled' : '') + '></td><td><input data-cam="inss.faixas.' + i + '.aliquota" data-tipo="pct" value="' + U.numFlex(f.aliquota * 100, 4) + '"' + (ro ? ' disabled' : '') + '></td><td>' + (ro ? '' : '<button type="button" class="btn pequeno" data-rm="inss.' + i + '">Remover</button>') + '</td></tr>';
    }).join('') + '</tbody></table>' + (ro ? '' : '<button type="button" class="btn pequeno" data-add="inss">Incluir faixa</button>') + '<p class="nota">Teto = limite da última faixa: ' + brl(v.inss.faixas[v.inss.faixas.length - 1].ate) + '.</p>';
    var irrf = '<table class="ed-tab"><thead><tr><th>Faixa</th><th class="n">Até (R$)</th><th class="n">Alíquota (%)</th><th class="n">Parcela a deduzir</th><th></th></tr></thead><tbody>' + v.irrf.faixas.map(function (f, i) {
      var ult = i === v.irrf.faixas.length - 1;
      return '<tr><td>' + (i + 1) + 'ª</td><td>' + (ult ? '<span class="nota">acima</span>' : '<input data-cam="irrf.faixas.' + i + '.ate" data-tipo="num" value="' + fmtEd(f.ate) + '"' + (ro ? ' disabled' : '') + '>') + '</td><td><input data-cam="irrf.faixas.' + i + '.aliquota" data-tipo="pct" value="' + U.numFlex(f.aliquota * 100, 4) + '"' + (ro ? ' disabled' : '') + '></td><td><input data-cam="irrf.faixas.' + i + '.deduzir" data-tipo="num" value="' + fmtEd(f.deduzir) + '"' + (ro ? ' disabled' : '') + '></td><td>' + (ro || ult ? '' : '<button type="button" class="btn pequeno" data-rm="irrf.' + i + '">Remover</button>') + '</td></tr>';
    }).join('') + '</tbody></table>' + (ro ? '' : '<button type="button" class="btn pequeno" data-add="irrf">Incluir faixa</button>');
    var inc = '<table class="ed-tab"><thead><tr><th>Rubrica</th><th>INSS</th><th>IRRF</th><th>FGTS</th></tr></thead><tbody>' + Object.keys(v.incidencias).map(function (k) {
      return '<tr><td>' + esc(NOMES_INC[k] || k) + (Sal.DESCONTOS.some(function (d) { return d.campo === k; }) ? ' <span class="nota">(desconto: reduz a base)</span>' : '') + '</td>' + ['inss', 'irrf', 'fgts'].map(function (x) { return '<td><input type="checkbox" data-cam="incidencias.' + k + '.' + x + '" data-tipo="bool"' + (v.incidencias[k][x] ? ' checked' : '') + (ro ? ' disabled' : '') + '></td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table>';
    if (!v.jornada) v.jornada = U.clonar(Param.JORNADA_PADRAO);
    var N = v.noturno, J = v.jornada;
    var not = ['urbano', 'ruralLavoura', 'ruralPecuaria'].map(function (k) {
      var t = { urbano: 'Urbano', ruralLavoura: 'Rural – lavoura', ruralPecuaria: 'Rural – pecuária' }[k];
      return '<h4 style="margin:10px 0 6px">' + t + '</h4><div class="campos">' + campoEd('Início', 'noturno.' + k + '.inicio', 'hora', N[k].inicio, ro) + campoEd('Fim', 'noturno.' + k + '.fim', 'hora', N[k].fim, ro) + campoEd('Duração da hora (min)', 'noturno.' + k + '.minutosHora', 'num', N[k].minutosHora, ro) + campoEd('Percentual mínimo (%)', 'noturno.' + k + '.percentualMinimo', 'pct', N[k].percentualMinimo, ro) + '</div>';
    }).join('');
    var jor = [['anterior', 'Jornada anterior (6x1)'], ['fase42', '1ª etapa da EC 141/2026'], ['fase40', '2ª etapa da EC 141/2026']].map(function (x) {
      var f = J[x[0]];
      return '<h4 style="margin:10px 0 6px">' + x[1] + '</h4><div class="campos">' + (x[0] !== 'anterior' ? campoEd('Início', 'jornada.' + x[0] + '.inicio', 'data', f.inicio, ro) : '') + campoEd('Horas semanais', 'jornada.' + x[0] + '.semanal', 'num', f.semanal, ro) + campoEd('Limite diário (h)', 'jornada.' + x[0] + '.diario', 'num', f.diario, ro) + campoEd('Divisor', 'jornada.' + x[0] + '.divisor', 'num', f.divisor, ro) + '</div>';
    }).join('') + '<div class="campos" style="margin-top:10px">' + campoEd('Adicional mínimo de horas extras (%)', 'jornada.adicionalMinimo', 'pct', J.adicionalMinimo, ro) + campoEd('Adicional em repouso/feriado (%)', 'jornada.adicionalRepouso', 'pct', J.adicionalRepouso, ro) + campoEd('Limite de horas extras por dia', 'jornada.limiteExtraDiario', 'num', J.limiteExtraDiario, ro) + campoEd('Altos salários: vezes o teto do RGPS', 'jornada.fatorAltosSalarios', 'num', J.fatorAltosSalarios, ro) + '</div>';
    c.innerHTML = '<div class="painel"><div class="hist-topo"><h2>' + esc(v.nome) + '<span class="st ' + v.status + '">' + ({ oficial: 'Oficial (embutida)', publicada: 'Publicada', rascunho: 'Rascunho' })[v.status] + '</span></h2><button type="button" class="btn" id="edFechar">Voltar à lista</button></div>' +
      (ro ? '<p class="nota" style="margin:0 0 10px">Versão publicada: somente leitura. Para alterar, use "Duplicar como rascunho" e publique a nova versão com a vigência correta.</p>' : '') +
      '<div class="campos">' + campoEd('Nome da versão', 'nome', 'texto', v.nome, ro) + campoEd('Vigência inicial', 'vigenciaInicio', 'comp', v.vigenciaInicio, ro) + campoEd('Vigência final', 'vigenciaFim', 'comp', v.vigenciaFim, ro, '<span class="dica">Em branco: sem data final.</span>') + campoEd('Fonte oficial (ato, número e data)', 'fonte', 'texto', v.fonte, ro) + campoEd('Salário mínimo (R$)', 'salarioMinimo', 'num', v.salarioMinimo, ro) + '</div>' +
      '<div class="ed-sec"><h3>Tabela progressiva do INSS</h3><div class="scroll">' + inss + '</div></div>' +
      '<div class="ed-sec"><h3>Tabela progressiva do IRRF</h3><div class="scroll">' + irrf + '</div><div class="campos" style="margin-top:10px">' + campoEd('Dedução por dependente (R$)', 'irrf.dependente', 'num', v.irrf.dependente, ro) + campoEd('Desconto simplificado mensal (R$)', 'irrf.simplificado', 'num', v.irrf.simplificado, ro) + campoEd('Dispensa de retenção até (R$)', 'irrf.dispensaRetencao', 'num', v.irrf.dispensaRetencao, ro) + '</div></div>' +
      '<div class="ed-sec"><h3>Redução do imposto (Lei 15.270/2025)</h3>' + campoEd('Aplicar a redução nesta versão', 'reducao.ativa', 'bool', v.reducao.ativa, ro) + '<div class="campos" style="margin-top:8px">' + campoEd('Isenção total até (R$)', 'reducao.limiteIsencao', 'num', v.reducao.limiteIsencao, ro) + campoEd('Redução máxima (R$)', 'reducao.reducaoMaxima', 'num', v.reducao.reducaoMaxima, ro) + campoEd('Limite superior (R$)', 'reducao.limiteSuperior', 'num', v.reducao.limiteSuperior, ro) + campoEd('Constante (R$)', 'reducao.constante', 'num', v.reducao.constante, ro) + campoEd('Coeficiente', 'reducao.coeficiente', 'num', v.reducao.coeficiente, ro) + '</div></div>' +
      '<div class="ed-sec"><h3>Percentuais legais</h3><div class="campos">' + campoEd('FGTS (%)', 'percentuais.fgts', 'pct', v.percentuais.fgts, ro) + campoEd('Limite do vale-transporte (%)', 'percentuais.valeTransporteMax', 'pct', v.percentuais.valeTransporteMax, ro) + campoEd('Margem consignável (%)', 'percentuais.margemConsignavel', 'pct', v.percentuais.margemConsignavel, ro) + '</div></div>' +
      '<div class="ed-sec"><h3>Regras de incidência padrão</h3><div class="scroll">' + inc + '</div></div>' +
      '<div class="ed-sec"><h3>Adicional noturno</h3>' + not + '</div>' +
      '<div class="ed-sec"><h3>Jornada e horas extras (EC 141/2026)</h3>' + jor + '</div>' +
      '<div class="ed-sec"><h3>Validação e publicação</h3><div id="edValid"></div>' + (ro ? '' : campoEd('Conferi todos os valores com a fonte oficial', 'conferido', 'bool', v.conferido, ro)) +
      '<div class="acoes" style="margin-top:12px">' + (ro ? '<button type="button" class="btn" data-dup2="1">Duplicar como rascunho</button>' : '<button type="button" class="btn" id="edValidar">Validar</button><button type="button" class="btn" id="edTestar">Testar nas calculadoras</button><button type="button" class="btn prim" id="edPublicar">Publicar</button>') + '</div></div></div>';
    $('edFechar').addEventListener('click', function () { estado.editando = null; desenharAdmin(); });
    if (ro) { c.querySelector('[data-dup2]').addEventListener('click', function () { abrirRascunho(Param.novoRascunho(v)); }); return; }
    qa('[data-cam]', c).forEach(function (el) {
      el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', function () {
        var t = el.getAttribute('data-tipo'), cam = el.getAttribute('data-cam'), val;
        if (t === 'bool') val = el.checked;
        else if (t === 'num') val = U.lerNumero(el.value);
        else if (t === 'pct') { val = U.lerNumero(el.value); val = val == null || !isFinite(val) ? val : val / 100; }
        else val = el.value || (cam === 'vigenciaFim' ? null : '');
        por(v, cam, val);
        if (cam.indexOf('inss.faixas') === 0) v.inss.teto = v.inss.faixas[v.inss.faixas.length - 1].ate;
        v.conferido = cam === 'conferido' ? val : v.conferido;
        persistirVersoes();
      });
    });
    qa('[data-add]', c).forEach(function (b) { b.addEventListener('click', function () {
      var t = b.getAttribute('data-add');
      if (t === 'inss') { var u = v.inss.faixas[v.inss.faixas.length - 1]; v.inss.faixas.push({ ate: U.r2(u.ate * 1.5), aliquota: u.aliquota }); v.inss.teto = v.inss.faixas[v.inss.faixas.length - 1].ate; }
      else { var n = v.irrf.faixas.length; var pen = v.irrf.faixas[n - 2]; v.irrf.faixas.splice(n - 1, 0, { ate: U.r2((pen ? pen.ate : 1000) + 1000), aliquota: v.irrf.faixas[n - 1].aliquota, deduzir: v.irrf.faixas[n - 1].deduzir }); }
      persistirVersoes(); desenharEditor();
    }); });
    qa('[data-rm]', c).forEach(function (b) { b.addEventListener('click', function () {
      var p = b.getAttribute('data-rm').split('.'), lista = p[0] === 'inss' ? v.inss.faixas : v.irrf.faixas;
      if (lista.length <= (p[0] === 'inss' ? 1 : 2)) return;
      lista.splice(+p[1], 1); if (p[0] === 'inss') v.inss.teto = lista[lista.length - 1].ate;
      persistirVersoes(); desenharEditor();
    }); });
    function mostrarValidacao() {
      var r = Param.validar(v);
      $('edValid').innerHTML = (r.erros.length ? '<div class="avisos">' + r.erros.map(function (m) { return '<div class="aviso erro"><span class="tipo">Erro</span><span>' + esc(m) + '</span></div>'; }).join('') + '</div>' : '<div class="aviso"><span class="tipo">OK</span><span>Nenhum erro encontrado.</span></div>') +
        (r.alertas.length ? '<div class="avisos" style="margin-top:8px">' + r.alertas.map(function (m) { return '<div class="aviso atencao"><span class="tipo">Conferir</span><span>' + esc(m) + '</span></div>'; }).join('') + '</div>' : '');
      return r;
    }
    $('edValidar').addEventListener('click', mostrarValidacao);
    $('edTestar').addEventListener('click', function () {
      var r = mostrarValidacao();
      if (r.erros.length) { toast('Corrija os erros antes de testar.'); return; }
      estado.teste = v; $('faixaTeste').hidden = false; $('faixaTesteTxt').textContent = 'Testando o rascunho "' + v.nome + '": todas as calculadoras usam estes parâmetros, qualquer que seja a competência.';
      Object.keys(CALC).forEach(function (k) { CALC[k](); }); mostrarAba('salario');
    });
    $('edPublicar').addEventListener('click', function () {
      var r = mostrarValidacao();
      if (r.erros.length) { toast('A versão tem erros: corrija antes de publicar.'); return; }
      if (!v.conferido) { toast('Marque que conferiu os valores com a fonte oficial.'); return; }
      var b = this;
      if (b.getAttribute('data-conf') !== '1') { b.setAttribute('data-conf', '1'); b.textContent = 'Confirmar publicação (vigência ' + Param.rotuloVigencia(v) + ')'; return; }
      v.status = 'publicada'; v.publicadaEm = new Date().toISOString();
      persistirVersoes(); sairTeste(); estado.editando = null; desenharAdmin();
      Object.keys(CALC).forEach(function (k) { CALC[k](); });
      toast('Versão publicada: passa a valer para ' + Param.rotuloVigencia(v) + '.');
    });
    mostrarValidacao();
  }
  function sairTeste() { estado.teste = null; $('faixaTeste').hidden = true; }
  $('btnSairTeste').addEventListener('click', function () { sairTeste(); Object.keys(CALC).forEach(function (k) { CALC[k](); }); toast('Parâmetros vigentes restaurados.'); });

  /* ------------------------------ início ------------------------------ */
  var hoje = U.compAtual();
  ['competencia', 'competenciaN', 'competenciaH'].forEach(function (n) { montarComp(document.querySelector('[data-comp="' + n + '"]'), hoje); });
  (function () {
    var rv = versaoPara(hoje), f = HE.faseDaCompetencia(hoje, rv.versao.jornada || Param.JORNADA_PADRAO).fase;
    $('divisorN').value = f === '44' ? '220' : f === '42' ? '210' : '200';
    chipsPadrao(rv.versao, true);
  })();
  HE.DIAS.forEach(function (d, i) { $('sem-' + d.id).value = PRESETS['44b'].horas[i]; });
  aplicarRepousos();
  var salvos = estado.guardar ? lerLS('formularios', null) : null;
  if (salvos) { try { preencherSalario(salvos.salario); preencherNoturno(salvos.noturno); preencherHoras(salvos.horas); } catch (e) { /* formato antigo */ } }
  syncSalarioVisivel();
  var compartilhado = lerLinkCompartilhado();
  Object.keys(CALC).forEach(function (k) { CALC[k](); });
  if (!compartilhado) {
    var alvo = ABAS[(location.hash || '').replace('#', '')];
    if (alvo) mostrarAba(alvo, true);
  }
  window.addEventListener('hashchange', function () { var alvo = ABAS[(location.hash || '').replace('#', '')]; if (alvo) mostrarAba(alvo, true); else lerLinkCompartilhado() && Object.keys(CALC).forEach(function (k) { CALC[k](); }); });
  var rv0 = Param.resolver(hoje, estado.versoes).versao;
  $('rodapeVersao').textContent = 'Parâmetros vigentes em ' + U.compBR(hoje) + ': ' + rv0.nome + ' (' + Param.rotuloVigencia(rv0) + '). Fonte: ' + rv0.fonte + '.';
})();
