import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  Catalog,
  cheapestDestinations,
  searchCourses,
  demoMilesBalance,
  maskLoyaltyAccount,
  annualize,
  bandFor,
  computeSplits,
  coursePrice,
  effectiveMonthlyRate,
  filterFlights,
  flightDuration,
  flightPriceCalendar,
  generateFlightOffers,
  priceBands,
  sortFlights,
  sortSummaries,
  isValidCPF,
  maskCPF,
  money,
  parseMoneyInput,
  pmt,
  pricePlan,
  searchSchools,
  simulateFinancing,
  FINANCING_POLICY,
  stepStates,
  type OrderItem,
} from '../src';
import { seed } from '../src/seed';

const catalog = new Catalog(seed);
const now = new Date('2026-10-10T12:00:00Z');

describe('seed', () => {
  it('tem catálogo coerente', () => {
    assert.ok(catalog.data.schools.length >= 12);
    for (const course of catalog.data.courses) {
      assert.ok(course.prices.length > 0, `${course.id} sem preço`);
      for (let w = course.minWeeks; w <= course.maxWeeks; w++) {
        assert.ok(bandFor(course, w), `${course.id} sem faixa para ${w} semanas`);
      }
      assert.ok(course.startDates.length > 0, `${course.id} sem datas`);
    }
    for (const offer of catalog.data.offers) assert.ok(catalog.partner(offer.partnerId), offer.id);
  });
});

describe('dinheiro', () => {
  it('interpreta valores digitados', () => {
    assert.equal(parseMoneyInput('1.234,56'), 123456);
    assert.equal(parseMoneyInput('1500'), 150000);
    assert.equal(parseMoneyInput('abc'), null);
  });
});

describe('busca', () => {
  it('filtra por cidade, tipo e duração', () => {
    const r = searchSchools(catalog, { cityId: 'dublin', type: 'trabalho_estudo', weeks: 25 });
    assert.deepEqual(r.map((x) => x.school.id).sort(), ['sch-harbour', 'sch-liffey']);
    assert.ok(r.every((x) => x.courses.every((c) => c.type === 'trabalho_estudo')));
  });
  it('busca texto sem acento', () => {
    const r = searchSchools(catalog, { text: 'canada' });
    assert.ok(r.length >= 3);
    assert.ok(r.every((x) => x.country.code === 'CA'));
  });
  it('ordena pelo menor preço semanal em reais', () => {
    const r = searchSchools(catalog, {});
    for (let i = 1; i < r.length; i++) assert.ok((r[i - 1]?.fromWeeklyBRL ?? 0) <= (r[i]?.fromWeeklyBRL ?? 0));
  });
});

