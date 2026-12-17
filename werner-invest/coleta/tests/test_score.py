"""Testes do Werner Score com dados SINTÉTICOS (só para teste). Os parâmetros vêm da própria migração 0015."""
import json
import math
import os
import re
import sys
import unittest
from datetime import date, timedelta
from decimal import Decimal

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from werner_coleta.radar import Contexto, Cotacao, ProventoPublico  # noqa: E402
from werner_coleta.score import DadosScore, executar_score, mapear_contas, nota, periodo_esperado  # noqa: E402

RAIZ = os.path.join(os.path.dirname(__file__), "..", "..")
with open(os.path.join(RAIZ, "supabase", "migrations", "0017_compatibilidade.sql"), encoding="utf-8") as f:
    SQL = f.read()
PARAMS = json.loads(re.search(r"values \('score-v2.1', '(\{.*?\n\})'", SQL, re.S).group(1))
REF = date(2026, 12, 16)
FONTES_OK = {"b3_cotahist": "aprovada", "cvm_dfp": "aprovada"}
PREG = [REF - timedelta(days=i) for i in range(int(6 * 365.25), -1, -1) if (REF - timedelta(days=i)).weekday() < 5]


def serie(amplitude=0.006, volume=10_000_000):
    return [Cotacao(d, Decimal(str(round(20 * math.exp(amplitude * (1 if i % 2 else -1) / 2 + 0.00005 * i), 4))), None, Decimal(volume))
            for i, d in enumerate(PREG)]


def contas(ano, lucro=1000, pl=5000):
    m = Decimal(1_000_000)
    return {"receita": 10000 * m, "ebit": 2000 * m, "despesa_financeira": -300 * m, "lucro": Decimal(lucro) * m, "pl": Decimal(pl) * m,
            "caixa": 1000 * m, "divida": 3000 * m, "fco": 1800 * m, "fci": -1500 * m, "capex": 800 * m, "depreciacao": 500 * m}


def empresa(**kw):
    base = dict(ticker="TAEE3", tipo_ativo="acao", setor="Energia Elétrica", categoria_contabil="nao_financeira", cotacoes=serie(),
                proventos=[ProventoPublico(date(a, m, 10), Decimal("0.60")) for a in range(2020, 2027) for m in (3, 9)],
                cobertura_proventos=[(date(2019, 1, 1), REF)],
                contas={a: contas(a) for a in range(2021, 2026)}, ultimo_exercicio=date(2025, 12, 31), ultimo_periodo=date(2026, 9, 30),
                acoes_circulacao=Decimal(1_000_000_000), acoes_on=Decimal(600_000_000), acoes_pn=Decimal(400_000_000),
                precos_classes={"ON": Decimal("21.5"), "PN": Decimal("20")}, segmento_governanca="novo_mercado", free_float_pct=Decimal(55))
    base.update(kw)
    return DadosScore(**base)


def ctx(fontes=FONTES_OK):
    return Contexto(REF, PREG, PARAMS, fontes)


def um(a, fontes=FONTES_OK):
    return executar_score([a], ctx(fontes))["resultados"][0]


