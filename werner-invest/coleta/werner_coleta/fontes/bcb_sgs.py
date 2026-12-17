"""Banco Central — SGS (API JSON de dados abertos).

Formato: [{"data": "dd/mm/aaaa", "valor": "0.33"}, ...]. Séries diárias aceitam no máximo 10 anos por consulta,
por isso a coleta é feita em janelas anuais. IPCA do SGS (433) serve só para conferir o IBGE (fonte primária).
"""
from __future__ import annotations

import json
from datetime import date

from ..base import DadoInvalido, Lote, data_br, decimal_ou_none
from ..qualidade import validar_macro

FONTE = "bcb_sgs"
# série interna → (código SGS, unidade)
SERIES = {
    "selic_meta": (432, "pct_aa"),
    "selic_diaria": (11, "pct_ad"),
    "cdi_diario": (12, "pct_ad"),
    "ipca_mensal": (433, "pct_am"),
}


def url(codigo: int, inicio: date, fim: date) -> str:
    return (f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json"
            f"&dataInicial={inicio:%d/%m/%Y}&dataFinal={fim:%d/%m/%Y}")


def janelas_anuais(inicio: date, fim: date) -> list[tuple[date, date]]:
    out, a = [], inicio
    while a <= fim:
        b = min(date(a.year, 12, 31), fim)
        out.append((a, b))
        a = date(a.year + 1, 1, 1)
    return out


def ler(conteudo: bytes | str, serie: str, lote: Lote | None = None) -> Lote:
    codigo, unidade = SERIES[serie]
    lote = lote or Lote("mercado_macroeconomia", ("serie", "data", "fonte_id"))
    try:
        linhas = json.loads(conteudo)
    except json.JSONDecodeError as e:
        raise DadoInvalido(f"SGS {codigo}: resposta não é JSON") from e
    if not isinstance(linhas, list):
        raise DadoInvalido(f"SGS {codigo}: formato inesperado")
    for l in linhas:
        lote.lidos += 1
        try:
            valor = decimal_ou_none(l.get("valor"))
            if valor is None:
                lote.rejeitados.append(f"SGS {codigo} {l.get('data')}: sem valor")
                continue
            d = data_br(l["data"])
            r = {"serie": serie, "data": d, "valor": valor, "unidade": unidade, "fonte_id": FONTE, "codigo_origem": f"SGS {codigo}",
                 "data_referencia": d, "data_publicacao": None, "status_qualidade": "valido"}
            validar_macro(r)
            lote.adicionar(r)
        except (DadoInvalido, KeyError, ValueError) as e:
            lote.rejeitados.append(str(e))
    return lote