describe('preço do pacote', () => {
  const course = catalog.course('crs-liffey-geral');
  assert.ok(course);
  it('usa a faixa de semanas', () => {
    assert.deepEqual(coursePrice(course, 12), money(215 * 12 * 100, 'EUR'));
    assert.deepEqual(coursePrice(course, 8), money(235 * 8 * 100, 'EUR'));
  });

  it('soma curso, taxas, hospedagem, câmbio, telefonia e extras em reais', () => {
    const start = course.startDates.find((d) => d.seats > 0);
    assert.ok(start);
    const priced = pricePlan(
      {
        cityId: 'dublin', countryCode: 'IE', weeks: 12, startMonth: start.date.slice(0, 7),
        courseId: course.id, startDateId: start.id, accommodationId: 'acc-liffey-1',
        fx: { offerId: 'off-prisma-cartao', foreignAmount: 100000, quotedAt: now.toISOString() },
        telecomOfferId: 'off-orbita-20', addonIds: ['off-amparo-essencial'], skipped: [],
      },
      catalog,
      { now },
    );
    assert.equal(priced.issues.length, 0);
    const byKind = (k: string) => priced.items.filter((i) => i.kind === k).reduce((a, i) => a + i.totalBRL, 0);
    assert.equal(byKind('course'), Math.round(215 * 12 * 100 * 6.2));
    assert.equal(byKind('accommodation'), Math.round(270 * 12 * 100 * 6.2));
    assert.equal(byKind('telecom'), 17900);
    assert.equal(byKind('addon'), 4200 * 12);
    // câmbio: €1.000 à taxa de referência + 3,40% + tarifa R$ 9,90
    assert.equal(byKind('fx'), Math.round(100000 * 6.4108) + 990);
    assert.equal(priced.totalBRL, priced.items.reduce((a, i) => a + i.totalBRL, 0));
  });

  it('aponta duração inválida, data esgotada e cotação vencida', () => {
    const soldOut = catalog.data.courses.flatMap((c) => c.startDates.map((d) => ({ c, d }))).find((x) => x.d.seats === 0);
    assert.ok(soldOut, 'seed deve ter ao menos uma data esgotada');
    const priced = pricePlan(
      {
        cityId: catalog.school(soldOut.c.schoolId)?.cityId, weeks: soldOut.c.maxWeeks + 1,
        courseId: soldOut.c.id, startDateId: soldOut.d.id,
        fx: { offerId: 'off-bussola-cartao', foreignAmount: 50000, quotedAt: '2026-10-10T10:00:00Z' },
        addonIds: [], skipped: [],
      },
      catalog,
      { now },
    );
    const codes = priced.issues.map((i) => i.code).sort();
    assert.deepEqual(codes, ['INVALID_WEEKS', 'NO_SEATS', 'QUOTE_EXPIRED']);
  });

  it('marca etapas puladas', () => {
    const s = stepStates({ cityId: 'dublin', weeks: 4, startMonth: '2027-01', addonIds: [], skipped: ['hospedagem'] });
    assert.equal(s.destino, 'done');
    assert.equal(s.curso, 'pending');
    assert.equal(s.hospedagem, 'skipped');
  });
});

describe('passagens demonstrativas', () => {
  const params = { origin: 'MCZ', destination: 'DUB', departDate: '2027-01-09', returnDate: '2027-04-03', passengers: 1 };
  it('são determinísticas para os mesmos parâmetros', () => {
    const a = generateFlightOffers(params, catalog, now);
    const b = generateFlightOffers(params, catalog, new Date('2026-10-10T13:00:00Z'));
    assert.deepEqual(a.map((o) => [o.id, o.totalBRL]), b.map((o) => [o.id, o.totalBRL]));
    assert.ok(a.length >= 8);
  });
  it('saem de cidade sem voo internacional passando por São Paulo', () => {
    const offers = generateFlightOffers(params, catalog, now);
    for (const o of offers) {
      assert.equal(o.outbound.segments[0]?.from, 'MCZ');
      assert.equal(o.outbound.segments[1]?.from, 'GRU');
      assert.equal(o.outbound.segments.at(-1)?.to, 'DUB');
      assert.equal(o.inbound?.segments.at(-1)?.to, 'MCZ');
      for (const s of o.outbound.segments) assert.ok(s.arriveAt > s.departAt);
    }
  });
  it('filtram por voo direto e bagagem', () => {
    const offers = generateFlightOffers({ ...params, origin: 'GRU', destination: 'LIS' }, catalog, now);
    const direct = filterFlights(offers, { directOnly: true, baggageOnly: true });
    assert.ok(direct.every((o) => o.outbound.stops === 0 && o.baggageIncluded));
  });
  it('trazem preço em milhas só para companhias com programa integrado', () => {
    const offers = generateFlightOffers(params, catalog, now);
    for (const o of offers) {
      if (o.airlineCode === 'AVS') assert.equal(o.miles, undefined);
      else {
        assert.ok(o.miles, o.airlineCode);
        assert.ok(o.miles.taxesBRL > 0 && o.miles.taxesBRL < o.totalBRL);
        assert.ok(o.miles.mixedMiles < o.miles.fullMiles);
        assert.ok(o.miles.mixedCashBRL > o.miles.taxesBRL);
        assert.ok(o.paymentOptions.includes('miles'));
      }
    }
  });
  it('ordenam por melhor opção, preço e duração', () => {
    const offers = generateFlightOffers(params, catalog, now);
    const s = sortSummaries(offers);
    assert.equal(s.price?.priceBRL, Math.min(...offers.map((o) => o.totalBRL)));
    assert.equal(s.duration?.durationMin, Math.min(...offers.map(flightDuration)));
    const best = sortFlights(offers, 'best')[0];
    assert.ok(best);
    assert.ok(filterFlights(offers, { milesOnly: true }).every((o) => o.miles));
    assert.ok(filterFlights(offers, { departPeriods: ['manha'] }).every((o) => {
      const h = Number(o.outbound.segments[0]?.departAt.slice(11, 13));
      return h >= 6 && h < 12;
    }));
  });
  it('montam o calendário de preços com datas indisponíveis', () => {
    const days = flightPriceCalendar(params, catalog, now, ['2026-10-01', '2027-01-08', '2027-01-09', '2027-01-10']);
    assert.equal(days[0]?.minBRL, null);
    assert.ok(days.slice(1).every((d) => typeof d.minBRL === 'number' && d.minBRL > 0));
    const bands = priceBands(days);
    assert.equal(bands.size, 3);
    assert.ok([...bands.values()].includes('low'));
  });
  it('recusam datas passadas', () => {
    assert.throws(() => generateFlightOffers({ ...params, departDate: '2026-01-01' }, catalog, now), /já passou/);
  });
});

