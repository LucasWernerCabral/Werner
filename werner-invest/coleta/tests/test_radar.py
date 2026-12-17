"""Testes do Radar com séries SINTÉTICAS (só para teste)."""
import math
import os
import sys
import unittest
from datetime import date, timedelta
from decimal import Decimal

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from werner_coleta.radar import Contexto, Cotacao, DadosAtivo, ProventoPublico, avaliar, drawdown_maximo, executar_radar  # noqa: E402

PARAMS = {"defasagem_max_pregoes": 3,
          "dividendos": {"anos_com_pagamento": 4, "janela_anos": 5, "dy_minimo_pct": 3, "payout_ref_min_pct": 25, "payout_ref_max_pct": 90,
                         "anos_lucro_positivo": 4, "liquidez_min_rs": 5000000, "historico_min_anos": 5},
          "baixa_volatilidade": {"vol_1a_max_pct": 25, "drawdown_3a_max_pct": 35, "volume_3m_min_rs": 5000000, "historico_min_anos": 3, "frequencia_min_pct": 95},
          "extraordinario": {"multiplo_mediana": 2.5}, "risco": {"queda_lucro_pct": 50, "payout_insustentavel_pct": 100}}
REF = date(2026, 12, 16)
FONTES_OK = {"b3_cotahist": "aprovada", "b3_proventos": "aprovada"}


def pregoes(anos=6):
    d, out = REF - timedelta(days=int(anos * 365.25)), []
    while d <= REF:
        if d.weekday() < 5:
            out.append(d)
        d += timedelta(days=1)
    return out


PREG = pregoes()


def serie(amplitude=0.006, volume=10_000_000, ate=REF):
    # oscilação determinística: vol anual ≈ amplitude × √252 × 100
    return [Cotacao(d, Decimal(str(round(20 * math.exp(amplitude * (1 if i % 2 else -1) / 2 + 0.00005 * i), 4))), None, Decimal(volume))
            for i, d in enumerate(PREG) if d <= ate]


def ativo(**kw):
    base = dict(ticker="BBAS3", tipo_ativo="acao", setor="Energia Elétrica", cotacoes=serie(),
                proventos=[ProventoPublico(date(ano, m, 10), Decimal("0.40")) for ano in range(2020, 2027) for m in (3, 9)],
                lucros={ano: Decimal(1000) for ano in range(2021, 2026)}, patrimonio_liquido=Decimal(5000))
    base.update(kw)
    return DadosAtivo(**base)


def ctx(fontes=FONTES_OK):
    return Contexto(REF, PREG, PARAMS, fontes)


