"""Gerador de bases SINTÉTICAS para os testes do motor. Nada aqui é dado real de mercado."""
from __future__ import annotations

import math
import os
import sys
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from werner_backtest.dados import Barra, BaseHistorica, Listagem  # noqa: E402
from werner_backtest.sinais import Sinal  # noqa: E402

CDI = 0.0004
IPCA = 0.004


def dias_uteis(a: date, b: date) -> list[date]:
    out, d = [], a
    while d <= b:
        if d.weekday() < 5:
            out.append(d)
        d += timedelta(days=1)
    return out


def caminho(tipo: str, n: int, p0: float = 20.0) -> list[float]:
    if tipo == "alta":
        return [p0 * (1.001 ** i) for i in range(n)]
    if tipo == "queda":
        return [p0 * (0.999 ** i) for i in range(n)]
    if tipo == "lateral":
        return [p0 * (1 + 0.05 * math.sin(i / 10)) for i in range(n)]
    if tipo == "constante":
        return [p0] * n
    raise ValueError(tipo)


def base(inicio=date(2024, 1, 1), fim=date(2024, 12, 31), ativos=None, volume=1e7, indices=True, aquecimento=30) -> BaseHistorica:
    """ativos: {ticker: (tipo_caminho, preco_inicial, cnpj, setor, grupo)}. `aquecimento` pregões ANTES do início
    (histórico para a liquidez de referência); o período simulado começa em `inicio` (Configuracao.inicio)."""
    ps = dias_uteis(inicio - timedelta(days=aquecimento * 7 // 5 + 3), fim) if aquecimento else dias_uteis(inicio, fim)
    ps = [p for p in ps if p >= inicio][:0] + ps[-(len(dias_uteis(inicio, fim)) + aquecimento):]
    inicio_hist = ps[0]
    ativos = ativos or {}
    barras, lis = {}, {}
    for t, (tp, p0, cnpj, setor, grupo) in ativos.items():
        cam = caminho(tp, len(ps), p0)
        barras[t] = {d: Barra(d, round(c, 4), round(c, 4), volume) for d, c in zip(ps, cam)}
        lis[t] = Listagem(t, cnpj, setor, grupo, inicio_hist)
    ipca = {}
    y, m = inicio_hist.year, inicio_hist.month
    while (y, m) <= (fim.year, fim.month):
        ipca[(y, m)] = IPCA
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    idx = {}
    if indices:
        idx = {"IBOV_TR": {d: 100000 * 1.0003 ** i for i, d in enumerate(ps)}, "IFIX": {d: 3000 * 1.0002 ** i for i, d in enumerate(ps)}}
    return BaseHistorica(pregoes=ps, barras=barras, listagens=lis, cdi_diario={d: CDI for d in ps}, ipca_mensal=ipca, indices=idx)


def periodo(b: BaseHistorica, inicio=date(2024, 1, 1)) -> list[date]:
    """Pregões do período simulado (sem o aquecimento)."""
    return [p for p in b.pregoes if p >= inicio]


def sinal(t, pub, ref=None, w=90, dv=90, st=90, sf=90, **kw) -> Sinal:
    return Sinal(ticker=t, data_referencia=ref or pub, publicado_em=pub, werner=w, dividend=dv, stability=st, safety=sf, **kw)
