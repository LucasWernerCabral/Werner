"""Séries derivadas das cotações (revisão do ChatGPT, v0.8.2): nunca misturar metodologias.

- fechamento original: patrimônio a mercado (não muda).
- fechamento ajustado por eventos: só desdobramentos, grupamentos e bonificações; preços antes da data-ex
  são multiplicados por (de/para). Para análise de preço.
- índice de retorno total: base 1 na primeira data; em cada pregão r = (P_t + D_t) / P_{t-1} ajustados pelo
  evento do dia, com D_t = proventos por ação com data-ex em t (reinvestidos). Proventos entram UMA vez.
Metodologia identificada em METODOLOGIA; mudar a fórmula exige nova versão.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

METODOLOGIA = "ajuste-v1"


@dataclass(frozen=True)
class Evento:
    data_ex: date
    de: Decimal
    para: Decimal  # desdobramento 1→2: preço anterior × 1/2; grupamento 10→1: × 10; bonificação 10→11 (10 ganham 1): × 10/11


@dataclass(frozen=True)
class Provento:
    data_ex: date
    valor: Decimal  # por ação, na base de ações do dia (já após eventos do mesmo dia)


def series_ajustadas(cotacoes: list[tuple[date, Decimal]], eventos: list[Evento], proventos: list[Provento]) -> list[dict]:
    """Recebe (data, fechamento original) em ordem crescente; devolve fator, fechamento ajustado e índice de retorno total."""
    if not cotacoes:
        return []
    datas = [d for d, _ in cotacoes]
    if datas != sorted(datas) or len(set(datas)) != len(datas):
        raise ValueError("cotações fora de ordem ou repetidas")
    ev_dia: dict[date, Decimal] = {}
    for e in eventos:
        ev_dia[e.data_ex] = ev_dia.get(e.data_ex, Decimal(1)) * (e.de / e.para)
    prov_dia: dict[date, Decimal] = {}
    for p in proventos:
        prov_dia[p.data_ex] = prov_dia.get(p.data_ex, Decimal(0)) + p.valor
    # fator acumulado: produto dos eventos com data-ex POSTERIOR à data da cotação (ajuste para a base atual)
    fatores: list[Decimal] = []
    acumulado = Decimal(1)
    for i in range(len(cotacoes) - 1, -1, -1):
        fatores.append(acumulado)
        d = cotacoes[i][0]
        if d in ev_dia:
            acumulado *= ev_dia[d]
    fatores.reverse()
    # eventos com data-ex que não caiu num pregão da série ainda precisam valer: aplica no pregão seguinte
    for e in eventos:
        if e.data_ex not in set(datas) and e.data_ex > datas[0]:
            raise ValueError(f"evento em {e.data_ex} sem pregão correspondente: confira a data-ex")
    out = []
    indice = Decimal(1)
    for i, (d, p) in enumerate(cotacoes):
        if i > 0:
            p_ant = cotacoes[i - 1][1]
            # preço anterior trazido para a base de ações de hoje (evento com data-ex hoje)
            p_ant_base = p_ant * ev_dia.get(d, Decimal(1))
            indice *= (p + prov_dia.get(d, Decimal(0))) / p_ant_base
        out.append({"data": d, "fator_ajuste_eventos": fatores[i], "fechamento_ajustado": (p * fatores[i]).quantize(Decimal("0.000001")),
                    "indice_retorno_total": indice.quantize(Decimal("0.000000000001")), "metodologia_ajuste": METODOLOGIA})
    return out