describe('financiamento demonstrativo', () => {
  it('calcula parcela pela Tabela Price', () => {
    // R$ 10.000 a 2% a.m. em 12x → R$ 945,60
    assert.equal(pmt(1_000_000, 0.02, 12), 94560);
  });
  it('CET recupera a taxa quando não há tarifas', () => {
    const p = pmt(1_000_000, 0.015, 24);
    assert.ok(Math.abs(effectiveMonthlyRate(1_000_000, p, 24) - 0.015) < 1e-5);
    assert.ok(Math.abs(annualize(0.01) - 0.126825) < 1e-5);
  });
  it('tarifa de cadastro aumenta o CET', () => {
    const proposals = simulateFinancing({ totalBRL: 6_000_000, downBRL: 1_200_000, installments: 24 }, catalog.data.lenders);
    const horizonte = proposals.find((p) => p.lenderId === 'p-horizonte');
    assert.ok(horizonte?.eligible);
    assert.ok(horizonte.cetMonthly > horizonte.monthlyRate);
    assert.equal(horizonte.financedBRL, 4_800_000);
  });
  it('explica inelegibilidade e ordena elegíveis primeiro', () => {
    const proposals = simulateFinancing({ totalBRL: 6_000_000, downBRL: 0, installments: 48 }, catalog.data.lenders);
    const ponte = proposals.find((p) => p.lenderId === 'p-ponte');
    assert.equal(ponte?.eligible, false);
    assert.match(ponte?.ineligibleReason ?? '', /Prazo/);
    assert.match(ponte?.ineligibleReason ?? '', /Entrada mínima/);
    const firstIneligible = proposals.findIndex((p) => !p.eligible);
    assert.ok(proposals.slice(firstIneligible).every((p) => !p.eligible));
  });
  it('esconde propostas com CET acima de 36% a.a. ou quitação em 60 dias ou menos', () => {
    const custom = [{ ...catalog.data.lenders[0]!, partnerId: 'p-caro', name: 'Banco Caro', rates: [{ maxInstallments: 60, monthlyRate: 0.035 }], minInstallments: 1 }];
    const [caro] = simulateFinancing({ totalBRL: 6_000_000, downBRL: 1_200_000, installments: 12 }, custom);
    assert.equal(caro?.eligible, false);
    assert.ok((caro?.cetAnnual ?? 0) > FINANCING_POLICY.maxCetAnnual);
    assert.match(caro?.ineligibleReason ?? '', /CET acima de 36%/);
    const [curto] = simulateFinancing({ totalBRL: 6_000_000, downBRL: 1_200_000, installments: 2 }, custom);
    assert.match(curto?.ineligibleReason ?? '', /Prazo mínimo de 3 parcelas/);
    // Todas as propostas elegíveis do catálogo de demonstração respeitam o limite.
    for (const n of [6, 12, 24, 36, 48, 60]) {
      for (const p of simulateFinancing({ totalBRL: 6_000_000, downBRL: 1_800_000, installments: n }, catalog.data.lenders)) {
        if (p.eligible) assert.ok(p.cetAnnual <= FINANCING_POLICY.maxCetAnnual, `${p.lenderName} ${n}x`);
      }
    }
  });
  it('valida e mascara CPF', () => {
    assert.equal(isValidCPF('529.982.247-25'), true);
    assert.equal(isValidCPF('111.111.111-11'), false);
    assert.equal(isValidCPF('529.982.247-24'), false);
    assert.equal(maskCPF('52998224725'), '***.982.247-**');
  });
});

