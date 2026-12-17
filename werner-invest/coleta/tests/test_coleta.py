"""Testes da coleta com amostras SINTÉTICAS (só para teste; nunca usadas como dado real).
Rodar: cd coleta && python -m unittest discover -s tests
"""
import io
import json
import logging
import os
import sys
import unittest
import zipfile
from datetime import date
from decimal import Decimal

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from werner_coleta import ajustes, banco  # noqa: E402
from werner_coleta.base import DadoInvalido, FiltroSegredos, decimal_ou_none, hash_conteudo, sem_segredos  # noqa: E402
from werner_coleta.fontes import b3_cotahist, bcb_sgs, cvm, ibge_sidra  # noqa: E402
from werner_coleta.qualidade import desatualizado  # noqa: E402

HOJE = date(2026, 12, 17)


def linha_cotahist(data="20261216", bdi="02", ticker="BBAS3", tpmerc="010", especie="ON      NM", abe=2000, mx=2100, mn=1950, ult=2050,
                   neg=1234, qtd=1000000, vol=2050000000, fatcot=1, isin="BRBBASACNOR3"):
    l = [" "] * 245
    def put(ini, fim, txt, num=False):
        largura = fim - ini + 1
        txt = str(txt).rjust(largura, "0") if num else str(txt).ljust(largura)
        l[ini - 1:fim] = list(txt[:largura])
    put(1, 2, "01"); put(3, 10, data); put(11, 12, bdi); put(13, 24, ticker); put(25, 27, tpmerc); put(28, 39, "SINTETICO")
    put(40, 49, especie); put(57, 69, abe, True); put(70, 82, mx, True); put(83, 95, mn, True); put(96, 108, ult, True)
    put(109, 121, ult, True); put(148, 152, neg, True); put(153, 170, qtd, True); put(171, 188, vol, True)
    put(211, 217, fatcot, True); put(231, 242, isin)
    return "".join(l)


class TestBase(unittest.TestCase):
    def test_ausencia_nao_e_zero(self):
        self.assertIsNone(decimal_ou_none("..."))
        self.assertIsNone(decimal_ou_none("-"))
        self.assertEqual(decimal_ou_none("1.234,56"), Decimal("1234.56"))
        self.assertEqual(decimal_ou_none("0.33"), Decimal("0.33"))
        with self.assertRaises(DadoInvalido):
            decimal_ou_none("abc")

    def test_hash_ignora_controle(self):
        a = {"ticker": "BBAS3", "valor": Decimal("1.5"), "coletado_em": "x"}
        b = {"ticker": "BBAS3", "valor": Decimal("1.5"), "coletado_em": "y"}
        self.assertEqual(hash_conteudo(a), hash_conteudo(b))
        self.assertNotEqual(hash_conteudo(a), hash_conteudo({**a, "valor": Decimal("1.6")}))

    def test_log_sem_segredos(self):
        self.assertEqual(sem_segredos("postgresql://coletor_mercado:SENHA123@db.exemplo:5432/postgres"),
                         "postgresql://coletor_mercado:***@db.exemplo:5432/postgres")
        os.environ["WERNER_COLETOR_DB_URL"] = "segredo-total"
        try:
            reg = logging.LogRecord("x", logging.INFO, "", 0, "url=%s", ("segredo-total",), None)
            FiltroSegredos().filter(reg)
            self.assertNotIn("segredo-total", reg.getMessage())
        finally:
            del os.environ["WERNER_COLETOR_DB_URL"]

    def test_desatualizado(self):
        self.assertFalse(desatualizado(date(2026, 12, 15), HOJE))
        self.assertTrue(desatualizado(date(2026, 12, 9), HOJE))
        self.assertTrue(desatualizado(None, HOJE))


