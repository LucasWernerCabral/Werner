"""Paridade Python × TypeScript: os casos-ouro em tests/paridade/*.json são conferidos pelos dois motores
(src/lib/paridade.test.ts no app). Dados SINTÉTICOS, só para teste."""
import glob
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from werner_backtest.selecao import Ativo, Candidato, Entrada, Parametros, selecionar  # noqa: E402

DIR = os.path.join(os.path.dirname(__file__), "paridade")


def rodar(c: dict):
    p = Parametros(**c["params"])
    mercado = {m["ticker"]: Ativo(ticker=m["ticker"], tipo=m["tipo"], cnpj=m["cnpj"], setor=m["setor"], grupo=m["grupo"], preco=m["preco"]) for m in c["mercado"]}
    valores = {x["ticker"]: x["quantidade"] * mercado[x["ticker"]].preco for x in c["posicoes"]}
    tipos = {x["ticker"]: x["tipo"] for x in c["posicoes"]}
    e = Entrada(valores=valores, tipos=tipos, saldo_rf=c["saldo_rf"], metas=c["metas"], aporte=c["aporte"], mercado=mercado, params=p)
    cands = [Candidato(ticker=x["ticker"], werner=x["werner"], dividend=x["dividend"], stability=x["stability"], safety=x["safety"],
                       grupos=tuple(c["grupos"].get(x["ticker"], ()))) for x in c["candidatos"]]
    s = selecionar(cands, e, c["reserva_acoes"], {k: tuple(v) for k, v in c["grupos"].items()})
    return {"resultado": s.resultado, "orcamento_acoes": s.orcamento_acoes, "itens": [[i["ticker"], i["quantidade"]] for i in s.itens]}


class TestParidade(unittest.TestCase):
    def test_casos_ouro(self):
        arquivos = sorted(glob.glob(os.path.join(DIR, "*.json")))
        self.assertGreaterEqual(len(arquivos), 4)
        for f in arquivos:
            with open(f, encoding="utf-8") as fh:
                c = json.load(fh)
            with self.subTest(caso=os.path.basename(f)):
                self.assertIn("esperado", c, "caso-ouro sem resultado esperado")
                self.assertEqual(rodar(c), c["esperado"])


if __name__ == "__main__":
    unittest.main()