class TestScore(unittest.TestCase):
    def test_pesos_originais_e_composicao(self):
        self.assertEqual(PARAMS["pesos"], {"estabilidade": 25, "dividendos": 20, "saude_financeira": 15, "lucros": 15, "caixa": 10,
                                           "valuation": 5, "governanca": 5, "setor": 5})
        for crit, comp in PARAMS["composicao"].items():
            for cat, pesos in comp.items():
                self.assertEqual(sum(pesos.values()), 100, (crit, cat))
                for nome in pesos:
                    self.assertIn(nome, PARAMS["indicadores"])

    def test_faixas(self):
        self.assertEqual(nota("vol_1a_pct", 14, PARAMS), 100)
        self.assertEqual(nota("vol_1a_pct", 26, PARAMS), 50)
        self.assertEqual(nota("vol_1a_pct", 99, PARAMS), 0)
        self.assertEqual(nota("preco_lucro", -5, PARAMS), 0)  # prejuízo não é "barato"
        self.assertEqual(nota("segmento_governanca", "nivel_2", PARAMS), 85)
        self.assertIsNone(nota("free_float_pct", None, PARAMS))  # ausência ≠ zero

    def test_empresa_completa_definitiva_sem_redistribuir(self):
        r = um(empresa())
        self.assertEqual(r["situacao"], "definitivo", r["motivos"])
        self.assertTrue(r["elegivel_ranking"])
        # setor com uma empresa: critério setorial sem dado (5 pontos) — não é redistribuído
        self.assertEqual(r["componentes"]["setor"]["cobertura_pct"], 0)
        self.assertEqual(r["cobertura"], 91.25)  # setor (5) e beta sem Ibovespa (15% de 25 = 3,75) sem dado
        self.assertAlmostEqual(r["pontuacao_maxima_possivel"], r["score"] + 100 - r["cobertura"], places=1)
        self.assertGreaterEqual(r["score"], 60)
        self.assertIn(r["classificacao"], ("excelente", "alta", "moderada", "atencao"))

    def test_sem_fonte_aprovada_fica_provisorio(self):
        r = um(empresa(), {"b3_cotahist": "aprovada"})
        self.assertEqual(r["situacao"], "provisorio")
        self.assertTrue(any("não aprovada" in m for m in r["motivos"]))

    def test_essencial_ausente_e_cobertura(self):
        sem_saude = {a: {**contas(a), "depreciacao": None, "despesa_financeira": None} for a in range(2021, 2026)}
        r = um(empresa(contas=sem_saude))
        self.assertEqual(r["situacao"], "provisorio")
        self.assertTrue(any("saude financeira" in m for m in r["motivos"]))
        r2 = um(empresa(contas={}, ultimo_exercicio=None))  # sem DFP: cobertura < 50% → não calculado
        self.assertEqual(r2["situacao"], "nao_calculado")
        self.assertIsNone(r2["score"])

    def test_impedimentos_teto_e_fora_do_ranking(self):
        cs = {a: contas(a) for a in range(2021, 2026)}
        cs[2025] = contas(2025, pl=-100)
        r = um(empresa(contas=cs))
        self.assertIn("Patrimônio líquido negativo.", r["impedimentos"])
        self.assertIn(r["classificacao_matematica"], ("excelente", "alta"))  # matemática preservada
        self.assertEqual(r["classificacao"], "atencao")
        self.assertFalse(r["elegivel_ranking"])
        self.assertFalse(any(sc["elegivel_ranking"] for sc in r["subscores"].values()))
        rj = um(empresa(situacao_emissor="EM RECUPERAÇÃO JUDICIAL OU EQUIVALENTE"))
        self.assertEqual(rj["classificacao"], "incompativel")
        self.assertEqual(um(empresa(situacao_emissor="EM LIQUIDAÇÃO EXTRAJUDICIAL"))["classificacao"], "incompativel")
        self.assertEqual(um(empresa(suspensa=True))["classificacao"], "inelegivel")

    def test_cobertura_minima_dentro_do_essencial(self):
        # só ~1 ano de cotações: só a vol 1a (35% do critério) → estabilidade abaixo de 70% → provisório
        r = um(empresa(cotacoes=serie()[-260:]))
        self.assertLess(r["componentes"]["estabilidade"]["cobertura_pct"], 70)
        self.assertEqual(r["situacao"], "provisorio")
        self.assertTrue(any("mínimo 70%" in m for m in r["motivos"]))

    def test_dy_alto_nao_ganha_mais(self):
        self.assertEqual(nota("dy_recorrente_12m_pct", 8, PARAMS), 100)
        self.assertEqual(nota("dy_recorrente_12m_pct", 4, PARAMS), 100)
        self.assertEqual(nota("dy_recorrente_12m_pct", 15, PARAMS), 70)
        self.assertEqual(nota("dy_recorrente_12m_pct", 1, PARAMS), 10)

    def test_ultimo_periodo_esperado(self):
        prazos = PARAMS["prazos_publicacao"]
        self.assertEqual(periodo_esperado(date(2026, 12, 16), prazos), date(2026, 9, 30))
        self.assertEqual(periodo_esperado(date(2026, 3, 31), prazos), date(2025, 12, 31))
        self.assertEqual(periodo_esperado(date(2026, 3, 30), prazos), date(2025, 9, 30))
        r = um(empresa(ultimo_periodo=date(2026, 6, 30)))
        self.assertEqual(r["situacao"], "provisorio")
        # prorrogação do ITR de 30/09 até 20/12: o esperado volta a ser 30/06 → definitivo
        self.assertEqual(periodo_esperado(date(2026, 12, 16), prazos, {date(2026, 9, 30): date(2026, 12, 20)}), date(2026, 6, 30))
        self.assertEqual(um(empresa(ultimo_periodo=date(2026, 6, 30), prazos_especiais={date(2026, 9, 30): date(2026, 12, 20)}))["situacao"], "definitivo")
        # dispensa do período
        self.assertEqual(periodo_esperado(date(2026, 12, 16), prazos, {date(2026, 9, 30): None}), date(2026, 6, 30))

    def test_dividend_exige_saude_financeira(self):
        self.assertIn("saude_financeira", PARAMS["subscores"]["dividend"]["essenciais"])
        sem_saude = {a: {**contas(a), "depreciacao": None, "despesa_financeira": None} for a in range(2021, 2026)}
        d = um(empresa(contas=sem_saude))["subscores"]["dividend"]
        self.assertEqual(d["situacao"], "provisorio")

    def test_valor_de_mercado_por_classe_e_fcl(self):
        r = um(empresa())
        self.assertEqual(r["indicadores"]["valor_mercado_metodo"], "por_classe")
        self.assertEqual(r["indicadores"]["preco_lucro"], round((600e6 * 21.5 + 400e6 * 20) / 1000e6, 2))
        self.assertEqual(r["indicadores"]["margem_fcl_pct"], 10.0)  # (1800 − 800) / 10000, não o FCI inteiro
        r2 = um(empresa(precos_classes={"ON": Decimal("21.5")}))
        self.assertEqual(r2["indicadores"]["valor_mercado_metodo"], "estimado")
        self.assertTrue(any("ESTIMADO" in m for m in r2["motivos"]))

    def test_subscores(self):
        r = um(empresa())
        self.assertEqual(set(r["subscores"]), {"dividend", "stability", "safety"})
        d = r["subscores"]["dividend"]
        self.assertEqual([c["componente"] for c in d["componentes"]], ["dividendos", "lucros", "caixa", "saude_financeira"])
        self.assertEqual(d["situacao"], "definitivo")
        st = r["subscores"]["stability"]
        self.assertEqual(st["cobertura"], 80.0)  # beta (10) sem Ibovespa e setor (10) sem pares: não redistribuídos
        # pouco negociado: não é "estável" só porque o preço não mexe
        pouco = um(empresa(cotacoes=serie(volume=100_000)))["subscores"]["stability"]
        self.assertFalse(pouco["elegivel_ranking"])
        self.assertTrue(any("liquidez" in m for m in pouco["motivos"]))

    def test_banco_sem_divida_ebitda(self):
        r = um(empresa(ticker="BBAS3", setor="Bancos", categoria_contabil="banco", regulatorios={"basileia_pct": Decimal("15.5")}))
        nomes = [i["indicador"] for i in r["componentes"]["saude_financeira"]["indicadores"]]
        self.assertEqual(nomes, ["basileia_pct", "inadimplencia_90d_pct"])
        self.assertEqual(r["componentes"]["saude_financeira"]["cobertura_pct"], 60.0)
        # banco sem categoria informada: não aplica critérios de não financeira
        r2 = um(empresa(ticker="ITUB4", setor="Bancos", categoria_contabil=None))
        self.assertIsNone(r2["categoria_contabil"])
        self.assertEqual(r2["componentes"]["saude_financeira"]["cobertura_pct"], 0)

    def test_divergencia_e_outras_classes(self):
        self.assertEqual(um(empresa(qualidade_divergente=True))["situacao"], "em_conferencia")
        self.assertEqual(um(empresa(ticker="HGLG11", tipo_ativo="fii"))["situacao"], "nao_calculado")

    def test_proventos_sem_cobertura_nao_viram_zero(self):
        r = um(empresa(proventos=[], cobertura_proventos=[]))
        self.assertIsNone(r["indicadores"]["dy_recorrente_12m_pct"])
        self.assertEqual(r["componentes"]["dividendos"]["cobertura_pct"], 0)
        r2 = um(empresa(proventos=[]))  # com cobertura comprovada: não pagou = 0
        self.assertEqual(r2["indicadores"]["dy_recorrente_12m_pct"], 0.0)

    def test_setor_objetivo(self):
        res = executar_score([empresa(ticker=t) for t in ("TAEE3", "TAEE4", "CMIG4")], ctx())["resultados"]
        self.assertTrue(all(r["componentes"]["setor"]["cobertura_pct"] == 100 for r in res))

    def test_mapear_contas_cvm(self):
        linhas = [("3.01", "Receita", Decimal(100)), ("3.05", "EBIT", Decimal(30)), ("3.06.02", "Despesas Financeiras", Decimal(-5)),
                  ("3.11", "Lucro/Prejuízo Consolidado do Período", Decimal(20)), ("2.03", "Patrimônio Líquido Consolidado", Decimal(200)),
                  ("1.01.01", "Caixa", Decimal(10)), ("1.01.02", "Aplicações", Decimal(5)), ("2.01.04", "Empréstimos", Decimal(30)),
                  ("6.01", "Caixa Líquido Operacional", Decimal(25)), ("6.01.01.02", "Depreciação e amortização", Decimal(7))]
        c = mapear_contas(linhas)
        self.assertEqual((c["caixa"], c["depreciacao"], c["lucro"], c["pl"]), (Decimal(15), Decimal(7), Decimal(20), Decimal(200)))
        self.assertEqual(c["divida"], Decimal(30))  # só a conta presente (2.02.01 ausente no plano da empresa)
        self.assertIsNone(c["fci"])
        banco = mapear_contas([("2.08", "Patrimônio Líquido Consolidado", Decimal(900)), ("3.09", "Lucro ou Prejuízo Líquido Consolidado do Período", Decimal(80))])
        self.assertEqual((banco["pl"], banco["lucro"]), (Decimal(900), Decimal(80)))


if __name__ == "__main__":
    unittest.main()
