'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const JSZip = require('jszip');
const PDFLib = require('pdf-lib');
const Param = require('../src/parametros.js');
const S = require('../src/motor-salario.js');
const N = require('../src/motor-noturno.js');
const H = require('../src/motor-horas-extras.js');
const X = require('../src/exportar-xlsx.js');
const Pdf = require('../src/exportar-pdf.js');

const P = Param.resolver('2027-03').versao;
const rs = S.calcular({ competencia: '2027-03', salario: 6000, horasExtras: 450, dsrHorasExtras: 80, adicionalNoturno: 352, temDependentes: true, dependentes: 1, pensao: 300, vtModo: 'percentual', vtPercentual: 6, planoSaude: 180, consignado: 500 }, P);
const rn = N.calcular({ competencia: '2027-03', salario: 2200, divisor: 210, percentual: 20, regime: 'urbano', horaReduzida: true, modo: 'jornada', inicio: '22:00', fim: '07:00', intInicio: '02:00', intFim: '03:00', dias: 20, dsr: true, prorrogacao: true }, P);
const sem = { 1: { horas: 8 }, 2: { horas: 8 }, 3: { horas: 9.5 }, 4: { horas: 8 }, 5: { horas: 8 }, 6: { horas: 4, repouso: true }, 0: { horas: 0, repouso: true } };
const rh = H.calcular({ competencia: '2027-03', salario: 3000, adicionaisBase: 300, regimeJornada: 'auto', modo: 'semana', semana: sem, pctUtil: 50, pctRepouso: 100, dsr: true }, P);

test('PDF das três calculadoras', async () => {
  for (const r of [rs, rn, rh]) {
    assert.ok(r.ok, r.tipo);
    const bytes = await Pdf.gerar(r, PDFLib);
    const doc = await PDFLib.PDFDocument.load(bytes);
    assert.ok(doc.getPageCount() >= 1, r.tipo);
  }
});

test('XLSX das três calculadoras abre como ZIP com as abas', async () => {
  const pares = [[X.gerarSalario(rs, JSZip, P), 3], [X.gerarNoturno(rn, JSZip), 4], [X.gerarHorasExtras(rh, JSZip), 5]];
  for (const [p, n] of pares) {
    const u8 = await p;
    const z = await JSZip.loadAsync(u8);
    const wb = await z.file('xl/workbook.xml').async('string');
    assert.equal((wb.match(/<sheet /g) || []).length, n);
  }
});
