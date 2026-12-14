'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../src/util.js');
const Param = require('../src/parametros.js');
const Cal = require('../src/calendario.js');
const N = require('../src/motor-noturno.js');

const P = Param.resolver('2026-06').versao;
const base = { competencia: '2026-06', salario: 2200, divisor: 220, percentual: 20, regime: 'urbano', horaReduzida: true, modo: 'jornada', inicio: '22:00', fim: '05:00', intInicio: '', intFim: '', dias: 22, dsr: false };
function calc(e) { return N.calcular(Object.assign({}, base, e), P); }

test('jornada urbana 22h–5h: 7h relógio = 8h noturnas', () => {
  const r = calc({});
  assert.ok(r.ok, JSON.stringify(r.erros));
  assert.equal(r.jornada.minNoturnosDia, 420);
  assert.equal(r.jornada.horasConvertidasDia, 8);
  assert.equal(r.valores.valorHora, 10);
  assert.equal(r.valores.adicionalHora, 2);
  assert.equal(r.valores.horasApuradas, 176);
  assert.equal(r.valores.adicional, 352);
});

test('jornada que cruza a meia-noite com intervalo noturno', () => {
  const r = calc({ inicio: '19:00', fim: '04:00', intInicio: '00:00', intFim: '01:00', dias: 1 });
  // noturno 22h–4h = 6h, menos 1h de intervalo = 5h relógio
  assert.equal(r.jornada.minNoturnosDia, 300);
  assert.equal(r.jornada.minIntervaloNoturnoDia, 60);
  assert.ok(Math.abs(r.valores.horasApuradas - 300 / 52.5) < 1e-9);
  assert.equal(r.jornada.cruzaMeiaNoite, true);
});

test('prorrogação (Súmula 60, II): 22h–7h com 1h de intervalo', () => {
  const sem = calc({ fim: '07:00', intInicio: '02:00', intFim: '03:00', dias: 1, prorrogacao: false });
  assert.equal(sem.jornada.minNoturnosDia, 360);
  assert.equal(sem.jornada.minProrrogacaoDia, 0);
  assert.ok(sem.alertas.some((a) => a.tipo === 'juridico' && /Súmula 60/.test(a.msg)));
  const com = calc({ fim: '07:00', intInicio: '02:00', intFim: '03:00', dias: 1, prorrogacao: true });
  assert.equal(com.jornada.minProrrogacaoDia, 120);
  assert.equal(com.jornada.minTotalDia, 480);
});

test('prorrogação: critério integral × predominante', () => {
  const integral = calc({ inicio: '23:00', fim: '07:00', intInicio: '03:00', intFim: '04:00', dias: 1, prorrogacao: true, criterioProrrogacao: 'integral' });
  assert.equal(integral.jornada.minProrrogacaoDia, 0);
  const pred = calc({ inicio: '23:00', fim: '07:00', intInicio: '03:00', intFim: '04:00', dias: 1, prorrogacao: true, criterioProrrogacao: 'predominante' });
  assert.equal(pred.jornada.minProrrogacaoDia, 120);
});

test('jornada diurna não gera adicional', () => {
  const r = calc({ inicio: '08:00', fim: '17:00', intInicio: '12:00', intFim: '13:00' });
  assert.equal(r.valores.adicional, 0);
});

test('jornada de madrugada que começa às 4h', () => {
  const r = calc({ inicio: '04:00', fim: '12:00', intInicio: '08:00', intFim: '09:00', dias: 1, prorrogacao: true });
  assert.equal(r.jornada.minNoturnosDia, 60);
  assert.equal(r.jornada.minProrrogacaoDia, 0);
});

test('escala 12x36 das 19h às 7h', () => {
  const r = calc({ inicio: '19:00', fim: '07:00', intInicio: '01:00', intFim: '02:00', dias: 15, prorrogacao: true });
  assert.equal(r.jornada.minNoturnosDia, 360);
  assert.equal(r.jornada.minProrrogacaoDia, 120);
});

