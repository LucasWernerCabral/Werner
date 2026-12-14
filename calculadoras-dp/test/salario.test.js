'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../src/util.js');
const Param = require('../src/parametros.js');
const S = require('../src/motor-salario.js');

const P26 = Param.resolver('2026-06').versao;
const P25 = Param.resolver('2025-08').versao;
const P25a = Param.resolver('2025-02').versao;

function calc(e, P) { return S.calcular(Object.assign({ competencia: '2026-06', vtModo: 'percentual', vtPercentual: 0 }, e), P || P26); }

test('resolve a versão de parâmetros pela competência', () => {
  assert.equal(Param.resolver('2026-01').versao.id, 'oficial-2026-01');
  assert.equal(Param.resolver('2026-12').versao.id, 'oficial-2026-01');
  assert.equal(Param.resolver('2025-05').versao.id, 'oficial-2025-05');
  assert.equal(Param.resolver('2025-04').versao.id, 'oficial-2025-01');
  const fora = Param.resolver('2024-06');
  assert.ok(fora.aviso, 'avisa quando não há tabela');
});

test('versão publicada no painel prevalece e rascunho não é usado', () => {
  const nova = Param.novoRascunho(P26);
  nova.vigenciaInicio = '2027-01'; nova.nome = 'Teste 2027'; nova.inss.faixas[0].ate = 1700; nova.salarioMinimo = 1700;
  assert.equal(Param.resolver('2027-02', [nova]).versao.id, 'oficial-2026-01', 'rascunho ignorado');
  nova.status = 'publicada'; nova.publicadaEm = '2026-12-20T10:00:00Z';
  assert.equal(Param.resolver('2027-02', [nova]).versao.id, nova.id);
  assert.equal(Param.resolver('2026-12', [nova]).versao.id, 'oficial-2026-01', 'retroativo usa a anterior');
});

test('validação das tabelas oficiais passa sem erros', () => {
  Param.VERSOES_OFICIAIS.forEach((v) => {
    const r = Param.validar(v);
    assert.deepEqual(r.erros, [], v.id);
    assert.deepEqual(r.alertas, [], v.id);
  });
});

test('validação aponta tabela de IRRF inconsistente', () => {
  const v = Param.novoRascunho(P26);
  v.irrf.faixas[2].deduzir = 300;
  v.fonte = 'Lei de teste nº 1/2027';
  const r = Param.validar(v);
  assert.ok(r.alertas.some((a) => /não fecha/.test(a)));
  v.inss.faixas[1].ate = 1000;
  assert.ok(Param.validar(v).erros.length > 0);
});

test('INSS 2026 por faixas e teto', () => {
  assert.equal(S.calcularINSS(1621, P26).valor, 121.58);      // 1621 × 7,5% = 121,575
  assert.equal(S.calcularINSS(3000, P26).valor, 248.6);       // 121,575 + 115,3656 + 11,6592
  assert.equal(S.calcularINSS(8475.55, P26).valor, 988.09);   // teto
  assert.equal(S.calcularINSS(15000, P26).valor, 988.09);
  assert.equal(S.calcularINSS(15000, P26).excedeTeto, true);
  assert.equal(S.calcularINSS(0, P26).valor, 0);
});

test('INSS 2025', () => {
  assert.equal(S.calcularINSS(1518, P25).valor, 113.85);
  assert.equal(S.calcularINSS(8157.41, P25).valor, 951.63);
});

test('salário de R$ 3.000 em 2026: IRRF zerado pela redução da Lei 15.270', () => {
  const r = calc({ salario: 3000 });
  assert.ok(r.ok);
  assert.equal(r.inss.valor, 248.6);
  assert.equal(r.irrf.opcao, 'simplificado'); // 607,20 > 248,60
  assert.equal(r.irrf.base, 2392.8);
  assert.equal(r.irrf.impostoTabela, 0);
  assert.equal(r.totais.irrf, 0);
  assert.equal(r.totais.liquido, 2751.4);
  assert.equal(r.fgts.valor, 240);
});

test('salário de R$ 5.000 em 2026: imposto da tabela totalmente reduzido', () => {
  const r = calc({ salario: 5000 });
  // INSS: 121,575 + 115,3656 + 174,1716 + (5000-4354,27)×14% = 501,51
  assert.equal(r.inss.valor, 501.51);
  assert.equal(r.irrf.opcao, 'simplificado'); // 607,20 > 501,51 de INSS
  assert.equal(r.irrf.base, 4392.8);
  assert.equal(r.irrf.impostoTabela, 312.89);  // exatamente a redução máxima
  assert.equal(r.irrf.legal.base, 4498.49);
  assert.equal(r.irrf.reducao.valor, r.irrf.impostoTabela);
  assert.equal(r.totais.irrf, 0);
});

test('salário de R$ 6.000 em 2026: redução parcial', () => {
  const r = calc({ salario: 6000 });
  const inss = r.inss.valor;
  const base = U.r2(6000 - inss);
  const tab = U.r2(base * 0.275 - 908.73);
  const red = U.r2(978.62 - 0.133145 * 6000);
  assert.equal(r.irrf.impostoTabela, tab);
  assert.equal(r.irrf.reducao.valor, red);
  assert.equal(r.totais.irrf, U.r2(tab - red));
});

