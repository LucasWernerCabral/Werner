/*
 * EXPORTAÇÃO EXCEL (XLSX) — Calculadoras Trabalhistas
 * Memória de cálculo com fórmulas editáveis (valores já calculados em cache) e
 * moeda em reais. Escritor OOXML próprio, empacotado com JSZip (injetado).
 * O escritor é o mesmo da Calculadora de Rescisão.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'), require('./motor-salario.js'));
  else root.DPXlsx = factory(root.DPUtil, root.DPSalario);
})(typeof self !== 'undefined' ? self : this, function (U, Motor) {
  'use strict';

/* ===================== escritor OOXML mínimo ===================== */

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  }

  function colLetra(c) {
    var s = '';
    while (c > 0) { var m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); }
    return s;
  }

  // Estilos (índices em cellXfs)
  var NUMFMT = { moeda: 164, pct: 165, data: 166, coef: 167, dataHora: 168, dec4: 169, horas: 170 };
  var ESTILOS = [
    // [chave, numFmtId, fontId, fillId, borderId, alinhamento]
    ['normal', 0, 0, 0, 0, null],
    ['titulo', 0, 2, 0, 0, null],
    ['sub', 0, 4, 0, 0, null],
    ['secao', 0, 5, 0, 3, null],
    ['cab', 0, 3, 2, 0, { v: 'center' }],
    ['cabDir', 0, 3, 2, 0, { h: 'right', v: 'center' }],
    ['rotulo', 0, 0, 0, 1, { v: 'top', wrap: true }],
    ['texto', 0, 0, 0, 1, { v: 'top', wrap: true }],
    ['textoCentro', 0, 0, 0, 1, { h: 'center', v: 'top' }],
    ['moeda', NUMFMT.moeda, 0, 0, 1, { v: 'top' }],
    ['moedaEntrada', NUMFMT.moeda, 0, 4, 1, null],
    ['numEntrada', 2, 0, 4, 1, null],
    ['intEntrada', 1, 0, 4, 1, null],
    ['dataEntrada', NUMFMT.data, 0, 4, 1, { h: 'left' }],
    ['data', NUMFMT.data, 0, 0, 1, { h: 'left' }],
    ['inteiro', 1, 0, 0, 1, { h: 'right' }],
    ['inteiroEsq', 1, 0, 0, 1, { h: 'left' }],
    ['decimal', 2, 0, 0, 1, null],
    ['pct', NUMFMT.pct, 0, 0, 1, null],
    ['pctEntrada', NUMFMT.pct, 0, 4, 1, null],
    ['coef', NUMFMT.coef, 0, 0, 1, null],
    ['totalRotulo', 0, 6, 5, 2, null],
    ['totalMoeda', NUMFMT.moeda, 6, 5, 2, null],
    ['liquidoRotulo', 0, 7, 2, 0, { v: 'center' }],
    ['liquidoMoeda', NUMFMT.moeda, 7, 2, 0, { v: 'center' }],
    ['nota', 0, 4, 0, 0, { v: 'top', wrap: true }],
    ['notaAlerta', 0, 8, 6, 0, { v: 'top', wrap: true }],
    ['trct', 0, 9, 0, 1, { h: 'center', v: 'top' }],
    ['muted', 0, 4, 0, 1, { v: 'top', wrap: true }],
    ['moedaMuted', NUMFMT.moeda, 4, 0, 1, { v: 'top' }],
    ['status', 0, 10, 7, 0, { v: 'center' }],
    ['dec4', NUMFMT.dec4, 0, 0, 1, null],
    ['horas', NUMFMT.horas, 0, 0, 1, null],
    ['horasEntrada', NUMFMT.horas, 0, 4, 1, null],
    ['textoEntrada', 0, 0, 4, 1, { h: 'center' }],
    ['moedaNeg', NUMFMT.moeda, 1, 0, 1, null]
  ];
  var IDX = {};
  ESTILOS.forEach(function (e, i) { IDX[e[0]] = i; });

  function stylesXml() {
    var fonts = [
      '<font><sz val="10"/><color rgb="FF1E2733"/><name val="Calibri"/><family val="2"/></font>',
      '<font><b/><sz val="10"/><color rgb="FF1E2733"/><name val="Calibri"/><family val="2"/></font>',
      '<font><b/><sz val="15"/><color rgb="FF1C3557"/><name val="Calibri"/><family val="2"/></font>',
      '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>',
      '<font><i/><sz val="9"/><color rgb="FF5B6778"/><name val="Calibri"/><family val="2"/></font>',
      '<font><b/><sz val="11"/><color rgb="FF1C3557"/><name val="Calibri"/><family val="2"/></font>',
      '<font><b/><sz val="10.5"/><color rgb="FF1C3557"/><name val="Calibri"/><family val="2"/></font>',
      '<font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>',
      '<font><sz val="9.5"/><color rgb="FF7A4A00"/><name val="Calibri"/><family val="2"/></font>',
      '<font><sz val="8.5"/><color rgb="FF5B6778"/><name val="Consolas"/><family val="3"/></font>',
      '<font><b/><sz val="10"/><color rgb="FF1C3557"/><name val="Calibri"/><family val="2"/></font>'
    ];
    var fills = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FF1C3557"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFEEF2F7"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF6D9"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFE1E8F2"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF1D6"/><bgColor indexed="64"/></patternFill></fill>',
      '<fill><patternFill patternType="solid"><fgColor rgb="FFE4ECF6"/><bgColor indexed="64"/></patternFill></fill>'
    ];
    var borders = [
      '<border><left/><right/><top/><bottom/><diagonal/></border>',
      '<border><left/><right/><top/><bottom style="hair"><color rgb="FFC9D2DE"/></bottom><diagonal/></border>',
      '<border><left/><right/><top style="thin"><color rgb="FF1C3557"/></top><bottom style="thin"><color rgb="FF1C3557"/></bottom><diagonal/></border>',
      '<border><left/><right/><top/><bottom style="medium"><color rgb="FF1C3557"/></bottom><diagonal/></border>'
    ];
    var xfs = ESTILOS.map(function (e) {
      var al = e[5];
      var alXml = al ? '<alignment' + (al.h ? ' horizontal="' + al.h + '"' : '') + (al.v ? ' vertical="' + al.v + '"' : '') + (al.wrap ? ' wrapText="1"' : '') + '/>' : '';
      return '<xf numFmtId="' + e[1] + '" fontId="' + e[2] + '" fillId="' + e[3] + '" borderId="' + e[4] + '" xfId="0"' +
        (e[1] ? ' applyNumberFormat="1"' : '') + ' applyFont="1" applyFill="1" applyBorder="1"' + (al ? ' applyAlignment="1">' + alXml + '</xf>' : '/>');
    });
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="7">' +
      '<numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00;[Red]\\-&quot;R$&quot;\\ #,##0.00"/>' +
      '<numFmt numFmtId="165" formatCode="0.00%"/>' +
      '<numFmt numFmtId="166" formatCode="dd/mm/yyyy"/>' +
      '<numFmt numFmtId="167" formatCode="0.000000"/>' +
      '<numFmt numFmtId="168" formatCode="dd/mm/yyyy\\ hh:mm"/>' +
      '<numFmt numFmtId="169" formatCode="#,##0.0000"/>' +
      '<numFmt numFmtId="170" formatCode="#,##0.00\\ &quot;h&quot;"/>' +
      '</numFmts>' +
      '<fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts>' +
      '<fills count="' + fills.length + '">' + fills.join('') + '</fills>' +
      '<borders count="' + borders.length + '">' + borders.join('') + '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>';
  }

  function Pasta() { this.abas = []; this.nomes = []; this.strings = []; this.stringIdx = {}; }
  Pasta.prototype.aba = function (nome) { var a = new Aba(this, nome); this.abas.push(a); return a; };
  Pasta.prototype.definirNome = function (nome, aba, linha, coluna) {
    this.nomes.push({ nome: nome, ref: "'" + aba.nome.replace(/'/g, "''") + "'!$" + colLetra(coluna) + '$' + linha });
  };
  Pasta.prototype.definirIntervalo = function (nome, aba, l1, c1, l2, c2) {
    this.nomes.push({ nome: nome, ref: "'" + aba.nome.replace(/'/g, "''") + "'!$" + colLetra(c1) + '$' + l1 + ':$' + colLetra(c2) + '$' + l2 });
  };
  Pasta.prototype.str = function (s) {
    s = String(s);
    if (!(s in this.stringIdx)) { this.stringIdx[s] = this.strings.length; this.strings.push(s); }
    return this.stringIdx[s];
  };

  function Aba(pasta, nome) {
    this.pasta = pasta; this.nome = nome; this.linhas = {}; this.colunas = []; this.mesclas = []; this.alturas = {};
    this.paisagem = false; this.congelar = null;
  }
  /** Grava célula. `c` pode ser valor simples ou {v, f, s}. */
  Aba.prototype.set = function (linha, coluna, c, estilo) {
    if (c == null || typeof c !== 'object' || c instanceof Date) c = { v: c };
    if (estilo) c.s = estilo;
    (this.linhas[linha] = this.linhas[linha] || {})[coluna] = c;
    return c;
  };
  Aba.prototype.linha = function (linha, valores, estilos) {
    var self = this;
    valores.forEach(function (v, i) {
      if (v === undefined) return;
      var est = Array.isArray(estilos) ? estilos[i] : estilos;
      self.set(linha, i + 1, v, est);
    });
  };
  Aba.prototype.ref = function (linha, coluna, absoluto) {
    return absoluto ? '$' + colLetra(coluna) + '$' + linha : colLetra(coluna) + linha;
  };
  Aba.prototype.refExt = function (linha, coluna) {
    return "'" + this.nome.replace(/'/g, "''") + "'!$" + colLetra(coluna) + '$' + linha;
  };
  Aba.prototype.mesclar = function (l1, c1, l2, c2) { this.mesclas.push(colLetra(c1) + l1 + ':' + colLetra(c2) + l2); };

  Aba.prototype.xml = function () {
    var pasta = this.pasta;
    var linhasNum = Object.keys(this.linhas).map(Number).sort(function (a, b) { return a - b; });
    var maxCol = 1;
    var corpo = linhasNum.map(function (ln) {
      var cels = this.linhas[ln];
      var cols = Object.keys(cels).map(Number).sort(function (a, b) { return a - b; });
      var ht = this.alturas[ln];
      var row = '<row r="' + ln + '"' + (ht ? ' ht="' + ht + '" customHeight="1"' : '') + '>';
      cols.forEach(function (cn) {
        maxCol = Math.max(maxCol, cn);
        var c = cels[cn];
        var r = colLetra(cn) + ln;
        var s = c.s != null ? ' s="' + IDX[c.s] + '"' : '';
        if (c.s != null && IDX[c.s] == null) throw new Error('Estilo desconhecido: ' + c.s);
        if (c.f) {
          var v = c.v;
          if (typeof v === 'string') row += '<c r="' + r + '"' + s + ' t="str"><f>' + esc(c.f) + '</f><v>' + esc(v) + '</v></c>';
          else row += '<c r="' + r + '"' + s + '><f>' + esc(c.f) + '</f>' + (v != null && isFinite(v) ? '<v>' + v + '</v>' : '') + '</c>';
        } else if (c.v == null || c.v === '') {
          row += '<c r="' + r + '"' + s + '/>';
        } else if (typeof c.v === 'number') {
          row += '<c r="' + r + '"' + s + '><v>' + c.v + '</v></c>';
        } else {
          row += '<c r="' + r + '"' + s + ' t="s"><v>' + pasta.str(c.v) + '</v></c>';
        }
      });
      return row + '</row>';
    }, this).join('');
    var cols = this.colunas.length ? '<cols>' + this.colunas.map(function (w, i) {
      return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>';
    }).join('') + '</cols>' : '';
    var pane = this.congelar ? '<pane ySplit="' + (this.congelar - 1) + '" topLeftCell="A' + this.congelar + '" activePane="bottomLeft" state="frozen"/>' : '';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<sheetViews><sheetView workbookViewId="0" showGridLines="0">' + pane + '</sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/>' + cols +
      '<sheetData>' + corpo + '</sheetData>' +
      (this.mesclas.length ? '<mergeCells count="' + this.mesclas.length + '">' + this.mesclas.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join('') + '</mergeCells>' : '') +
      '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
      '<pageSetup paperSize="9" orientation="' + (this.paisagem ? 'landscape' : 'portrait') + '" fitToWidth="1" fitToHeight="0"/>' +
      '<headerFooter><oddFooter>&amp;L&amp;8Simulação — Calculadoras Trabalhistas (não substitui a folha de pagamento)&amp;R&amp;8&amp;P/&amp;N</oddFooter></headerFooter>' +
      '</worksheet>';
  };

  Pasta.prototype.gerar = function (JSZip, meta) {
    var zip = new JSZip();
    var abasXml = this.abas.map(function (a) { return a.xml(); }); // gera strings antes do sharedStrings
    var n = this.abas.length;
    var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      this.abas.map(function (a, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';
    zip.file('[Content_Types].xml', ct);
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>');
    var agora = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + esc(meta.titulo) + '</dc:title><dc:creator>Calculadoras Trabalhistas</dc:creator>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + agora + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + agora + '</dcterms:modified></cp:coreProperties>');
    zip.file('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Calculadoras Trabalhistas</Application></Properties>');
    zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      this.abas.map(function (a, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (n + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '<Relationship Id="rId' + (n + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>');
    zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
      this.abas.map(function (a, i) { return '<sheet name="' + esc(a.nome) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') +
      '</sheets><definedNames>' + this.nomes.map(function (d) { return '<definedName name="' + d.nome + '">' + esc(d.ref) + '</definedName>'; }).join('') +
      '</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
    abasXml.forEach(function (x, i) { zip.file('xl/worksheets/sheet' + (i + 1) + '.xml', x); });
    zip.file('xl/styles.xml', stylesXml());
    zip.file('xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="' + this.strings.length + '" uniqueCount="' + this.strings.length + '">' +
      this.strings.map(function (s) { return '<si><t xml:space="preserve">' + esc(s) + '</t></si>'; }).join('') + '</sst>');
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };

    /* ===================== conteúdo das calculadoras ===================== */

  var F = function (formula, valor, estilo) { return { f: formula, v: valor, s: estilo }; };
  var SN = function (b) { return b ? 'S' : 'N'; };

  function cabecalho(aba, titulo, res, larguras) {
    aba.colunas = larguras;
    aba.set(1, 1, titulo, 'titulo');
    aba.set(2, 1, 'Competência ' + U.compBR(res.competencia) + ' · Parâmetros: ' + res.parametros.nome + ' (' + res.parametros.vigencia + ') · Gerado em ' + U.dataHora(), 'sub');
    aba.set(3, 1, 'Simulação. Células amarelas são entradas: altere-as e a planilha recalcula. Situações específicas dependem do contrato e dos instrumentos coletivos.', 'nota');
    aba.mesclar(3, 1, 3, larguras.length);
    aba.alturas[3] = 28;
  }

  function abaMemoria(pasta, res, linhas) {
    var a = pasta.aba('Memória e alertas');
    a.colunas = [44, 70];
    a.set(1, 1, 'Memória de cálculo', 'titulo');
    var l = 3;
    linhas.forEach(function (x) {
      if (x.secao) { l++; a.set(l, 1, x.secao, 'secao'); a.set(l, 2, '', 'secao'); l++; return; }
      a.set(l, 1, x[0], 'rotulo'); a.set(l, 2, x[1], 'texto'); l++;
    });
    if (res.alertas.length) {
      l++; a.set(l, 1, 'Alertas', 'secao'); a.set(l, 2, '', 'secao'); l++;
      res.alertas.forEach(function (al) { a.set(l, 1, { atencao: 'Atenção', juridico: 'Jurídico', info: 'Informação', erro: 'Erro' }[al.tipo] || 'Aviso', 'rotulo'); a.set(l, 2, al.msg, 'notaAlerta'); l++; });
    }
    l++; a.set(l, 1, 'Fundamentação legal', 'secao'); a.set(l, 2, '', 'secao'); l++;
    res.fundamentos.forEach(function (t) { a.set(l, 1, '', 'rotulo'); a.set(l, 2, t, 'texto'); l++; });
    l++; a.set(l, 1, 'Fonte dos parâmetros', 'rotulo'); a.set(l, 2, res.parametros.fonte, 'texto');
    return a;
  }

  /* ---------- Salário líquido ---------- */
  function gerarSalario(res, JSZip, P) {
    var pasta = new Pasta();
    var c = pasta.aba('Contracheque');
    var t = pasta.aba('INSS e IRRF');
    cabecalho(c, 'Simulação de Salário Líquido', res, [38, 17, 11, 11, 11]);
    c.congelar = 6;

    // proventos
    var l = 5;
    c.linha(l, ['Proventos', 'Valor', 'INSS', 'IRRF', 'FGTS'], ['cab', 'cabDir', 'cab', 'cab', 'cab']);
    var p1 = l + 1;
    var E = res.entradas;
    Motor.PROVENTOS.forEach(function (p) {
      l++;
      var v = p.campo === 'salario' ? res.totais.salarioBase : (+E[p.campo] || 0);
      var inc = Motor.incid(E, P, p.campo);
      c.set(l, 1, p.descricao, 'rotulo');
      c.set(l, 2, U.r2(v), 'moedaEntrada');
      c.set(l, 3, SN(inc.inss), 'textoEntrada'); c.set(l, 4, SN(inc.irrf), 'textoEntrada'); c.set(l, 5, SN(inc.fgts), 'textoEntrada');
    });
    var p2 = l;
    l++;
    c.set(l, 1, 'Total de proventos', 'totalRotulo');
    c.set(l, 2, F('SUM(B' + p1 + ':B' + p2 + ')', res.totais.proventos, 'totalMoeda'));
    [3, 4, 5].forEach(function (k) { c.set(l, k, '', 'totalRotulo'); });
    pasta.definirNome('TotalProventos', c, l, 2);

    // descontos informados
    l += 2;
    c.linha(l, ['Descontos informados', 'Valor', 'Reduz INSS', 'Reduz IRRF', 'Reduz FGTS'], ['cab', 'cabDir', 'cab', 'cab', 'cab']);
    var d1 = l + 1;
    Motor.DESCONTOS.forEach(function (d) {
      l++;
      var v = d.campo === 'valeTransporte' ? res.vt.valor : (+E[d.campo] || 0);
      var inc = Motor.incid(E, P, d.campo);
      c.set(l, 1, d.descricao + (d.campo === 'valeTransporte' && res.vt.referencia ? ' (' + res.vt.referencia + ')' : ''), 'rotulo');
      c.set(l, 2, U.r2(v), 'moedaEntrada');
      c.set(l, 3, SN(inc.inss), 'textoEntrada'); c.set(l, 4, SN(inc.irrf), 'textoEntrada'); c.set(l, 5, SN(inc.fgts), 'textoEntrada');
    });
    var d2 = l;
    l++; c.set(l, 1, 'Pensão alimentícia (dedutível no IRRF)', 'rotulo'); c.set(l, 2, res.irrf.pensao, 'moedaEntrada'); pasta.definirNome('Pensao', c, l, 2);
    l++; c.set(l, 1, 'Dependentes para o IRRF', 'rotulo'); c.set(l, 2, res.irrf.dependentes, 'intEntrada'); pasta.definirNome('Dependentes', c, l, 2);

    var sumif = function (flagCol, a1, a2) { return 'SUMIFS(B' + a1 + ':B' + a2 + ',' + flagCol + a1 + ':' + flagCol + a2 + ',"S")'; };

    // apuração
    l += 2;
    c.linha(l, ['Apuração', 'Valor'], ['cab', 'cabDir']);
    var linhas = [
      ['Base de cálculo do INSS', 'BaseINSS', 'MAX(0,' + sumif('C', p1, p2) + '-' + sumif('C', d1, d2) + ')', res.inss.base, 'moeda'],
      ['Desconto de INSS (ver aba INSS e IRRF)', 'INSS', '0', res.inss.valor, 'moeda'],
      ['Rendimento tributável (IRRF)', 'Rendimento', 'MAX(0,' + sumif('D', p1, p2) + '-' + sumif('D', d1, d2) + ')', res.irrf.rendimento, 'moeda'],
      ['Dedução por dependentes', 'DedDependentes', 'ROUND(Dependentes*ValorDependente,2)', res.irrf.deducaoDependentes, 'moeda'],
      ['Deduções legais (INSS + dependentes + pensão)', 'DedLegais', 'INSS+DedDependentes+Pensao', res.irrf.deducoesLegais, 'moeda'],
      ['Desconto simplificado mensal', 'DedSimplificado', 'MIN(Simplificado,Rendimento)', U.r2(Math.min(res.irrf.simplificado, res.irrf.rendimento)), 'moeda'],
      ['Dedução aplicada (a mais vantajosa)', 'DedAplicada', 'MAX(DedLegais,DedSimplificado)', res.irrf.deducaoAplicada, 'moeda'],
      ['Base de cálculo do IRRF', 'BaseIRRF', 'MAX(0,Rendimento-DedAplicada)', res.irrf.base, 'moeda'],
      ['IRRF pela tabela progressiva', 'IRTabela', 'MAX(0,ROUND(BaseIRRF*LOOKUP(BaseIRRF,IR_De,IR_Aliq)-LOOKUP(BaseIRRF,IR_De,IR_Ded),2))', res.irrf.impostoTabela, 'moeda'],
      ['Redução do imposto (Lei 15.270/2025)', 'IRReducao', 'IF(RedAtiva="S",IF(Rendimento<=RedLimIsencao,MIN(IRTabela,RedMaxima),IF(Rendimento<=RedLimSuperior,MIN(IRTabela,MAX(0,ROUND(RedConstante-RedCoeficiente*Rendimento,2))),0)),0)', res.irrf.reducao.valor, 'moeda'],
      ['Desconto de IRRF (retenção até o limite de dispensa = 0)', 'IRRF', 'IF(IRTabela-IRReducao<=Dispensa,0,ROUND(IRTabela-IRReducao,2))', res.irrf.valor, 'moeda'],
      ['Total de descontos', 'TotalDescontos', 'INSS+IRRF+Pensao+SUM(B' + d1 + ':B' + d2 + ')', res.totais.descontos, 'totalMoeda'],
      ['Salário líquido', 'Liquido', 'TotalProventos-TotalDescontos', res.totais.liquido, 'liquidoMoeda'],
      ['Base do FGTS', 'BaseFGTS', 'MAX(0,' + sumif('E', p1, p2) + '-' + sumif('E', d1, d2) + ')', res.fgts.base, 'moeda'],
      ['Depósito estimado de FGTS (pago pelo empregador)', 'FGTS', 'ROUND(BaseFGTS*AliqFGTS,2)', res.fgts.valor, 'moeda']
    ];
    var linhaINSS = null;
    linhas.forEach(function (x) {
      l++;
      var est = x[4];
      c.set(l, 1, x[0], est === 'liquidoMoeda' ? 'liquidoRotulo' : est === 'totalMoeda' ? 'totalRotulo' : 'rotulo');
      if (x[1] === 'INSS') linhaINSS = l;
      c.set(l, 2, F(x[2], x[3], est));
      pasta.definirNome(x[1], c, l, 2);
    });

    // aba INSS e IRRF
    t.colunas = [26, 16, 16, 11, 17, 16];
    t.set(1, 1, 'INSS e IRRF — faixas, deduções e parâmetros', 'titulo');
    t.set(2, 1, res.parametros.nome + ' (' + res.parametros.vigencia + ')', 'sub');
    var k = 4;
    t.set(k, 1, 'INSS — contribuição progressiva do empregado', 'secao'); [2, 3, 4, 5, 6].forEach(function (q) { t.set(k, q, '', 'secao'); });
    k++;
    t.linha(k, ['Faixa', 'Acima de', 'Até', 'Alíquota', 'Valor na faixa', 'Contribuição'], ['cab', 'cabDir', 'cabDir', 'cabDir', 'cabDir', 'cabDir']);
    var i1 = k + 1;
    P.inss.faixas.forEach(function (f, i) {
      k++;
      var fx = res.inss.faixas[i];
      t.set(k, 1, (i + 1) + 'ª faixa', 'rotulo');
      t.set(k, 2, i ? F('C' + (k - 1), P.inss.faixas[i - 1].ate, 'moeda') : { v: 0, s: 'moeda' });
      t.set(k, 3, f.ate, 'moedaEntrada');
      t.set(k, 4, f.aliquota, 'pctEntrada');
      t.set(k, 5, F('MAX(0,MIN(BaseINSS,TetoINSS,C' + k + ')-B' + k + ')', fx.valorNaFaixa, 'moeda'));
      t.set(k, 6, F('E' + k + '*D' + k, fx.exato, 'dec4'));
    });
    var i2 = k;
    k++;
    t.set(k, 1, 'INSS devido (soma arredondada)', 'totalRotulo'); [2, 3, 4, 5].forEach(function (q) { t.set(k, q, '', 'totalRotulo'); });
    t.set(k, 6, F('ROUND(SUM(F' + i1 + ':F' + i2 + '),2)', res.inss.valor, 'totalMoeda'));
    c.set(linhaINSS, 2, F("'INSS e IRRF'!F" + k, res.inss.valor, 'moeda'));
    k++;
    t.set(k, 1, 'Teto do salário de contribuição', 'rotulo'); t.set(k, 3, F('C' + i2, P.inss.teto, 'moeda')); pasta.definirNome('TetoINSS', t, k, 3);

    k += 2;
    t.set(k, 1, 'IRRF — tabela progressiva mensal', 'secao'); [2, 3, 4, 5, 6].forEach(function (q) { t.set(k, q, '', 'secao'); });
    k++;
    t.linha(k, ['Faixa', 'De', 'Até', 'Alíquota', 'Parcela a deduzir'], ['cab', 'cabDir', 'cabDir', 'cabDir', 'cabDir']);
    var r1 = k + 1;
    P.irrf.faixas.forEach(function (f, i) {
      k++;
      t.set(k, 1, (i + 1) + 'ª faixa', 'rotulo');
      t.set(k, 2, i ? F('C' + (k - 1) + '+0.01', U.r2(P.irrf.faixas[i - 1].ate + 0.01), 'moeda') : { v: 0, s: 'moeda' });
      t.set(k, 3, f.ate == null ? 'acima' : f.ate, f.ate == null ? 'textoCentro' : 'moedaEntrada');
      t.set(k, 4, f.aliquota, 'pctEntrada');
      t.set(k, 5, f.deduzir, 'moedaEntrada');
    });
    var r2l = k;
    pasta.definirIntervalo('IR_De', t, r1, 2, r2l, 2);
    pasta.definirIntervalo('IR_Aliq', t, r1, 4, r2l, 4);
    pasta.definirIntervalo('IR_Ded', t, r1, 5, r2l, 5);
    k += 2;
    var params = [
      ['Dedução por dependente', 'ValorDependente', P.irrf.dependente, 'moedaEntrada'],
      ['Desconto simplificado mensal', 'Simplificado', P.irrf.simplificado, 'moedaEntrada'],
      ['Dispensa de retenção (até)', 'Dispensa', P.irrf.dispensaRetencao, 'moedaEntrada'],
      ['Redução da Lei 15.270/2025 ativa? (S/N)', 'RedAtiva', SN(P.reducao && P.reducao.ativa), 'textoEntrada'],
      ['Redução: rendimento de isenção total até', 'RedLimIsencao', P.reducao.limiteIsencao, 'moedaEntrada'],
      ['Redução máxima', 'RedMaxima', P.reducao.reducaoMaxima, 'moedaEntrada'],
      ['Redução: rendimento limite superior', 'RedLimSuperior', P.reducao.limiteSuperior, 'moedaEntrada'],
      ['Redução: constante (R$)', 'RedConstante', P.reducao.constante, 'moedaEntrada'],
      ['Redução: coeficiente', 'RedCoeficiente', P.reducao.coeficiente, 'coef'],
      ['Alíquota do FGTS', 'AliqFGTS', P.percentuais.fgts, 'pctEntrada']
    ];
    params.forEach(function (x) { t.set(k, 1, x[0], 'rotulo'); t.set(k, 3, x[2], x[3]); pasta.definirNome(x[1], t, k, 3); k++; });
    k++;
    t.set(k, 1, 'Comparação das deduções no IRRF', 'secao'); [2, 3, 4, 5, 6].forEach(function (q) { t.set(k, q, '', 'secao'); });
    k++;
    t.linha(k, ['Opção', 'Dedução', 'Base', 'Alíquota', 'Imposto', 'Após redução'], ['cab', 'cabDir', 'cabDir', 'cabDir', 'cabDir', 'cabDir']);
    [['Deduções legais', res.irrf.legal], ['Desconto simplificado', res.irrf.simplificadoCalc]].forEach(function (x) {
      k++;
      t.linha(k, [x[0] + ((res.irrf.opcao === 'legal') === (x[1] === res.irrf.legal) ? ' (aplicada)' : ''), x[1].deducao, x[1].base, x[1].faixa.aliquota, x[1].impostoTabela, x[1].imposto], ['rotulo', 'moeda', 'moeda', 'pct', 'moeda', 'moeda']);
    });

    // memória
    var I = res.irrf;
    abaMemoria(pasta, res, [
      { secao: 'Proventos e bases' },
      ['Total de proventos', U.brl(res.totais.proventos)],
      ['Base do INSS', U.brl(res.inss.base) + (res.inss.excedeTeto ? ' (limitada ao teto de ' + U.brl(res.inss.teto) + ')' : '')],
      ['Base do FGTS', U.brl(res.fgts.base)],
      ['Rendimento tributável', U.brl(I.rendimento)],
      { secao: 'INSS' },
      ['Contribuição', res.inss.faixas.filter(function (f) { return f.valorNaFaixa > 0; }).map(function (f) { return f.n + 'ª faixa: ' + U.brl(f.valorNaFaixa) + ' × ' + U.pct(f.aliquota) + ' = ' + U.num(f.exato, 4); }).join(' · ') + ' → ' + U.brl(res.inss.valor)],
      { secao: 'IRRF' },
      ['Deduções legais', 'INSS ' + U.brl(res.inss.valor) + ' + ' + I.dependentes + ' dependente(s) × ' + U.brl(I.valorPorDependente) + ' + pensão ' + U.brl(I.pensao) + ' = ' + U.brl(I.deducoesLegais)],
      ['Desconto simplificado', U.brl(I.simplificado)],
      ['Opção aplicada', I.opcao === 'simplificado' ? 'Desconto simplificado (mais vantajoso)' : 'Deduções legais (mais vantajosas)'],
      ['Base de cálculo', U.brl(I.rendimento) + ' − ' + U.brl(I.deducaoAplicada) + ' = ' + U.brl(I.base)],
      ['Imposto pela tabela', U.brl(I.base) + ' × ' + U.pct(I.faixa.aliquota) + ' − ' + U.brl(I.faixa.deduzir) + ' = ' + U.brl(I.impostoTabela)],
      ['Redução', I.reducao.regra + ' Valor: ' + U.brl(I.reducao.valor)],
      ['IRRF descontado', U.brl(I.valor) + (I.dispensado ? ' (retenção dispensada)' : '')],
      { secao: 'Outros' },
      ['Vale-transporte', U.brl(res.vt.valor) + (res.vt.referencia ? ' · ' + res.vt.referencia : '')],
      ['FGTS', U.brl(res.fgts.base) + ' × ' + U.pct(res.fgts.aliquota) + ' = ' + U.brl(res.fgts.valor)],
      ['Salário líquido', U.brl(res.totais.proventos) + ' − ' + U.brl(res.totais.descontos) + ' = ' + U.brl(res.totais.liquido)]
    ]);
    return pasta.gerar(JSZip, { titulo: 'Simulação de Salário Líquido' });
  }

  /* ---------- Adicional noturno ---------- */
  function gerarNoturno(res, JSZip) {
    var pasta = new Pasta();
    var a = pasta.aba('Adicional noturno');
    cabecalho(a, 'Simulação de Adicional Noturno', res, [46, 20, 50]);
    var V = res.valores, J = res.jornada, D = res.dsr;
    var l = 5;
    a.linha(l, ['Entradas', 'Valor', 'Observação'], ['cab', 'cabDir', 'cab']);
    var ent = [
      ['Salário-base mensal', 'Salario', V.salario, 'moedaEntrada', ''],
      ['Divisor mensal (horas)', 'Divisor', V.divisor, 'numEntrada', ''],
      ['Percentual do adicional noturno', 'Percentual', V.percentual, 'pctEntrada', 'Mínimo do regime: ' + U.pct(res.config.percentualMinimo)],
      ['Duração da hora noturna (minutos)', 'MinHora', res.reduzida ? res.config.minutosHora : 60, 'numEntrada', res.reduzida ? 'Hora noturna reduzida' : 'Hora de 60 minutos'],
      ['Aplicar hora reduzida? (S/N)', 'Reduzida', SN(res.reduzida), 'textoEntrada', ''],
      J ? ['Horas noturnas no relógio no mês', 'HorasRelogio', null, 'horas', 'Da aba Jornada: minutos noturnos por dia × dias ÷ 60'] :
        ['Horas noturnas no relógio no mês', 'HorasRelogio', V.horasReais, 'horasEntrada', res.entradas.jaConvertidas ? 'Informadas já convertidas; aqui em horas de relógio' : 'Informadas pelo usuário'],
      ['Dias úteis da competência', 'Uteis', D.uteis, 'intEntrada', D.manual ? 'Informado manualmente' : 'Do calendário (aba Calendário)'],
      ['Repousos e feriados da competência', 'Repousos', D.descanso, 'intEntrada', ''],
      ['Calcular reflexo no DSR? (S/N)', 'CalcDSR', SN(D.calcular), 'textoEntrada', '']
    ];
    ent.forEach(function (x) {
      l++;
      a.set(l, 1, x[0], 'rotulo');
      if (x[1] === 'HorasRelogio' && J) a.set(l, 2, F('MinTotalDia*Dias/60', V.horasReais, 'horas'));
      else a.set(l, 2, x[2], x[3]);
      a.set(l, 3, x[4], 'muted');
      pasta.definirNome(x[1], a, l, 2);
    });
    l += 2;
    a.linha(l, ['Cálculo', 'Valor', 'Fórmula'], ['cab', 'cabDir', 'cab']);
    var calc = [
      ['Valor da hora normal', 'ValorHora', 'Salario/Divisor', V.valorHora, 'dec4', 'Salário-base ÷ divisor'],
      ['Valor do adicional por hora', 'AdicHora', 'ValorHora*Percentual', V.adicionalHora, 'dec4', 'Hora normal × percentual'],
      ['Horas noturnas apuradas (convertidas)', 'HorasApuradas', 'IF(Reduzida="S",HorasRelogio*60/MinHora,HorasRelogio)', V.horasApuradas, 'horas', 'Minutos noturnos ÷ duração da hora noturna'],
      ['Valor do adicional noturno', 'Adicional', 'ROUND(HorasApuradas*AdicHora,2)', V.adicional, 'totalMoeda', 'Horas apuradas × adicional por hora'],
      ['Reflexo sobre o DSR', 'DSR', 'IF(CalcDSR="S",ROUND(Adicional/Uteis*Repousos,2),0)', V.dsr, 'moeda', 'Adicional ÷ dias úteis × domingos e feriados'],
      ['Total do adicional noturno e DSR', 'Total', 'Adicional+DSR', V.total, 'liquidoMoeda', '']
    ];
    calc.forEach(function (x) {
      l++;
      a.set(l, 1, x[0], x[4] === 'liquidoMoeda' ? 'liquidoRotulo' : x[4] === 'totalMoeda' ? 'totalRotulo' : 'rotulo');
      a.set(l, 2, F(x[2], x[3], x[4]));
      a.set(l, 3, x[5], x[4] === 'liquidoMoeda' ? 'liquidoRotulo' : 'muted');
      pasta.definirNome(x[1], a, l, 2);
    });

    if (J) {
      var j = pasta.aba('Jornada');
      j.colunas = [44, 16, 44];
      j.set(1, 1, 'Jornada diária e período noturno', 'titulo');
      j.set(2, 1, 'Período noturno: ' + res.config.inicio + ' às ' + res.config.fim + ' · ' + (res.reduzida ? 'hora de ' + U.numFlex(res.config.minutosHora, 2) + ' min' : 'hora de 60 min'), 'sub');
      var m = 4;
      j.linha(m, ['Item', 'Valor', 'Observação'], ['cab', 'cabDir', 'cab']);
      var lin = [
        ['Entrada', J.inicio, 'textoEntrada', ''], ['Saída', J.fim, 'textoEntrada', J.cruzaMeiaNoite ? 'Jornada atravessa a meia-noite' : ''],
        ['Intervalo', J.intInicio ? J.intInicio + ' às ' + J.intFim : 'sem intervalo', 'textoEntrada', ''],
        ['Minutos trabalhados por dia', J.minTrabalhadosDia, 'inteiro', ''],
        ['Minutos no período noturno por dia', J.minNoturnosDia, 'inteiro', 'Intervalo descontado'],
        ['Minutos de intervalo dentro do período noturno', J.minIntervaloNoturnoDia, 'inteiro', ''],
        ['Minutos em prorrogação (Súmula 60, II, TST)', J.minProrrogacaoDia, 'inteiro', res.entradas.prorrogacao ? 'Prorrogação considerada' : 'Prorrogação não considerada']
      ];
      lin.forEach(function (x) { m++; j.set(m, 1, x[0], 'rotulo'); j.set(m, 2, x[1], x[2]); j.set(m, 3, x[3], 'muted'); });
      m++; j.set(m, 1, 'Minutos noturnos por dia (total)', 'totalRotulo'); j.set(m, 2, F('B' + (m - 3) + '+B' + (m - 1), J.minTotalDia, 'totalRotulo')); j.set(m, 3, '', 'totalRotulo');
      pasta.definirNome('MinTotalDia', j, m, 2);
      m++; j.set(m, 1, 'Dias trabalhados', 'rotulo'); j.set(m, 2, J.dias, 'intEntrada'); pasta.definirNome('Dias', j, m, 2);
      m++; j.set(m, 1, 'Horas noturnas convertidas por dia', 'rotulo'); j.set(m, 2, F('IF(Reduzida="S",MinTotalDia/MinHora,MinTotalDia/60)', J.horasConvertidasDia, 'horas'));
    }

    var cal = pasta.aba('Calendário');
    cal.colunas = [10, 14, 16, 40];
    cal.set(1, 1, 'Calendário de ' + U.compExtenso(res.competencia), 'titulo');
    var n = 3;
    cal.linha(n, ['Dia', 'Semana', 'Tipo', 'Feriado'], ['cab', 'cab', 'cab', 'cab']);
    D.calendario.dias.forEach(function (d) {
      n++;
      cal.linha(n, [d.dia, d.semana, d.tipo === 'util' ? 'Útil' : d.tipo === 'repouso' ? 'Repouso' : 'Feriado', d.feriado || ''], ['inteiro', 'texto', 'texto', 'texto']);
    });
    var c1 = 4, c2 = n;
    n += 2;
    cal.set(n, 1, 'Repousos semanais', 'rotulo'); cal.set(n, 3, F('COUNTIF(C' + c1 + ':C' + c2 + ',"Repouso")', D.calendario.repousosSemanais, 'inteiro')); n++;
    cal.set(n, 1, 'Feriados em dias de trabalho', 'rotulo'); cal.set(n, 3, F('COUNTIF(C' + c1 + ':C' + c2 + ',"Feriado")', D.calendario.feriados.length, 'inteiro')); n++;
    cal.set(n, 1, 'Feriados locais informados', 'rotulo'); cal.set(n, 3, D.calendario.feriadosExtras, 'inteiro'); n++;
    cal.set(n, 1, 'Dias úteis (de trabalho)', 'rotulo'); cal.set(n, 3, D.calendario.uteis, 'inteiro');

    abaMemoria(pasta, res, [
      { secao: 'Cálculo' },
      ['Valor da hora normal', U.brl(V.salario) + ' ÷ ' + U.numFlex(V.divisor, 2) + ' = R$ ' + U.num(V.valorHora, 4)],
      ['Adicional por hora', 'R$ ' + U.num(V.valorHora, 4) + ' × ' + U.pct(V.percentual) + ' = R$ ' + U.num(V.adicionalHora, 4)],
      ['Horas noturnas', U.hhmm(V.horasReais) + ' no relógio → ' + U.hhmm(V.horasApuradas) + ' apuradas (' + U.num(V.horasApuradas, 4) + ' h)'],
      ['Adicional noturno', U.num(V.horasApuradas, 4) + ' h × R$ ' + U.num(V.adicionalHora, 4) + ' = ' + U.brl(V.adicional)],
      ['Reflexo no DSR', D.calcular ? U.brl(V.adicional) + ' ÷ ' + D.uteis + ' dias úteis × ' + D.descanso + ' repousos = ' + U.brl(V.dsr) : 'Não calculado'],
      ['Total', U.brl(V.total)]
    ]);
    return pasta.gerar(JSZip, { titulo: 'Simulação de Adicional Noturno' });
  }

  /* ---------- Horas extras ---------- */
  function gerarHorasExtras(res, JSZip) {
    var pasta = new Pasta();
    var a = pasta.aba('Horas extras');
    cabecalho(a, 'Simulação de Horas Extras', res, [48, 20, 52]);
    var R = res.regra, D = res.dsr, sem = res.modo === 'semana';
    var lin = res.linhas;
    var get = function (k) { return lin.filter(function (x) { return x.chave === k; })[0] || { horas: 0, percentual: 0 }; };
    var l = 5;
    a.linha(l, ['Entradas', 'Valor', 'Observação'], ['cab', 'cabDir', 'cab']);
    var ent = [
      ['Salário-base mensal', 'Salario', +res.entradas.salario, 'moedaEntrada', 'Sem redução salarial (EC 141/2026, art. 2º)'],
      ['Parcelas salariais que integram a hora', 'Parcelas', +(res.entradas.adicionaisBase || 0), 'moedaEntrada', 'Periculosidade, insalubridade, adicional noturno etc. (Súmula 264 do TST)'],
      ['Jornada considerada', null, R.rotulo + (R.acordo ? ' (8h24 por dia, norma coletiva)' : ''), 'texto', R.automatico ? 'Definida pela competência' : 'Escolhida pelo usuário'],
      ['Divisor mensal', 'Divisor', res.divisor, 'numEntrada', 'Padrão para ' + R.semanal + 'h semanais: ' + R.divisorPadrao],
      ['Adicional em dia de trabalho', 'PctUtil', res.pU, 'pctEntrada', 'Mínimo de 50% (CF, art. 7º, XVI)'],
      ['Adicional em repouso ou feriado', 'PctRepouso', res.pR, 'pctEntrada', 'Súmula 146 do TST: em dobro'],
      ['Adicional das outras horas', 'PctOutras', get('outras').percentual, 'pctEntrada', ''],
      ['Horas extras em dia de trabalho (mês)', 'HorasUtil', get('util').horas, sem ? 'horas' : 'horasEntrada', sem ? 'Da aba Semana × semanas no mês' : 'Informadas'],
      ['Horas extras em repouso ou feriado (mês)', 'HorasRepouso', get('repouso').horas, sem ? 'horas' : 'horasEntrada', sem ? 'Da aba Semana × semanas no mês' : 'Informadas'],
      ['Outras horas extras (mês)', 'HorasOutras', get('outras').horas, 'horasEntrada', ''],
      ['Dias úteis da competência', 'Uteis', D.uteis, 'intEntrada', D.manual ? 'Informado manualmente' : 'Do calendário (aba Calendário)'],
      ['Repousos e feriados da competência', 'Repousos', D.descanso, 'intEntrada', ''],
      ['Calcular reflexo no DSR? (S/N)', 'CalcDSR', SN(D.calcular), 'textoEntrada', '']
    ];
    ent.forEach(function (x) {
      l++;
      a.set(l, 1, x[0], 'rotulo');
      if (sem && x[1] === 'HorasUtil') a.set(l, 2, F('HEUteisSemana*Semanas', x[2], 'horas'));
      else if (sem && x[1] === 'HorasRepouso') a.set(l, 2, F('HERepousoSemana*Semanas', x[2], 'horas'));
      else a.set(l, 2, x[2], x[3]);
      a.set(l, 3, x[4], 'muted');
      if (x[1]) pasta.definirNome(x[1], a, l, 2);
    });
    l += 2;
    a.linha(l, ['Cálculo', 'Valor', 'Fórmula'], ['cab', 'cabDir', 'cab']);
    var calc = [
      ['Base da hora', 'BaseHora', 'Salario+Parcelas', res.baseHora, 'moeda', 'Salário + parcelas salariais'],
      ['Valor da hora normal', 'ValorHora', 'BaseHora/Divisor', res.valorHora, 'dec4', 'Base ÷ divisor'],
      ['Valor da hora extra em dia de trabalho', 'VHUtil', 'ValorHora*(1+PctUtil)', res.valorHora * (1 + res.pU), 'dec4', ''],
      ['Valor da hora extra em repouso ou feriado', 'VHRepouso', 'ValorHora*(1+PctRepouso)', res.valorHora * (1 + res.pR), 'dec4', ''],
      ['Horas extras em dia de trabalho', 'TotUtil', 'ROUND(HorasUtil*VHUtil,2)', get('util').total || 0, 'moeda', ''],
      ['Horas extras em repouso ou feriado', 'TotRepouso', 'ROUND(HorasRepouso*VHRepouso,2)', get('repouso').total || 0, 'moeda', ''],
      ['Outras horas extras', 'TotOutras', 'ROUND(HorasOutras*ValorHora*(1+PctOutras),2)', get('outras').total || 0, 'moeda', ''],
      ['Total de horas extras', 'TotalHE', 'TotUtil+TotRepouso+TotOutras', res.totalHE, 'totalMoeda', ''],
      ['Reflexo sobre o DSR', 'DSR', 'IF(CalcDSR="S",ROUND(TotalHE/Uteis*Repousos,2),0)', D.valor, 'moeda', 'Horas extras ÷ dias úteis × repousos'],
      ['Total de horas extras e DSR', 'Total', 'TotalHE+DSR', res.total, 'liquidoMoeda', '']
    ];
    calc.forEach(function (x) {
      l++;
      a.set(l, 1, x[0], x[4] === 'liquidoMoeda' ? 'liquidoRotulo' : x[4] === 'totalMoeda' ? 'totalRotulo' : 'rotulo');
      a.set(l, 2, F(x[2], x[3], x[4]));
      a.set(l, 3, x[5], x[4] === 'liquidoMoeda' ? 'liquidoRotulo' : 'muted');
      pasta.definirNome(x[1], a, l, 2);
    });

    if (sem) {
      var s = pasta.aba('Semana');
      s.colunas = [16, 12, 12, 14, 16, 16];
      s.set(1, 1, 'Semana de trabalho', 'titulo');
      s.set(2, 1, R.rotulo + ' · limite diário ' + U.hhmm(R.diario) + ' · limite semanal ' + R.semanal + 'h', 'sub');
      var m = 4;
      s.linha(m, ['Dia', 'Horas', 'Repouso (S/N)', 'Normais', 'Excesso diário', 'Em repouso'], ['cab', 'cabDir', 'cab', 'cabDir', 'cabDir', 'cabDir']);
      var s1 = m + 1;
      res.semana.linhas.forEach(function (d) {
        m++;
        s.set(m, 1, d.nome, 'rotulo');
        s.set(m, 2, d.horas, 'horasEntrada');
        s.set(m, 3, SN(d.repouso), 'textoEntrada');
        s.set(m, 4, F('IF(C' + m + '="S",0,MIN(B' + m + ',LimiteDiario))', d.normal, 'horas'));
        s.set(m, 5, F('IF(C' + m + '="S",0,MAX(0,B' + m + '-LimiteDiario))', d.extraDiaria, 'horas'));
        s.set(m, 6, F('IF(C' + m + '="S",B' + m + ',0)', d.extraRepouso, 'horas'));
      });
      var s2 = m;
      m++;
      s.set(m, 1, 'Total', 'totalRotulo'); s.set(m, 2, F('SUM(B' + s1 + ':B' + s2 + ')', res.semana.trabalhadas, 'horas'));
      s.set(m, 3, '', 'totalRotulo'); s.set(m, 4, F('SUM(D' + s1 + ':D' + s2 + ')', res.semana.normais + res.semana.extraSemanal, 'horas'));
      s.set(m, 5, F('SUM(E' + s1 + ':E' + s2 + ')', res.semana.extraDiaria, 'horas')); s.set(m, 6, F('SUM(F' + s1 + ':F' + s2 + ')', res.semana.extraRepouso, 'horas'));
      var lt = m;
      m += 2;
      var ps = [
        ['Limite diário (horas)', 'LimiteDiario', R.diario, 'numEntrada'],
        ['Limite semanal (horas)', 'LimiteSemanal', R.semanal, 'numEntrada'],
        ['Excesso semanal (normais acima do limite)', 'ExcessoSemanal', F('MAX(0,D' + lt + '-LimiteSemanal)', res.semana.extraSemanal, 'horas'), null],
        ['Horas extras por semana em dia de trabalho', 'HEUteisSemana', F('E' + lt + '+ExcessoSemanal', res.semana.extraUteis, 'horas'), null],
        ['Horas extras por semana em repouso', 'HERepousoSemana', F('F' + lt, res.semana.extraRepouso, 'horas'), null],
        ['Semanas consideradas no mês', 'Semanas', res.semanas, 'numEntrada']
      ];
      ps.forEach(function (x) { s.set(m, 1, x[0], 'rotulo'); s.mesclar(m, 1, m, 3); s.set(m, 4, x[2], x[3] || undefined); pasta.definirNome(x[1], s, m, 4); m++; });
    }

    var c = pasta.aba('Impacto EC 141');
    c.colunas = [40, 12, 14, 14, 16, 14, 16, 16];
    c.set(1, 1, 'Mesmas horas em cada etapa da redução da jornada', 'titulo');
    c.set(2, 1, 'Salário mantido; muda o divisor, o limite semanal e os dias de repouso (EC 141/2026).', 'sub');
    c.linha(4, ['Jornada', 'Divisor', 'Valor da hora', 'Horas extras', 'Valor das HE', 'DSR', 'Total', 'Diferença x 44h'], ['cab', 'cabDir', 'cabDir', 'cabDir', 'cabDir', 'cabDir', 'cabDir', 'cabDir']);
    res.comparacao.forEach(function (x, i) {
      c.linha(5 + i, [x.rotulo + (x.inicio ? ' (desde ' + U.dataISOparaBR(x.inicio) + ')' : ''), x.divisor, x.valorHora, x.horas, x.totalHE, x.dsr, x.total, x.diferenca], ['rotulo', 'inteiro', 'dec4', 'horas', 'moeda', 'moeda', 'moeda', 'moeda']);
    });

    var cal = pasta.aba('Calendário');
    cal.colunas = [10, 14, 16, 40];
    cal.set(1, 1, 'Calendário de ' + U.compExtenso(res.competencia), 'titulo');
    var n = 3;
    cal.linha(n, ['Dia', 'Semana', 'Tipo', 'Feriado'], ['cab', 'cab', 'cab', 'cab']);
    D.calendario.dias.forEach(function (d) { n++; cal.linha(n, [d.dia, d.semana, d.tipo === 'util' ? 'Útil' : d.tipo === 'repouso' ? 'Repouso' : 'Feriado', d.feriado || ''], ['inteiro', 'texto', 'texto', 'texto']); });

    var mem = [{ secao: 'Cálculo' },
      ['Jornada', R.rotulo + ' · limite diário ' + U.hhmm(R.diario) + ' · divisor ' + U.numFlex(res.divisor, 2)],
      ['Valor da hora', U.brl(res.baseHora) + ' ÷ ' + U.numFlex(res.divisor, 2) + ' = R$ ' + U.num(res.valorHora, 4)]];
    lin.forEach(function (x) { if (x.horas) mem.push([x.rotulo, U.num(x.horas, 4) + ' h × R$ ' + U.num(x.valorHora, 4) + ' = ' + U.brl(x.total)]); });
    mem.push(['Reflexo no DSR', D.calcular ? U.brl(res.totalHE) + ' ÷ ' + D.uteis + ' dias úteis × ' + D.descanso + ' repousos = ' + U.brl(D.valor) : 'Não calculado']);
    mem.push(['Total', U.brl(res.total)]);
    abaMemoria(pasta, res, mem);
    return pasta.gerar(JSZip, { titulo: 'Simulação de Horas Extras' });
  }

  return { gerarSalario: gerarSalario, gerarNoturno: gerarNoturno, gerarHorasExtras: gerarHorasExtras };
});