test('rural: lavoura 21h–5h e pecuária 20h–4h, hora de 60 min e mínimo de 25%', () => {
  const l = calc({ regime: 'ruralLavoura', inicio: '20:00', fim: '05:00', percentual: 25, dias: 1 });
  assert.equal(l.jornada.minNoturnosDia, 480);
  assert.equal(l.valores.horasApuradas, 8);
  assert.equal(l.reduzida, false);
  const p = calc({ regime: 'ruralPecuaria', inicio: '20:00', fim: '05:00', percentual: 20, dias: 1 });
  assert.equal(p.jornada.minNoturnosDia, 480);
  assert.ok(p.alertas.some((a) => /inferior ao mínimo/.test(a.msg)));
});

test('alerta de percentual abaixo do mínimo urbano', () => {
  assert.ok(calc({ percentual: 15 }).alertas.some((a) => /inferior ao mínimo/.test(a.msg)));
  assert.ok(!calc({ percentual: 35 }).alertas.some((a) => /inferior ao mínimo/.test(a.msg)));
});

test('divisores e percentuais variados', () => {
  [220, 210, 200, 180, 150, 120, 168].forEach((d) => {
    [20, 25, 30, 35, 40, 50].forEach((p) => {
      const r = calc({ divisor: d, percentual: p, dias: 20 });
      const esperado = U.r2(160 * (2200 / d) * (p / 100));
      assert.equal(r.valores.adicional, esperado, d + '/' + p);
    });
  });
});

test('modalidade simplificada: horas convertidas ou não', () => {
  const nao = calc({ modo: 'simplificado', horas: 70, jaConvertidas: false });
  assert.equal(nao.valores.horasApuradas, 80);
  assert.equal(nao.valores.adicional, 160);
  const sim = calc({ modo: 'simplificado', horas: 80, jaConvertidas: true });
  assert.equal(sim.valores.adicional, 160);
  const semReducao = calc({ modo: 'simplificado', horas: 70, jaConvertidas: false, horaReduzida: false });
  assert.equal(semReducao.valores.horasApuradas, 70);
});

test('personalizado: período 21h–6h, hora de 60 min, mínimo 30%', () => {
  const r = calc({ regime: 'personalizado', pers: { inicio: '21:00', fim: '06:00', minutosHora: 60, percentualMinimo: 30 }, inicio: '21:00', fim: '06:00', dias: 1, percentual: 25 });
  assert.equal(r.jornada.minNoturnosDia, 540);
  assert.equal(r.valores.horasApuradas, 9);
  assert.ok(r.alertas.some((a) => /inferior ao mínimo/.test(a.msg)));
});

test('reflexo no DSR pelo calendário da competência', () => {
  const cal = Cal.resumoMes('2026-06');
  // junho/2026: 30 dias, 4 domingos, sem feriado nacional
  assert.equal(cal.domingos, 4);
  assert.equal(cal.feriados.length, 0);
  assert.equal(cal.uteis, 26);
  const r = calc({ dsr: true });
  assert.equal(r.dsr.valor, U.r2(352 / 26 * 4));
  assert.equal(r.valores.total, U.r2(352 + r.dsr.valor));
  const m = calc({ dsr: true, uteisManual: 25, descansoManual: 5 });
  assert.equal(m.dsr.valor, U.r2(352 / 25 * 5));
});

test('feriados nacionais e Sexta-feira da Paixão', () => {
  const abr = Cal.resumoMes('2026-04'); // Paixão 03/04/2026 (sexta), Tiradentes 21/04 (terça)
  assert.deepEqual(abr.feriados.map((f) => f.dia), [3, 21]);
  assert.equal(abr.domingos, 4);
  assert.equal(abr.uteis, 30 - 4 - 2);
  const nov = Cal.resumoMes('2026-11'); // 02 (seg), 15 (dom), 20 (sex)
  assert.deepEqual(nov.feriados.map((f) => f.dia), [2, 20]);
  assert.equal(nov.feriadosDomingo.length, 1);
  const extra = Cal.resumoMes('2026-06', 2);
  assert.equal(extra.descanso, 6);
});

test('validações da jornada', () => {
  assert.equal(calc({ inicio: '25:00' }).ok, false);
  assert.equal(calc({ inicio: '22:00', fim: '22:00' }).ok, false);
  assert.equal(calc({ intInicio: '06:00', intFim: '07:00' }).ok, false);
  assert.equal(calc({ dias: 40 }).ok, false);
  assert.equal(calc({ divisor: 0 }).ok, false);
  assert.equal(calc({ salario: 0 }).ok, false);
});