class TestFontes(unittest.TestCase):
    def test_sgs(self):
        txt = json.dumps([{"data": "01/12/2026", "valor": "0.050788"}, {"data": "02/12/2026", "valor": ""}, {"data": "03/12/2026", "valor": "5.0"}])
        lote = bcb_sgs.ler(txt, "cdi_diario")
        self.assertEqual(lote.lidos, 3)
        self.assertEqual(len(lote.registros), 1)  # vazio ignorado; 5% ao dia recusado por escala
        self.assertEqual(lote.registros[0]["valor"], Decimal("0.050788"))
        self.assertEqual(len(lote.rejeitados), 2)
        self.assertEqual(len(bcb_sgs.janelas_anuais(date(2016, 1, 1), HOJE)), 11)

    def test_sidra_localiza_mes_pelo_cabecalho(self):
        txt = json.dumps([
            {"NC": "Nível Territorial (Código)", "V": "Valor", "D1C": "Brasil (Código)", "D1N": "Brasil", "D2C": "Variável (Código)", "D2N": "Variável", "D3C": "Mês (Código)", "D3N": "Mês"},
            {"V": "0.16", "D1C": "1", "D2C": "63", "D3C": "202601", "D3N": "janeiro 2026"},
            {"V": "...", "D1C": "1", "D2C": "63", "D3C": "202602", "D3N": "fevereiro 2026"},
        ])
        lote = ibge_sidra.ler(txt)
        self.assertEqual([(r["data"], r["valor"]) for r in lote.registros], [(date(2026, 1, 1), Decimal("0.16"))])
        self.assertEqual(lote.registros[0]["fonte_id"], "ibge_sidra")
        with self.assertRaises(DadoInvalido):
            ibge_sidra.ler(json.dumps([{"V": "Valor"}]))

    def test_cotahist(self):
        linhas = ["00COTAHIST.2026BOVESPA 20261216" + " " * 214, linha_cotahist(), linha_cotahist(ticker="BBAS3F", bdi="96"),
                  linha_cotahist(ticker="TAEE11", especie="UNT N2", ult=3500, abe=3400, mx=3600, mn=3300, isin="BRTAEECDAM10"),
                  linha_cotahist(ticker="XPTO3", mx=1900, mn=1950, ult=2050), linha_cotahist(ticker="LOTE3", fatcot=1000, abe=500000, mx=510000, mn=490000, ult=505000),
                  "99COTAHIST.2026" + " " * 230]
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("COTAHIST_A2026.TXT", "\r\n".join(linhas).encode("latin-1"))
        lote = b3_cotahist.ler(buf.getvalue(), HOJE)
        por = {r["ticker"]: r for r in lote.registros}
        self.assertEqual(set(por), {"BBAS3", "TAEE11", "LOTE3"})  # fracionário fora; XPTO3 incoerente rejeitado
        self.assertEqual(por["BBAS3"]["fechamento"], Decimal("20.5"))
        self.assertEqual(por["BBAS3"]["volume_financeiro"], Decimal("20500000"))
        self.assertEqual(por["LOTE3"]["fechamento"], Decimal("5.05"))  # FATCOT 1000
        self.assertEqual(len(lote.rejeitados), 1)
        self.assertEqual(b3_cotahist.especie_e_isin(buf.getvalue())["TAEE11"][0], "UNT N2")

    def test_cvm_documento_com_versoes(self):
        indice = "CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;DT_RECEB\n00.000.000/0001-91;2025-12-31;1;SINTETICA;1;2026-03-20\n00.000.000/0001-91;2025-12-31;2;SINTETICA;1;2026-06-10\n"
        dre = ("CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;GRUPO_DFP;MOEDA;ESCALA_MOEDA;ORDEM_EXERC;DT_INI_EXERC;DT_FIM_EXERC;CD_CONTA;DS_CONTA;VL_CONTA;ST_CONTA_FIXA\n"
               "00.000.000/0001-91;2025-12-31;1;S;1;DRE;REAL;MIL;ÚLTIMO;2025-01-01;2025-12-31;3.11;Lucro Líquido;1000.00;S\n"
               "00.000.000/0001-91;2025-12-31;2;S;1;DRE;REAL;MIL;ÚLTIMO;2025-01-01;2025-12-31;3.11;Lucro Líquido;900.00;S\n"
               "00.000.000/0001-91;2025-12-31;2;S;1;DRE;REAL;MIL;ÚLTIMO;2025-01-01;2025-12-31;3.99;Conta sem valor;;N\n")
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("dfp_cia_aberta_2025.csv", indice.encode("latin-1"))
            z.writestr("dfp_cia_aberta_DRE_con_2025.csv", dre.encode("latin-1"))
        lote = cvm.ler_documento_zip(buf.getvalue(), "DFP")
        regs = sorted(lote.registros, key=lambda r: (r["versao_documento"], r["conta"]))
        self.assertEqual([(r["versao_documento"], r["valor"], str(r["data_publicacao"])) for r in regs],
                         [(1, Decimal("1000.00"), "2026-03-20"), (2, Decimal("900.00"), "2026-06-10"), (2, None, "2026-06-10")])
        self.assertEqual(regs[2]["status_qualidade"], "incompleto")
        self.assertTrue(all(r["consolidado"] and r["cnpj"] == "00000000000191" for r in regs))

    def test_cvm_composicao_capital(self):
        indice = "CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;CD_CVM;DT_RECEB\n00.000.000/0001-91;2025-12-31;1;SINTETICA;1;2026-03-20\n"
        cap = ("CNPJ_CIA;DT_REFER;VERSAO;DENOM_CIA;QT_ACAO_ORDIN_CAP_INTEGR;QT_ACAO_PREF_CAP_INTEGR;QT_ACAO_TOTAL_CAP_INTEGR;"
               "QT_ACAO_ORDIN_TESOURO;QT_ACAO_PREF_TESOURO;QT_ACAO_TOTAL_TESOURO\n"
               "00.000.000/0001-91;2025-12-31;1;S;600;400;1000;0;10;10\n"
               "00.000.000/0001-91;2025-12-31;1;S;600;400;999;0;0;0\n")
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("dfp_cia_aberta_2025.csv", indice.encode("latin-1"))
            z.writestr("dfp_cia_aberta_composicao_capital_2025.csv", cap.encode("latin-1"))
        lote = cvm.ler_composicao_capital_zip(buf.getvalue(), "DFP")
        self.assertEqual([(r["acoes_total"], r["tesouraria_total"], str(r["data_publicacao"])) for r in lote.registros], [(Decimal(1000), Decimal(10), "2026-03-20")])
        self.assertEqual(len(lote.rejeitados), 1)  # ON + PN diferente do total