test('salário de R$ 10.000 em 2026: sem redução, INSS no teto', () => {
  const r = calc({ salario: 10000 });
  assert.equal(r.inss.valor, 988.09);
  assert.equal(r.irrf.reducao.valor, 0);
  assert.equal(r.totais.irrf, U.r2((10000 - 988.09) * 0.275 - 908.73));
});

test('dependentes e pensão entram nas deduções legais', () => {
  const sem = calc({ salario: 9000 });
  const com = calc({ salario: 9000, temDependentes: true, dependentes: 2, pensao: 500 });
  assert.equal(com.irrf.deducaoDependentes, 379.18);
  assert.equal(com.irrf.deducoesLegais, U.r2(com.inss.valor + 379.18 + 500));
  assert.ok(com.totais.irrf < sem.totais.irrf);
  assert.ok(com.descontos.some((d) => d.campo === 'pensao' && d.valor === 500));
});

test('flag de dependentes "Não" ignora a quantidade', () => {
  const r = calc({ salario: 9000, temDependentes: false, dependentes: 3 });
  assert.equal(r.irrf.dependentes, 0);
});

test('2025 (sem redução) cobra IRRF sobre R$ 5.000', () => {
  const r = S.calcular({ competencia: '2025-08', salario: 5000, vtModo: 'percentual', vtPercentual: 0 }, P25);
  assert.ok(r.totais.irrf > 300);
  const rA = S.calcular({ competencia: '2025-02', salario: 2500, vtModo: 'percentual', vtPercentual: 0 }, P25a);
  assert.equal(rA.irrf.simplificado, 564.8);
});

test('incidências configuráveis alteram as bases', () => {
  const r = calc({ salario: 4000, outrosProventos: 1000, incid: { outrosProventos: { inss: false, irrf: false, fgts: false } } });
  assert.equal(r.inss.base, 4000);
  assert.equal(r.fgts.base, 4000);
  assert.equal(r.irrf.rendimento, 4000);
  const d = calc({ salario: 4000, outrosDescontos: 200, incid: { outrosDescontos: { inss: true, irrf: true, fgts: true } } });
  assert.equal(d.inss.base, 3800);
  assert.equal(d.fgts.base, 3800);
});

test('vale-transporte: 6% do salário-base, limitado ao custo', () => {
  const r = calc({ salario: 3000, horasExtras: 500, vtPercentual: 6 });
  assert.equal(r.vt.valor, 180);
  const c = calc({ salario: 3000, vtPercentual: 6, vtCusto: 120 });
  assert.equal(c.vt.valor, 120);
  const alto = calc({ salario: 3000, vtModo: 'valor', vtValor: 250 });
  assert.ok(alto.alertas.some((a) => /vale-transporte/.test(a.msg)));
});

test('líquido = proventos − descontos e FGTS fora do líquido', () => {
  const r = calc({ salario: 4500, horasExtras: 300, adicionalNoturno: 200, planoSaude: 150, valeAlimentacao: 50, consignado: 400, vtPercentual: 6 });
  const soma = r.descontos.reduce((s, d) => s + d.valor, 0);
  assert.equal(r.totais.descontos, U.r2(soma));
  assert.equal(r.totais.liquido, U.r2(r.totais.proventos - r.totais.descontos));
  assert.equal(r.fgts.valor, U.r2(5000 * 0.08));
  assert.ok(!r.descontos.some((d) => d.campo === 'fgts'));
});

test('dispensa de retenção de IRRF até R$ 10,00', () => {
  // procura um salário em que o IRRF da tabela fique entre 0 e 10 em 2025
  let achou = null;
  for (let s = 2800; s < 3200; s += 1) {
    const r = S.calcular({ competencia: '2025-08', salario: s, vtModo: 'percentual', vtPercentual: 0 }, P25);
    if (r.irrf.dispensado) { achou = r; break; }
  }
  assert.ok(achou, 'encontrou caso de dispensa');
  assert.equal(achou.totais.irrf, 0);
});

test('validações de entrada', () => {
  assert.equal(calc({ salario: 0 }).ok, false);
  assert.equal(calc({ salario: -10 }).ok, false);
  assert.equal(calc({ salario: 3000, horasExtras: -1 }).ok, false);
  assert.equal(calc({ salario: 3000, temDependentes: true, dependentes: 1.5 }).ok, false);
  assert.equal(calc({ salario: 3000, temDependentes: true, dependentes: null }).ok, false);
  assert.equal(calc({ salario: 3000, competencia: '2026-13' }).ok, false);
});

test('alertas: insalubridade + periculosidade e consignado acima da margem', () => {
  const r = calc({ salario: 3000, insalubridade: 300, periculosidade: 900, consignado: 2000 });
  assert.ok(r.alertas.some((a) => a.tipo === 'juridico'));
  assert.ok(r.alertas.some((a) => /margem/.test(a.msg)));
});

test('leitura de números no padrão brasileiro', () => {
  assert.equal(U.lerNumero('1.234,56'), 1234.56);
  assert.equal(U.lerNumero('R$ 2.000'), 2000);
  assert.equal(U.lerNumero('1234.5'), 1234.5);
  assert.equal(U.lerNumero('3000'), 3000);
  assert.equal(U.lerNumero(''), null);
  assert.ok(Number.isNaN(U.lerNumero('abc')));
  assert.equal(U.lerHoras('07:30'), 7.5);
  assert.equal(U.lerHoras('7h30'), 7.5);
  assert.equal(U.lerHoras('7,5'), 7.5);
});
