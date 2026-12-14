'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../src/util.js');
const Param = require('../src/parametros.js');
const Cal = require('../src/calendario.js');
const H = require('../src/motor-horas-extras.js');

function P(comp) { return Param.resolver(comp).versao; }
function calc(e) {
  const x = Object.assign({ competencia: '2027-03', salario: 2200, regimeJornada: 'auto', modo: 'informadas', pctUtil: 50, pctRepouso: 100, dsr: false }, e);
  return H.calcular(x, P(x.competencia));
}
// semana típica: segunda a sexta 8h48 + sábado 0 (= 44h), ou seg–sex 8h + sábado 4h
const sem44a = { 1: { horas: 8.8 }, 2: { horas: 8.8 }, 3: { horas: 8.8 }, 4: { horas: 8.8 }, 5: { horas: 8.8 }, 6: { horas: 0, repouso: true }, 0: { horas: 0, repouso: true } };
const sem44b = { 1: { horas: 8 }, 2: { horas: 8 }, 3: { horas: 8 }, 4: { horas: 8 }, 5: { horas: 8 }, 6: { horas: 4, repouso: false }, 0: { horas: 0, repouso: true } };

test('fase da EC 141 pela competência', () => {
  const J = Param.JORNADA_PADRAO;
  assert.equal(H.faseDaCompetencia('2026-11', J).fase, '44');
  assert.deepEqual(H.faseDaCompetencia('2026-12', J), { fase: '42', misto: true });
  assert.deepEqual(H.faseDaCompetencia('2027-06', J), { fase: '42', misto: false });
  assert.deepEqual(H.faseDaCompetencia('2027-12', J), { fase: '40', misto: true });
  assert.equal(H.faseDaCompetencia('2028-01', J).fase, '40');
});

test('divisor e valor da hora sobem sem redução salarial', () => {
  const a = calc({ competencia: '2026-10', he50: 10 });
  const b = calc({ competencia: '2027-03', he50: 10 });
  const c = calc({ competencia: '2028-03', he50: 10 });
  assert.equal(a.divisor, 220); assert.equal(b.divisor, 210); assert.equal(c.divisor, 200);
  assert.equal(a.valorHora, 10);
  assert.equal(c.valorHora, 11);
  assert.equal(a.totalHE, 150);
  assert.equal(c.totalHE, 165);
  assert.ok(b.totalHE > a.totalHE && c.totalHE > b.totalHE);
});

test('horas informadas a 50%, 100% e outro percentual', () => {
  const r = calc({ competencia: '2026-10', he50: 10, he100: 4, heOutras: 2, pctOutras: 70 });
  assert.equal(r.linhas[0].total, 150);
  assert.equal(r.linhas[1].total, 80);
  assert.equal(r.linhas[2].total, 34);
  assert.equal(r.totalHE, 264);
});

test('parcelas salariais integram a base da hora', () => {
  const r = calc({ competencia: '2026-10', salario: 2200, adicionaisBase: 660, he50: 10 });
  assert.equal(r.valorHora, 13);
  assert.equal(r.totalHE, 195);
});

test('semana de 44h na regra anterior não gera hora extra', () => {
  const r = calc({ competencia: '2026-10', modo: 'semana', semana: sem44b });
  assert.equal(r.semana.extraUteis, 0);
  assert.equal(r.semana.extraRepouso, 0);
  assert.equal(r.totalHE, 0);
});

test('mesma semana após a EC 141: sábado vira repouso (100%)', () => {
  const sem = JSON.parse(JSON.stringify(sem44b)); sem[6].repouso = true;
  const r = calc({ competencia: '2027-03', modo: 'semana', semana: sem });
  assert.equal(r.semana.extraRepouso, 4);
  assert.equal(r.semana.extraUteis, 0);
  const semanas = 31 / 7;
  assert.ok(Math.abs(r.linhas[1].horas - 4 * semanas) < 1e-9);
  assert.equal(r.linhas[1].total, U.r2(4 * semanas * (2200 / 210) * 2));
});

