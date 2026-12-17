"""Testes do motor de backtesting com dados SINTÉTICOS (validam a matemática e os vieses, não a estratégia)."""
import os
import sys
import unittest
from dataclasses import replace
from datetime import date

sys.path.insert(0, os.path.dirname(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import sintetico as S  # noqa: E402
from werner_backtest.analise import (calibracao_validacao, comparativo, grade_sensibilidade, janelas, relatorio_json,  # noqa: E402
                                     relatorio_markdown, rodar, sensibilidade)
from werner_backtest.dados import Evento, Listagem, Provento  # noqa: E402
from werner_backtest.estrategias import ESTRATEGIAS_PADRAO, Estrategia, por_id  # noqa: E402
from werner_backtest.metricas import calcular  # noqa: E402
from werner_backtest.motor import Configuracao, executar  # noqa: E402
from werner_backtest.selecao import Parametros  # noqa: E402
from werner_backtest.sinais import LookAheadError, ProvedorSinais, garantir_ponto_no_tempo  # noqa: E402

D0, D1 = date(2024, 1, 1), date(2024, 12, 31)
SO_ACOES = {"acao": 100.0, "rf": 0.0, "fii": 0.0, "etf": 0.0, "bdr": 0.0}
AT1 = {"AAAA3": ("constante", 10.0, "1", "Energia", "G1")}


def cfg(**kw):
    base = dict(inicio=D0, fim=D1, metas=dict(SO_ACOES), params=Parametros(base_minima_concentracao=1e12))
    base.update(kw)
    return Configuracao(**base)


def run(b, sinais, est="werner", c=None):
    r = executar(b, ProvedorSinais(list(sinais)), por_id(est) if isinstance(est, str) else est, c or cfg())
    return r, calcular(r, b)


class TestRendaFixaEPadroes(unittest.TestCase):
    def test_cdi_fecha_com_formula(self):
        b = S.base()
        r, m = run(b, [], "cdi", cfg(metas={"rf": 100.0}))
        ps = S.periodo(b)
        decis = sorted(x["data"] for x in r.decisoes)
        esperado = sum(500 * (1 + S.CDI) ** (len([p for p in ps if p > d])) for d in decis)
        self.assertAlmostEqual(m["patrimonio_final"], round(esperado, 2), places=2)
        self.assertAlmostEqual(m["retorno_acumulado_twr"], (1 + S.CDI) ** (len(ps) - 1) - 1, places=10)
        self.assertEqual(m["total_aportado"], 6000.0)
        self.assertGreater(m["ir_latente_renda_fixa"], 0)
        self.assertEqual(m["compras"], 0)

    def test_padroes_da_configuracao(self):
        c = Configuracao(inicio=D0, fim=D1)
        self.assertEqual((c.aporte_mensal, c.capital_inicial, c.reinvestir, c.params.ativos_maximo), (500.0, 0.0, True, 2))
        self.assertTrue(c.params.confirma_formacao)
        self.assertEqual(c.metas, {"rf": 80.0, "acao": 10.0, "fii": 5.0, "etf": 5.0, "bdr": 0.0})
        self.assertEqual(len(ESTRATEGIAS_PADRAO), 9)

    def test_aporte_corrigido_pelo_ipca_conhecido(self):
        b = S.base()
        r, _ = run(b, [], "cdi", cfg(corrigir_ipca=True, metas={"rf": 100.0}))
        valores = [v for _, v in r.fluxos]
        self.assertEqual(valores[0], 500.0)        # jan: nada publicado ainda
        self.assertEqual(valores[1], 500.0)        # fev: IPCA de jan só sai em fev → usa até m−2
        self.assertEqual(valores[2], round(500 * 1.004, 2))
        self.assertEqual(valores[11], round(500 * 1.004 ** 10, 2))

    def test_cdi_ausente_nao_vira_zero(self):
        b = S.base()
        del b.cdi_diario[S.periodo(b)[30]]
        r, m = run(b, [], "cdi", cfg(metas={"rf": 100.0}))
        self.assertTrue(r.valido)                       # suspende só o que depende do dado (D-081 revisada)
        self.assertEqual(m["situacao"], "parcialmente_calculado")
        self.assertNotIn("patrimonio_final", m)
        self.assertEqual(m["compras"], 0)
        # sem dado do CDI, nenhuma métrica que dependa dele é calculada
        self.assertTrue(any(v.escopo == "patrimonial" and v.codigo == "cdi_ausente" for v in r.validacoes))

    def test_fixa_sem_indice_nao_presume_rentabilidade(self):
        b = S.base(indices=False)
        r, m = run(b, [], "fixa_80_10_5_5", cfg(metas={"rf": 80.0, "acao": 10.0, "fii": 5.0, "etf": 5.0, "bdr": 0.0}))
        self.assertFalse(r.valido)
        self.assertTrue(any(v.codigo == "indice_ausente" for v in r.validacoes))

    def test_fixa_80_10_5_5_com_indices(self):
        b = S.base()
        r, m = run(b, [], "fixa_80_10_5_5", cfg(metas={"rf": 80.0, "acao": 10.0, "fii": 5.0, "etf": 5.0, "bdr": 0.0}))
        self.assertTrue(r.valido)
        self.assertLess(m["desvio_medio_metas_pp"], 1.0)
        self.assertEqual(m["vendas"], 0)


class TestCaminhos(unittest.TestCase):
    def _um(self, tipo):
        b = S.base(ativos={"AAAA3": (tipo, 10.0, "1", "Energia", "G1")})
        return run(b, [S.sinal("AAAA3", D0)])

    def test_alta_queda_lateral(self):
        _, alta = self._um("alta")
        _, queda = self._um("queda")
        _, lat = self._um("lateral")
        self.assertGreater(alta["resultado_investimentos"], 0)
        self.assertLess(queda["resultado_investimentos"], 0)
        self.assertLess(queda["drawdown_maximo"], -0.1)
        self.assertIsNotNone(lat["volatilidade_anualizada"])
        self.assertIsNone(queda["recuperacao_pregoes"])
        self.assertFalse(queda["recuperado"])

    def test_execucao_no_pregao_seguinte_pela_abertura(self):
        b = S.base(ativos={"AAAA3": ("alta", 10.0, "1", "Energia", "G1")})
        ps = S.periodo(b)
        r, _ = run(b, [S.sinal("AAAA3", D0)])
        op = r.operacoes[0]
        self.assertEqual(op["data_decisao"], ps[0])
        self.assertEqual(op["data_execucao"], ps[1])
        self.assertEqual(op["preco"], b.barras["AAAA3"][ps[1]].abertura)
        r2_, _ = run(b, [S.sinal("AAAA3", D0)], c=cfg(execucao="fechamento"))
        self.assertEqual(r2_.operacoes[0]["preco"], b.barras["AAAA3"][ps[1]].fechamento)

    def test_deterministico(self):
        b = S.base(ativos={"AAAA3": ("lateral", 10.0, "1", "Energia", "G1")})
        a, ma = run(b, [S.sinal("AAAA3", D0)])
        c, mc = run(b, [S.sinal("AAAA3", D0)])
        self.assertEqual(a.hash_execucao, c.hash_execucao)
        self.assertEqual(ma, mc)
        d, _ = run(b, [S.sinal("AAAA3", D0)], c=cfg(aporte_mensal=501))
        self.assertNotEqual(a.hash_execucao, d.hash_execucao)


class TestProventos(unittest.TestCase):
    def _base(self, proventos):
        b = S.base(ativos=AT1)
        b.proventos = proventos
        return b

    def test_credita_so_no_pagamento_e_reinveste_depois(self):
        pv = Provento("p1", "AAAA3", "dividendo", 1.0, data_com=date(2024, 2, 15), data_pagamento=date(2024, 3, 20), anunciado_em=date(2024, 2, 5))
        b = self._base([pv])
        r, m = run(b, [S.sinal("AAAA3", D0)])
        self.assertEqual(len(r.proventos), 1)
        q = r.proventos[0]["quantidade"]
        self.assertEqual(q, 99)   # jan: 49 ações, fev: +50 (antes da data-com)
        self.assertEqual(r.proventos[0]["data_pagamento"], date(2024, 3, 20))
        dia = {p["data"]: p for p in r.patrimonio}
        self.assertAlmostEqual(dia[date(2024, 3, 20)]["rf"] - dia[date(2024, 3, 19)]["rf"] * (1 + S.CDI), 99.0, places=6)
        abril = [x for x in r.decisoes if x["data"].month == 4][0]
        self.assertGreater(abril["valor"], 500 + 99 - 1)     # reinvestido só no aporte seguinte ao crédito
        self.assertEqual(m["dividendos_liquidos_total"], 99.0)
        self.assertEqual(m["dividendos_media_mensal"], round(99 / 12, 2))

    def test_provento_duplicado_invalida_a_execucao(self):
        pv = Provento("p1", "AAAA3", "dividendo", 1.0, data_com=date(2024, 2, 15), data_pagamento=date(2024, 3, 20), anunciado_em=date(2024, 2, 5))
        r, m = run(self._base([pv, pv]), [S.sinal("AAAA3", D0)])
        self.assertFalse(r.valido)
        self.assertEqual(m["situacao"], "nao_calculado")
        outro = Provento("p2", "AAAA3", "dividendo", 1.0, data_com=date(2024, 2, 15), data_pagamento=date(2024, 3, 20), anunciado_em=date(2024, 2, 5))
        r2_, _ = run(self._base([pv, outro]), [S.sinal("AAAA3", D0)])     # mesmo provento com outro id
        self.assertTrue(any(v.codigo == "provento_duplicado" for v in r2_.validacoes))
        r3, _ = run(self._base([pv]), [S.sinal("AAAA3", D0)])
        self.assertEqual(len(r3.proventos), 1)                            # o motor credita uma vez só

    def test_empresa_que_para_de_pagar(self):
        pvs = [Provento(f"p{m}", "AAAA3", "dividendo", 0.5, date(2024, m, 15), date(2024, m, 25), date(2024, m, 5)) for m in (2, 3, 4)]
        b = self._base(pvs)
        r, m = run(b, [S.sinal("AAAA3", D0)])
        self.assertEqual(len(r.proventos), 3)
        self.assertFalse([p for p in r.proventos if p["data_pagamento"].month > 4])
        self.assertEqual(m["dividendos_media_mensal"], round(m["dividendos_liquidos_total"] / 12, 2))   # meses sem pagamento contam

    def test_jcp_por_vigencia_e_amortizacao_fora_da_renda(self):
        b = S.base(inicio=date(2025, 12, 1), fim=date(2026, 3, 31), ativos=AT1)
        b.proventos = [Provento("j25", "AAAA3", "jcp", 1.0, date(2025, 12, 10), date(2025, 12, 20), date(2025, 12, 1)),
                       Provento("j26", "AAAA3", "jcp", 1.0, date(2026, 2, 10), date(2026, 2, 20), date(2026, 2, 1)),
                       Provento("am", "AAAA3", "amortizacao", 1.0, date(2026, 2, 10), date(2026, 2, 20), date(2026, 2, 1))]
        r, m = run(b, [S.sinal("AAAA3", date(2025, 12, 1))], c=cfg(inicio=date(2025, 12, 1), fim=date(2026, 3, 31)))
        p = {x["id"]: x for x in r.proventos}
        self.assertAlmostEqual(p["j25"]["ir"], round(p["j25"]["bruto"] * 0.15, 2))
        self.assertAlmostEqual(p["j26"]["ir"], round(p["j26"]["bruto"] * 0.175, 2))
        self.assertFalse(p["am"]["renda"])
        self.assertAlmostEqual(m["dividendos_liquidos_total"], p["j25"]["liquido"] + p["j26"]["liquido"], places=2)

    def test_reinvestimento_desligado_retira(self):
        pv = Provento("p1", "AAAA3", "dividendo", 1.0, date(2024, 2, 15), date(2024, 3, 20), date(2024, 2, 5))
        b = self._base([pv])
        r, m = run(b, [S.sinal("AAAA3", D0)], c=cfg(reinvestir=False))
        self.assertEqual(m["total_retirado"], 99.0)
        self.assertIn((date(2024, 3, 20), -99.0), r.fluxos)


class TestEventosEDeslistagem(unittest.TestCase):
    def _r(self, evento, p_depois):
        b = S.base(ativos=AT1)
        for d in b.pregoes:
            if d >= evento.data_ex:
                b.barras["AAAA3"][d] = replace(b.barras["AAAA3"][d], fechamento=p_depois, abertura=p_depois)
        b.eventos = [evento]
        return run(b, [S.sinal("AAAA3", D0)], c=cfg(fim=date(2024, 3, 29)))

    def test_desdobramento_preserva_valor(self):
        r, _ = self._r(Evento("AAAA3", "desdobramento", date(2024, 2, 20), 2.0), 5.0)
        ev = [o for o in r.operacoes if o["tipo"] == "desdobramento"][0]
        self.assertEqual(ev["quantidade"], 99 * 2)
        dia = {p["data"]: p for p in r.patrimonio}
        self.assertAlmostEqual(dia[date(2024, 2, 20)]["rv"], dia[date(2024, 2, 19)]["rv"], places=6)

    def test_grupamento_com_fracao_em_leilao(self):
        r, _ = self._r(Evento("AAAA3", "grupamento", date(2024, 2, 20), 1 / 10), 100.0)
        ev = [o for o in r.operacoes if o["tipo"] == "grupamento"][0]
        self.assertEqual(ev["quantidade"], 9)
        fr = [o for o in r.operacoes if o["tipo"] == "leilao_fracao"][0]
        self.assertAlmostEqual(fr["valor"], 90.0, places=2)    # 0,9 ação × R$ 100

    def test_bonificacao(self):
        r, _ = self._r(Evento("AAAA3", "bonificacao", date(2024, 2, 20), 1.10), 10.0 / 1.1)
        ev = [o for o in r.operacoes if o["tipo"] == "bonificacao"][0]
        self.assertEqual(ev["quantidade"], 108)               # 99 × 1,1 = 108,9

    def _deslist(self, valor):
        b = S.base(ativos={**AT1, "BBBB3": ("constante", 10.0, "2", "Saneamento", "G2")})
        b.listagens["AAAA3"] = replace(b.listagens["AAAA3"], fim=date(2024, 4, 15), valor_saida=valor, motivo="OPA")
        return run(b, [S.sinal("AAAA3", D0, w=95), S.sinal("BBBB3", D0, w=85)])

    def test_deslistada_com_valor_de_saida(self):
        r, m = self._deslist(12.0)
        v = [o for o in r.operacoes if o["tipo"] == "venda_deslistagem"][0]
        self.assertEqual(v["preco"], 12.0)
        self.assertEqual(m["vendas"], 1)
        maio = [x for x in r.decisoes if x["data"].month == 5][0]
        self.assertEqual(maio["itens"][0][0], "BBBB3")       # universo negociável do período

    def test_insolvente(self):
        r, m = self._deslist(0.0)
        self.assertTrue(any(v.codigo == "insolvencia" for v in r.validacoes))
        self.assertTrue(r.valido)
        self.assertEqual([o for o in r.operacoes if o["tipo"] == "venda_deslistagem"][0]["valor"], 0.0)

    def test_deslistada_sem_valor_de_saida_e_critica(self):
        r, m = self._deslist(None)
        self.assertEqual(m["situacao"], "parcialmente_calculado")
        self.assertIsNone(m.get("patrimonio_final"))
        self.assertIn("dividendos_liquidos_total", m)


class TestPontoNoTempo(unittest.TestCase):
    def test_demonstracao_atrasada(self):
        b = S.base(ativos=AT1)
        r, _ = run(b, [S.sinal("AAAA3", pub=date(2024, 3, 10), ref=date(2023, 12, 31))])
        meses = {x["data"].month: x["resultado"] for x in r.decisoes}
        self.assertEqual((meses[1], meses[2], meses[3]), ("aportar_rf", "aportar_rf", "aportar_rf"))
        self.assertEqual(meses[4], "um_ativo")

    def test_revisao_de_fundamentos(self):
        b = S.base(ativos=AT1)
        sin = [S.sinal("AAAA3", pub=D0, ref=date(2023, 12, 31), w=90), S.sinal("AAAA3", pub=date(2024, 6, 10), ref=date(2023, 12, 31), w=60)]
        r, _ = run(b, sin)
        meses = {x["data"].month: x["resultado"] for x in r.decisoes}
        self.assertEqual(meses[6], "um_ativo")       # decisão de 03/06 ainda não conhecia a revisão
        self.assertEqual(meses[7], "aportar_rf")

    def test_sem_look_ahead(self):
        pv = ProvedorSinais([S.sinal("AAAA3", pub=date(2024, 5, 1))])
        self.assertEqual(pv.em(date(2024, 4, 30)), {})
        self.assertIn("AAAA3", pv.em(date(2024, 5, 1)))
        with self.assertRaises(LookAheadError):
            garantir_ponto_no_tempo(S.sinal("AAAA3", pub=date(2024, 5, 1)), date(2024, 4, 1))
        b = S.base(ativos=AT1)
        prov = ProvedorSinais([S.sinal("AAAA3", pub=date(2024, 5, 1))])
        executar(b, prov, por_id("werner"), cfg())
        self.assertTrue(prov.usados)
        self.assertTrue(all(pub <= d for d, _, pub in prov.usados))


class TestExecucaoELimites(unittest.TestCase):
    def test_sem_cotacao_no_pregao_de_execucao(self):
        b = S.base(ativos=AT1)
        del b.barras["AAAA3"][S.periodo(b)[1]]
        r, m = run(b, [S.sinal("AAAA3", D0)])
        self.assertEqual(r.operacoes[0]["situacao"], "nao_executada")
        fev = [o for o in r.operacoes if o["data_decisao"].month == 2][0]
        self.assertEqual(fev["quantidade"], 99)              # reserva volta e é usada no mês seguinte
        self.assertEqual(m["ordens_nao_executadas"], 1)

    def test_liquidez(self):
        b = S.base(ativos=AT1, volume=20000)          # 1% = R$ 200 → 20 ações
        r, _ = run(b, [S.sinal("AAAA3", D0)])
        self.assertEqual(r.operacoes[0]["quantidade"], 20)
        self.assertEqual(r.operacoes[0]["situacao"], "parcial")
        b2 = S.base(ativos=AT1, volume=None)
        r2_, _ = run(b2, [S.sinal("AAAA3", D0)])
        self.assertTrue(all(o["situacao"] == "nao_executada" for o in r2_.operacoes))

    def test_aporte_insuficiente_acumula_reserva(self):
        b = S.base(ativos={"AAAA3": ("constante", 800.0, "1", "Energia", "G1")})
        r, _ = run(b, [S.sinal("AAAA3", D0)])
        meses = {x["data"].month: x for x in r.decisoes}
        self.assertEqual(meses[1]["resultado"], "aportar_rf")
        self.assertEqual(meses[2]["itens"], [("AAAA3", 1)])

    def test_limite_por_ativo(self):
        b = S.base(ativos={**AT1, "BBBB3": ("constante", 10.0, "2", "Saneamento", "G2")})
        p = Parametros(base_minima_concentracao=500, limite_ativo_pct=60, limite_emissor_pct=60, limite_setor_pct=60, limite_grupo_pct=60)
        r, m = run(b, [S.sinal("AAAA3", D0, w=95), S.sinal("BBBB3", D0, w=85)], c=cfg(params=p))
        compras = [x["itens"][0][0] for x in r.decisoes if x["itens"]]
        self.assertEqual(compras[:2], ["AAAA3", "BBBB3"])    # 2º mês: AAAA3 passaria de 60% → próximo elegível
        self.assertEqual(m["violacoes_limites"], [])
        # sem base mínima, a 1ª compra já seria 100% num ativo: o ranking não compra nada
        r0, _ = run(b, [S.sinal("AAAA3", D0, w=95)], c=cfg(params=Parametros(base_minima_concentracao=0, limite_ativo_pct=60)))
        self.assertTrue(all(x["resultado"] == "aportar_rf" for x in r0.decisoes))

    def test_custos_elevados(self):
        b = S.base(ativos=AT1)
        _, normal = run(b, [S.sinal("AAAA3", D0)])
        _, caro = run(b, [S.sinal("AAAA3", D0)], c=cfg(params=Parametros(base_minima_concentracao=1e12, custo_fixo_por_ordem=10, taxa_b3_pct=0.09)))
        self.assertEqual(caro["custos"]["corretagem"], 120.0)
        self.assertGreater(caro["custos"]["taxas_b3"], normal["custos"]["taxas_b3"])
        self.assertLess(caro["patrimonio_final"], normal["patrimonio_final"])

    def test_decisao_correta_de_nao_comprar(self):
        b = S.base(ativos=AT1)
        r, m = run(b, [S.sinal("AAAA3", D0, w=70)])
        self.assertEqual(m["decisoes_sem_compra"], 12)
        self.assertEqual(m["compras"], 0)
        r2_, _ = run(b, [S.sinal("AAAA3", D0, impedimentos=("PL negativo",))])
        self.assertEqual(sum(1 for x in r2_.decisoes if x["itens"]), 0)


class TestAporteInteligenteEAnalise(unittest.TestCase):
    def test_aporte_inteligente_ponta_a_ponta(self):
        b = S.base(ativos={**AT1, "BBBB3": ("alta", 15.0, "2", "Saneamento", "G2")})
        metas = {"rf": 80.0, "acao": 10.0, "fii": 5.0, "etf": 5.0, "bdr": 0.0}
        r, m = run(b, [S.sinal("AAAA3", D0, w=90), S.sinal("BBBB3", D0, w=88)], "aporte_inteligente",
                   cfg(metas=metas, capital_inicial=20000, params=Parametros()))
        self.assertTrue(r.valido, [v.mensagem for v in r.validacoes if v.nivel == "critica"])
        self.assertGreater(m["compras"], 0)
        self.assertTrue(any(o["tipo"] == "compra_indice" for o in r.operacoes))   # FII/ETF pelos índices definidos
        self.assertEqual(m["situacao"], "calculado")

    def test_historico_insuficiente(self):
        b = S.base(fim=date(2024, 2, 29))
        _, m = run(b, [], "cdi", cfg(fim=date(2024, 2, 29), metas={"rf": 100.0}))
        self.assertIsNone(m["retorno_anualizado_twr"])
        self.assertIsNone(m["xirr"])
        self.assertIsNone(m["sharpe"])
        self.assertIsNone(m["volatilidade_anualizada"])

    def test_metricas_anuais_com_historico(self):
        b = S.base(fim=date(2025, 6, 30), ativos={"AAAA3": ("lateral", 10.0, "1", "Energia", "G1")})
        _, m = run(b, [S.sinal("AAAA3", D0)], c=cfg(fim=date(2025, 6, 30)))
        for k in ("retorno_anualizado_twr", "xirr", "sharpe", "sortino", "volatilidade_anualizada", "patrimonio_final_real"):
            self.assertIsNotNone(m[k], k)
        _, mc = run(b, [], "cdi", cfg(fim=date(2025, 6, 30), metas={"rf": 100.0}))
        self.assertAlmostEqual(mc["excesso_sobre_cdi"], 0.0, places=10)

    def test_janelas_e_calibracao(self):
        b = S.base(inicio=date(2022, 1, 3), fim=date(2024, 12, 31), aquecimento=0)
        j = {x["anos"]: x["disponivel"] for x in janelas(b)}
        self.assertEqual(j, {1: True, 3: False, 5: False, 10: False})
        cv = calibracao_validacao(b, [], por_id("cdi"), cfg(inicio=date(2022, 1, 3), metas={"rf": 100.0}))
        self.assertLess(cv["calibracao"]["metricas"]["fim"], cv["validacao"]["metricas"]["inicio"])

    def test_sensibilidade_nao_altera_oficial(self):
        c = cfg()
        antes = c.chave()
        g = grade_sensibilidade(c)
        self.assertEqual(c.chave(), antes)
        nomes = [n for n, _ in g]
        for n in ("oficial", "aporte R$ 250", "aporte R$ 1000", "mínimos -5", "mínimos +5", "custos elevados", "reinvestimento desligado"):
            self.assertIn(n, nomes)
        b = S.base(ativos=AT1)
        s = sensibilidade(b, ProvedorSinais([S.sinal("AAAA3", D0)]), por_id("werner"), c)
        self.assertEqual(len(s), len(g))

    def test_comparativo_e_relatorios(self):
        b = S.base(ativos=AT1)
        sinais = ProvedorSinais([S.sinal("AAAA3", D0)])
        ex = [rodar(b, sinais, e, cfg(metas={"rf": 80.0, "acao": 10.0, "fii": 5.0, "etf": 5.0, "bdr": 0.0}, params=Parametros()))
              for e in ESTRATEGIAS_PADRAO]
        comp = comparativo(ex)
        self.assertEqual([c["estrategia"] for c in comp], [e.id for e in ESTRATEGIAS_PADRAO])
        self.assertTrue(all(c["mesmos_aportes"] for c in comp))
        md = relatorio_markdown(comp)
        self.assertIn("aproximações teóricas", md)
        self.assertIn("não garante resultado futuro", md)
        js = relatorio_json(ex[0])
        self.assertIn('"hash_execucao"', js)


class TestAjustesRevisaoV016(unittest.TestCase):
    def test_liquidez_pela_media_dos_20_pregoes_anteriores(self):
        b = S.base(ativos=AT1, volume=20000)
        ps = S.periodo(b)
        # volume enorme no próprio dia da execução não conta (não era conhecido na abertura)
        b.barras["AAAA3"][ps[1]] = replace(b.barras["AAAA3"][ps[1]], volume=1e9)
        r, _ = run(b, [S.sinal("AAAA3", D0)])
        self.assertEqual(r.operacoes[0]["quantidade"], 20)
        # menos de 10 volumes conhecidos nos 20 pregões anteriores → não executa
        b2 = S.base(ativos=AT1, aquecimento=5)
        r2_, _ = run(b2, [S.sinal("AAAA3", D0)])
        self.assertEqual(r2_.operacoes[0]["situacao"], "nao_executada")

    def test_fracao_pelo_valor_efetivo_do_leilao(self):
        b = S.base(ativos=AT1)
        for d in b.pregoes:
            if d >= date(2024, 2, 20):
                b.barras["AAAA3"][d] = replace(b.barras["AAAA3"][d], fechamento=100.0, abertura=100.0)
        b.eventos = [Evento("AAAA3", "grupamento", date(2024, 2, 20), 1 / 10, valor_leilao_fracao=95.0, data_credito_leilao=date(2024, 3, 12))]
        r, _ = run(b, [S.sinal("AAAA3", D0)], c=cfg(fim=date(2024, 3, 29)))
        fr = [o for o in r.operacoes if o["tipo"] == "leilao_fracao"][0]
        self.assertEqual(fr["data_execucao"], date(2024, 3, 12))
        self.assertAlmostEqual(fr["valor"], 85.5, places=2)       # 0,9 × R$ 95
        self.assertFalse(any(v.codigo == "fracao_estimada" for v in r.validacoes))

    def test_look_ahead_invalida_integralmente(self):
        class Vazado(ProvedorSinais):
            def em(self, d):
                return {s.ticker: s for s in self.sinais}           # devolve até o que ainda não foi publicado
        b = S.base(ativos=AT1)
        r = executar(b, Vazado([S.sinal("AAAA3", pub=date(2024, 6, 3))]), por_id("aporte_inteligente"), cfg(params=Parametros()))
        self.assertTrue(any(v.codigo == "look_ahead" for v in r.validacoes) or r.decisoes[0]["itens"] == [])

    def test_estrategia_isolada_x_completa(self):
        b = S.base(ativos={**AT1, "BBBB3": ("constante", 10.0, "2", "Saneamento", "G2")})
        # AAAA3 tem o maior Dividend Score, mas Safety abaixo do mínimo: a isolada compra, a completa não
        sin = [S.sinal("AAAA3", D0, dv=99, sf=60), S.sinal("BBBB3", D0, dv=80)]
        r_iso, _ = run(b, sin, "dividend")
        r_comp, _ = run(b, sin, "dividend_completa", cfg(params=Parametros(base_minima_concentracao=1e12, confirma_formacao=True)))
        r_sem, _ = run(b, sin, "dividend_completa")
        self.assertEqual(r_sem.decisoes[0]["itens"], [])            # formação sem confirmação: não compra
        self.assertEqual(r_iso.decisoes[0]["itens"][0][0], "AAAA3")
        self.assertEqual(r_comp.decisoes[0]["itens"][0][0], "BBBB3")

    def test_desempate_deterministico(self):
        b = S.base(ativos={"BBBB3": ("constante", 10.0, "2", "Saneamento", "G2"), "AAAA3": ("constante", 10.0, "1", "Energia", "G1")})
        r, _ = run(b, [S.sinal("BBBB3", D0, dv=90, w=85), S.sinal("AAAA3", D0, dv=90, w=85)], "dividend")
        self.assertEqual(r.decisoes[0]["itens"][0][0], "AAAA3")    # mesmo score e mesmo Werner → ordem alfabética
        r2_, _ = run(b, [S.sinal("BBBB3", D0, dv=90, w=88), S.sinal("AAAA3", D0, dv=90, w=85)], "dividend")
        self.assertEqual(r2_.decisoes[0]["itens"][0][0], "BBBB3")  # maior Werner desempata

    def test_patrimonio_bruto_e_liquido_de_resgate(self):
        _, m = run(S.base(), [], "cdi", cfg(metas={"rf": 100.0}))
        self.assertAlmostEqual(m["patrimonio_final_liquido_resgate"], m["patrimonio_final"] - m["ir_latente_renda_fixa"], delta=0.011)
        self.assertLess(m["patrimonio_final_liquido_resgate"], m["patrimonio_final"])

    def test_compensacao_de_prejuizo_em_vendas_tributaveis(self):
        b = S.base(ativos={**AT1, "BBBB3": ("constante", 10.0, "2", "Saneamento", "G2")}, volume=1e9)
        b.listagens["AAAA3"] = replace(b.listagens["AAAA3"], fim=date(2024, 4, 15), valor_saida=8.0)    # perda
        b.listagens["BBBB3"] = replace(b.listagens["BBBB3"], fim=date(2024, 8, 15), valor_saida=13.0)   # ganho
        p = Parametros(base_minima_concentracao=1e12, ativos_maximo=2)
        sin = [S.sinal("AAAA3", D0, w=95), S.sinal("BBBB3", pub=date(2024, 4, 16), w=90)]
        r, m = run(b, sin, c=cfg(capital_inicial=60000, aporte_mensal=30000, params=p))
        vendas = [o for o in r.operacoes if o["tipo"] == "venda_deslistagem"]
        self.assertEqual(len(vendas), 2)
        self.assertEqual(vendas[0]["ir"], 0.0)
        perda = [o for o in r.operacoes if o["ticker"] == "AAAA3" and o["tipo"] == "compra"]
        custo_a = sum(o["valor"] + o["taxa"] for o in perda)
        ganho_b = vendas[1]["valor"] - sum(o["valor"] + o["taxa"] for o in r.operacoes if o["ticker"] == "BBBB3" and o["tipo"] == "compra")
        esperado = max(0.0, ganho_b - (custo_a - vendas[0]["valor"])) * 0.15
        self.assertAlmostEqual(vendas[1]["ir"], round(esperado, 2), places=1)

    def test_estrategias_completas_cadastradas(self):
        from werner_backtest.estrategias import ESTRATEGIAS_COMPLETAS
        self.assertEqual([e.id for e in ESTRATEGIAS_COMPLETAS], ["werner_completa", "dividend_completa", "stability_completa", "safety_completa", "div_estab_completa"])
        self.assertTrue(all(e.modo == "completa" for e in ESTRATEGIAS_COMPLETAS))


if __name__ == "__main__":
    unittest.main()


class TestIpcaPublicacao(unittest.TestCase):
    def test_ipca_pela_data_efetiva_de_divulgacao(self):
        b = S.base()
        b.ipca_publicacao = {(2024, m): date(2024, m + 1, 9) for m in range(1, 12)}
        b.ipca_publicacao[(2023, 12)] = date(2024, 1, 10)
        r, _ = run(b, [], "cdi", cfg(corrigir_ipca=True, metas={"rf": 100.0}, pregao_do_aporte=10))
        v = [x for _, x in r.fluxos]
        self.assertEqual(v[0], 500.0)                       # jan (10º pregão, 12/01): IPCA de jan ainda não divulgado
        self.assertEqual(v[1], round(500 * 1.004, 2))      # fev (10º pregão, 13/02): IPCA de jan divulgado em 09/02


class TestFormacaoD082(unittest.TestCase):
    def test_uso_da_flexibilizacao_registrado_e_prioridade_a_emissor_novo(self):
        b = S.base(ativos={**AT1, "BBBB3": ("constante", 10.0, "2", "Saneamento", "G2")})
        sin = [S.sinal("AAAA3", D0, dv=95), S.sinal("BBBB3", D0, dv=90)]
        metas = {"rf": 80.0, "acao": 10.0, "fii": 5.0, "etf": 5.0, "bdr": 0.0}
        r, m = run(b, sin, "dividend_completa", cfg(metas=metas, params=Parametros(confirma_formacao=True)))
        self.assertGreater(m["usos_flexibilizacao_formacao"], 0)
        compras = [x["itens"][0][0] for x in r.decisoes if x["itens"]]
        self.assertEqual(compras[:2], ["AAAA3", "BBBB3"])       # 2º mês: emissor novo antes de concentrar mais
        self.assertIn("D-082", relatorio_markdown(comparativo([{"resultado": r, "metricas": m}])))

    def test_sensibilidade_do_limite_de_formacao(self):
        nomes = [n for n, _ in grade_sensibilidade(Configuracao(inicio=D0, fim=D1))]
        self.assertIn("limite de formação R$ 5000", nomes)
        self.assertIn("limite de formação R$ 20000", nomes)


class TestD084(unittest.TestCase):
    def test_carteira_do_zero_compra_acoes_com_80_10_5_5(self):
        b = S.base(ativos={**AT1, "BBBB3": ("constante", 10.0, "2", "Saneamento", "G2"), "CCCC3": ("constante", 30.0, "3", "Bancos", "G3")})
        sin = [S.sinal("AAAA3", D0, dv=95), S.sinal("BBBB3", D0, dv=90), S.sinal("CCCC3", D0, dv=85)]
        r, m = run(b, sin, "aporte_inteligente", Configuracao(inicio=D0, fim=D1))
        self.assertEqual(m["decisoes_sem_compra"], 0)
        self.assertEqual(len({t for x in r.decisoes for t, _ in x["itens"]}), 3)    # diversifica entre emissores
        self.assertLess(m["desvio_medio_metas_pp"], 5)