describe('milhas', () => {
  it('saldo fictício estável e máscara da conta', () => {
    assert.equal(demoMilesBalance('lp-atlantica', '1234567890'), 500_000);
    const b = demoMilesBalance('lp-atlantica', '12345678');
    assert.equal(b, demoMilesBalance('lp-atlantica', '1234-5678'));
    assert.ok(b >= 40_000 && b <= 300_000);
    assert.equal(maskLoyaltyAccount('1234 5678 9012'), '•••• 9012');
  });
});

const ESC = { status: 'awaiting_payment' as const, rule: '', refundedBRL: 0 };

describe('split', () => {
  it('soma dos repasses é igual ao total', () => {
    const items: OrderItem[] = [
      { id: '1', planItemId: 'a', kind: 'course', title: '', detail: '', partnerId: 'p-a', partnerName: 'A', totalBRL: 1_000_003, commissionBps: 1200, commissionBRL: 120_000, supplierBRL: 880_003, supplierStatus: 'pending', escrow: ESC },
      { id: '2', planItemId: 'b', kind: 'fee', title: '', detail: '', partnerId: 'p-a', partnerName: 'A', totalBRL: 55_555, commissionBps: 1200, commissionBRL: 6_667, supplierBRL: 48_888, supplierStatus: 'pending', escrow: ESC },
      { id: '3', planItemId: 'c', kind: 'telecom', title: '', detail: '', partnerId: 'p-b', partnerName: 'B', totalBRL: 17_900, commissionBps: 1500, commissionBRL: 2_685, supplierBRL: 15_215, supplierStatus: 'pending', escrow: ESC },
    ];
    const splits = computeSplits(items);
    assert.equal(splits.reduce((a, s) => a + s.amountBRL, 0), 1_000_003 + 55_555 + 17_900);
    assert.equal(splits.find((s) => s.role === 'platform')?.amountBRL, 120_000 + 6_667 + 2_685);
    assert.equal(splits.filter((s) => s.role === 'supplier').length, 2);
  });
});

describe('busca de cursos com preço total', () => {
  it('calcula curso + taxas e o pacote com a hospedagem mais barata', () => {
    const results = searchCourses(catalog, { cityId: 'dublin', type: 'idiomas', weeks: 12 }, 'price');
    assert.ok(results.length >= 3);
    const liffey = results.find((r) => r.course.id === 'crs-liffey-geral');
    assert.ok(liffey);
    assert.equal(liffey.courseBRL, Math.round(215 * 12 * 100 * 6.2));
    assert.equal(liffey.feesBRL, Math.round(90 * 100 * 6.2) + Math.round(70 * 100 * 6.2) + Math.round(160 * 100 * 6.2));
    assert.equal(liffey.withAccommodationBRL, liffey.totalBRL + Math.round(270 * 12 * 100 * 6.2) + Math.round(90 * 100 * 6.2));
    for (let i = 1; i < results.length; i++) assert.ok((results[i - 1]?.totalBRL ?? 0) <= (results[i]?.totalBRL ?? 0));
  });
  it('respeita a duração aceita e ordena destinos pelo menor preço', () => {
    assert.ok(searchCourses(catalog, { weeks: 25, type: 'trabalho_estudo' }).every((r) => r.weeks >= r.course.minWeeks && r.weeks <= r.course.maxWeeks));
    const dest = cheapestDestinations(catalog, { weeks: 12, type: 'idiomas' });
    assert.ok(dest.length >= 5);
    for (let i = 1; i < dest.length; i++) assert.ok((dest[i - 1]?.fromBRL ?? 0) <= (dest[i]?.fromBRL ?? 0));
  });
});