class TestAjustes(unittest.TestCase):
    def test_desdobramento_e_proventos_sem_contar_duas_vezes(self):
        cot = [(date(2026, 1, 5), Decimal(20)), (date(2026, 1, 6), Decimal(10)), (date(2026, 1, 7), Decimal("9.5"))]
        s = ajustes.series_ajustadas(cot, [ajustes.Evento(date(2026, 1, 6), Decimal(1), Decimal(2))], [ajustes.Provento(date(2026, 1, 7), Decimal("0.5"))])
        self.assertEqual([x["fechamento_ajustado"] for x in s], [Decimal("10.000000"), Decimal("10.000000"), Decimal("9.500000")])
        # dia 6: 10/(20×1/2) = 1; dia 7: (9,5 + 0,5)/10 = 1 → índice 1 (o provento compensa a queda)
        self.assertEqual([x["indice_retorno_total"] for x in s], [Decimal(1)] * 3)
        with self.assertRaises(ValueError):
            ajustes.series_ajustadas(cot, [ajustes.Evento(date(2026, 1, 10), Decimal(1), Decimal(2))], [])


class TestBanco(unittest.TestCase):
    def test_upsert_idempotente_e_restrito(self):
        sql = banco.montar_upsert("mercado_cotacoes", ["ticker", "data", "fechamento", "hash_conteudo"], ("ticker", "data"))
        self.assertIn("on conflict (ticker, data)", sql)
        self.assertIn("hash_conteudo is distinct from excluded.hash_conteudo", sql)
        self.assertIn("versao_registro = public.mercado_cotacoes.versao_registro + 1", sql)
        with self.assertRaises(ValueError):
            banco.montar_upsert("carteiras", ["id"], ("id",))
        with self.assertRaises(ValueError):
            banco.montar_upsert("mercado_cotacoes", ["ticker; drop"], ("ticker",))

    def test_gravar_sem_banco_exige_variavel(self):
        os.environ.pop("WERNER_COLETOR_DB_URL", None)
        with self.assertRaises(RuntimeError):
            banco.conectar()


if __name__ == "__main__":
    unittest.main()