class TestRadar(unittest.TestCase):
    def test_ativo_estavel_pagador_entra_no_grupo_principal(self):
        r = avaliar(ativo(), ctx())
        self.assertEqual(r["situacao"], "elegivel", r["motivos"])
        self.assertEqual(r["grupos"], ["baixa_volatilidade", "dividendos", "dividendos_estabilidade"])
        self.assertLess(r["indicadores"]["volatilidade_1a_pct"], 25)
        self.assertGreaterEqual(r["indicadores"]["dy_12m_pct"], 3)
        self.assertTrue(all(c["fonte"] and c["data"] == "2026-12-16" for c in r["criterios"]))

    def test_volatil_e_sem_liquidez(self):
        r = avaliar(ativo(cotacoes=serie(amplitude=0.05, volume=1_000_000)), ctx())
        self.assertNotIn("baixa_volatilidade", r["grupos"])
        self.assertTrue(any("Volatilidade" in m for m in r["motivos"]))
        self.assertNotIn("dividendos", r["grupos"])  # liquidez < R$ 5 mi

    def test_ausencia_de_dado_nao_vira_zero(self):
        r = avaliar(ativo(proventos=[], lucros={}), ctx({"b3_cotahist": "aprovada"}))
        self.assertIsNone(r["indicadores"]["dy_12m_pct"])
        self.assertEqual(r["grupos"], ["baixa_volatilidade"])  # dividendos sem dado: não classifica, não zera
        self.assertTrue(any(m.startswith("Sem dado: Dividend yield") for m in r["motivos"]))
        # volátil e sem dados financeiros: vai para monitoramento
        r3 = avaliar(ativo(proventos=[], lucros={}, cotacoes=serie(amplitude=0.05)), ctx({"b3_cotahist": "aprovada"}))
        self.assertEqual(r3["situacao"], "elegivel")  # critério de volatilidade falhou com dado: não é falta de dado
        # fonte aprovada sem cobertura comprovada do ativo: ainda não é "não pagou" (revisão v0.10.0)
        r4 = avaliar(ativo(proventos=[]), ctx())
        self.assertIsNone(r4["indicadores"]["dy_12m_pct"])
        # com cobertura comprovada do ativo e do período, "sem registro" = não pagou
        r2 = avaliar(ativo(proventos=[], cobertura_proventos=[(date(2015, 1, 1), REF)]), ctx())
        self.assertEqual(r2["indicadores"]["dy_12m_pct"], 0.0)
        self.assertNotIn("dividendos", r2["grupos"])
        self.assertFalse(next(c for c in r2["criterios"] if c["criterio"].startswith("Dividend yield"))["sem_dado"])

    def test_extraordinario_nao_infla_consistencia(self):
        provs = [ProventoPublico(date(2026, 5, 10), Decimal("0.30")), ProventoPublico(date(2026, 6, 10), Decimal("0.30")),
                 ProventoPublico(date(2025, 5, 10), Decimal("0.30")), ProventoPublico(date(2024, 5, 10), Decimal("0.30")),
                 ProventoPublico(date(2023, 5, 10), Decimal("5.00"))]
        r = avaliar(ativo(proventos=provs), ctx())
        self.assertEqual(r["indicadores"]["anos_com_proventos_5a"], 2)  # janela 2021–2025; 2023 só teve extraordinário
        self.assertTrue(any("possível extraordinário" in s for s in r["sinais"]))  # 2,5x só sinaliza

    def test_extraordinario_suspeito_nao_decide_sozinho(self):
        # 4 anos com pagamento só se contar um provento grande sem classificação: critério fica sem decisão
        provs = [ProventoPublico(date(a, 5, 10), Decimal("0.30")) for a in (2022, 2024, 2025)] + [ProventoPublico(date(2026, 5, 10), Decimal("0.30")),
                 ProventoPublico(date(2023, 5, 10), Decimal("5.00"))]
        r = avaliar(ativo(proventos=provs), ctx())
        c = next(c for c in r["criterios"] if c["criterio"].startswith("Anos com proventos"))
        self.assertTrue(c["sem_dado"])
        # classificado na fonte como NÃO extraordinário: conta normalmente
        provs[-1] = ProventoPublico(date(2023, 5, 10), Decimal("5.00"), extraordinario=False)
        c2 = next(c for c in avaliar(ativo(proventos=provs), ctx())["criterios"] if c["criterio"].startswith("Anos com proventos"))
        self.assertTrue(c2["atendido"])
        # documentado como extraordinário: fora da consistência
        provs[-1] = ProventoPublico(date(2023, 5, 10), Decimal("5.00"), extraordinario=True)
        c3 = next(c for c in avaliar(ativo(proventos=provs), ctx())["criterios"] if c["criterio"].startswith("Anos com proventos"))
        self.assertTrue(c3["sem_dado"])  # 3 anos, sem cobertura comprovada: indeterminado

    def test_desatualizado_suspenso_rj_e_outras_classes(self):
        r = avaliar(ativo(cotacoes=serie(ate=REF - timedelta(days=10))), ctx())
        self.assertEqual(r["situacao"], "monitoramento")
        self.assertTrue(any("desatualizada" in m for m in r["motivos"]))
        self.assertEqual(avaliar(ativo(suspensa=True), ctx())["situacao"], "inelegivel")
        rj = avaliar(ativo(situacao_emissor="EM RECUPERAÇÃO JUDICIAL OU EQUIVALENTE"), ctx())
        self.assertNotIn("dividendos_estabilidade", rj["grupos"])
        self.assertEqual(avaliar(ativo(tipo_ativo="fii", ticker="HGLG11"), ctx())["situacao"], "metodologia_pendente")
        self.assertEqual(avaliar(ativo(), ctx({"b3_cotahist": "em_avaliacao"}))["situacao"], "monitoramento")

    def test_historico_curto(self):
        curta = [c for c in serie() if c.data > REF - timedelta(days=400)]
        r = avaliar(ativo(cotacoes=curta), ctx())
        self.assertEqual(r["situacao"], "monitoramento")
        self.assertTrue(any("Histórico insuficiente" in m for m in r["motivos"]))

    def test_drawdown_e_execucao(self):
        self.assertAlmostEqual(drawdown_maximo([10, 12, 6, 9, 13]), 50.0)
        res = executar_radar([ativo(), ativo(ticker="XPTO3", cotacoes=serie(amplitude=0.05))], ctx())
        self.assertEqual(res["status"], "valido")
        self.assertEqual(res["universo"], 2)


if __name__ == "__main__":
    unittest.main()
