"""Validações antes de gravar (revisão do ChatGPT): nada entra no banco sem passar por aqui."""
from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from .base import DadoInvalido

TICKER = __import__("re").compile(r"^[A-Z0-9]{4}[0-9]{1,2}$")


def validar_cotacao(r: dict[str, Any], hoje: date) -> None:
    if not TICKER.match(r["ticker"]):
        raise DadoInvalido(f"código inválido {r['ticker']}")
    if r["data"] > hoje:
        raise DadoInvalido(f"{r['ticker']} {r['data']}: data no futuro")
    f = r["fechamento"]
    if f is None or f <= 0:
        raise DadoInvalido(f"{r['ticker']} {r['data']}: fechamento ausente ou não positivo")
    mx, mn = r.get("maxima"), r.get("minima")
    if mx is not None and mn is not None and (mx < mn or f > mx or f < mn):
        raise DadoInvalido(f"{r['ticker']} {r['data']}: máxima/mínima incoerentes com o fechamento")
    for k in ("volume_financeiro", "quantidade_negociada", "negocios"):
        if r.get(k) is not None and r[k] < 0:
            raise DadoInvalido(f"{r['ticker']} {r['data']}: {k} negativo")


def validar_macro(r: dict[str, Any]) -> None:
    v: Decimal = r["valor"]
    # limites largos só para pegar erro de escala (ex.: 1375 em vez de 13,75)
    limite = {"pct_aa": Decimal(100), "pct_ad": Decimal(1), "pct_am": Decimal(10)}[r["unidade"]]
    if abs(v) > limite:
        raise DadoInvalido(f"{r['serie']} {r['data']}: valor {v} fora da escala esperada ({r['unidade']})")


def validar_fundamento(r: dict[str, Any]) -> None:
    if r["data_publicacao"] < r["data_referencia"]:
        raise DadoInvalido(f"{r['cnpj']} {r['conta']}: publicado antes do fim do período")
    if r["escala"] not in ("UNIDADE", "MIL"):
        raise DadoInvalido(f"{r['cnpj']} {r['conta']}: escala {r['escala']!r} desconhecida")


def desatualizado(ultima: date | None, hoje: date, dias_uteis_tolerados: int = 3) -> bool:
    """Cotação sem atualização há mais de N dias úteis (aprox., sem feriados) é marcada como desatualizada."""
    if ultima is None:
        return True
    d, uteis = ultima, 0
    while d < hoje:
        d += timedelta(days=1)
        if d.weekday() < 5:
            uteis += 1
    return uteis > dias_uteis_tolerados