test('8h48 por dia: excesso diário acima de 8h na fase de 42h e com acordo de 8h24', () => {
  const r = calc({ competencia: '2027-03', modo: 'semana', semana: sem44a });
  assert.ok(Math.abs(r.semana.extraDiaria - 4) < 1e-9);
  assert.equal(r.semana.extraSemanal, 0);
  const a = calc({ competencia: '2027-03', modo: 'semana', semana: sem44a, acordo42: true });
  assert.equal(a.regra.diario, 8.4);
  assert.ok(Math.abs(a.semana.extraUteis - 2) < 1e-9);
  const q = calc({ competencia: '2028-03', modo: 'semana', semana: sem44a });
  assert.ok(Math.abs(q.semana.extraUteis - 4) < 1e-9);
});

test('excesso semanal sem estourar o limite diário (jornada personalizada 36h)', () => {
  const sem = { 1: { horas: 8 }, 2: { horas: 8 }, 3: { horas: 8 }, 4: { horas: 8 }, 5: { horas: 8 }, 6: { horas: 0, repouso: true }, 0: { horas: 0, repouso: true } };
  const r = calc({ regimeJornada: 'personalizada', semanalPers: 36, diarioPers: 8, modo: 'semana', semana: sem });
  assert.equal(r.semana.extraSemanal, 4);
  assert.equal(r.divisor, 180);
});

test('comparação 44h × 42h × 40h para a mesma semana', () => {
  const r = calc({ competencia: '2027-03', modo: 'semana', semana: sem44b, dsr: true });
  const [a, b, c] = r.comparacao;
  assert.equal(a.totalHE, 0);
  assert.ok(b.totalHE > 0 && c.totalHE > b.totalHE);
  assert.equal(a.diferenca, 0);
  assert.equal(c.diferenca, c.total);
  assert.equal(b.divisor, 210);
});

test('alertas: mais de 2h extras por dia, menos de 2 repousos e altos salários', () => {
  const sem = { 1: { horas: 11 }, 2: { horas: 8 }, 3: { horas: 8 }, 4: { horas: 8 }, 5: { horas: 8 }, 6: { horas: 4 }, 0: { horas: 0, repouso: true } };
  const r = calc({ competencia: '2027-03', modo: 'semana', semana: sem, salario: 25000 });
  assert.ok(r.alertas.some((a) => /art\. 59/.test(a.msg)));
  assert.ok(r.alertas.some((a) => /2 dias de repouso/.test(a.msg)));
  assert.ok(r.alertas.some((a) => /art\. 8º/.test(a.msg)));
  assert.ok(calc({ he50: 5, pctUtil: 40 }).alertas.some((a) => /mínimo constitucional/.test(a.msg)));
});

test('DSR com dois repousos semanais (5x2) após 16/12/2026', () => {
  // março/2027: 31 dias, 4 sábados, 4 domingos e Sexta-feira da Paixão (26/03)
  const c = Cal.resumoMes('2027-03', 0, { tipo: '5x2' });
  assert.equal(c.repousosSemanais, 8);
  assert.equal(c.feriados[0].dia, 26);
  assert.equal(c.uteis, 22);
  const seis = Cal.resumoMes('2027-03', 0, { tipo: '6x1' });
  assert.equal(seis.uteis, 26);
  const r = calc({ competencia: '2027-03', he50: 10, dsr: true });
  assert.equal(r.dsr.uteis, 22);
  assert.equal(r.dsr.descanso, 9);
  assert.equal(r.dsr.valor, U.r2(r.totalHE / 22 * 9));
});

test('dezembro/2026: calendário troca de 6x1 para 5x2 no dia 16', () => {
  const c = Cal.resumoMes('2026-12', 0, { tipo: 'auto', mudanca: '2026-12-16' });
  assert.equal(c.misto, true);
  // domingos: 6, 13, 20, 27; sábados após 16/12: 19, 26; Natal 25 (sexta)
  assert.equal(c.repousosSemanais, 6);
  assert.equal(c.feriados.length, 1);
  assert.equal(c.uteis, 31 - 7);
  const r = calc({ competencia: '2026-12', he50: 10, dsr: true });
  assert.ok(r.alertas.some((a) => /transição/.test(a.msg)));
});

test('validações', () => {
  assert.equal(calc({ salario: 0 }).ok, false);
  assert.equal(calc({ he50: -1 }).ok, false);
  assert.equal(calc({ regimeJornada: 'personalizada', semanalPers: 0, diarioPers: 8 }).ok, false);
  assert.equal(calc({ modo: 'semana', semana: { 1: { horas: 30 } } }).ok, false);
  assert.equal(calc({ divisor: 0 }).ok, false);
});
