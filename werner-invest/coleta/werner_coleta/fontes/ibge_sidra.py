"""IBGE — SIDRA (fonte primária do IPCA). Tabela 1737, variável 63 = IPCA, variação mensal (%).

A API devolve uma lista em que a 1ª linha é o cabeçalho (nomes das colunas) e as demais são os valores.
A coluna do período é localizada pelo nome "Mês" no cabeçalho, não por posição fixa.
Valores "...", "-" ou "X" significam dado indisponível: são ignorados, nunca viram zero.
"""
from __future__ import annotations

import json
from datetime import date

from ..base import DadoInvalido, Lote, decimal_ou_none
from ..qualidade import validar_macro

FONTE = "ibge_sidra"
TABELA, VARIAVEL = 1737, 63


def url(inicio: date, fim: date) -> str:
    return f"https://apisidra.ibge.gov.br/values/t/{TABELA}/n1/all/v/{VARIAVEL}/p/{inicio:%Y%m}-{fim:%Y%m}"


def ler(conteudo: bytes | str, lote: Lote | None = None) -> Lote:
    lote = lote or Lote("mercado_macroeconomia", ("serie", "data", "fonte_id"))
    try:
        linhas = json.loads(conteudo)
    except json.JSONDecodeError as e:
        raise DadoInvalido("SIDRA: resposta não é JSON") from e
    if not isinstance(linhas, list) or len(linhas) < 1 or not isinstance(linhas[0], dict):
        raise DadoInvalido("SIDRA: formato inesperado")
    cab = linhas[0]
    chave_mes = next((k[:-1] + "C" for k, v in cab.items() if k.endswith("N") and str(v).strip().lower() in ("mês", "mes")), None)
    if not chave_mes:
        raise DadoInvalido("SIDRA: coluna 'Mês' não encontrada no cabeçalho")
    for l in linhas[1:]:
        lote.lidos += 1
        try:
            periodo = str(l[chave_mes])
            valor = decimal_ou_none(l.get("V"))
            if valor is None:
                lote.rejeitados.append(f"SIDRA {periodo}: indisponível")
                continue
            d = date(int(periodo[:4]), int(periodo[4:6]), 1)
            r = {"serie": "ipca_mensal", "data": d, "valor": valor, "unidade": "pct_am", "fonte_id": FONTE,
                 "codigo_origem": f"SIDRA {TABELA}/{VARIAVEL}", "data_referencia": d, "data_publicacao": None, "status_qualidade": "valido"}
            validar_macro(r)
            lote.adicionar(r)
        except (DadoInvalido, KeyError, ValueError) as e:
            lote.rejeitados.append(str(e))
    return lote
