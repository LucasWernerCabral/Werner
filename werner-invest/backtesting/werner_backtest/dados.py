"""Modelo da base histórica usada pelo backtesting (point-in-time).

Tudo é dado público (cotações, proventos, eventos, listagens, CDI, IPCA, índices). Nada da carteira do titular.
Dados ausentes nunca viram zero: quem consome deve tratar a ausência (validação) em vez de presumir valor.
"""
from __future__ import annotations

import bisect
from dataclasses import dataclass, field
from datetime import date


@dataclass(frozen=True)
class Barra:
    """Pregão de um código. volume = volume financeiro do dia (None = desconhecido; 0 = sem negócio)."""
    data: date
    fechamento: float
    abertura: float | None = None
    volume: float | None = None


@dataclass(frozen=True)
class Provento:
    """Provento público. valor_por_acao é BRUTO; o IR retido é aplicado pelas regras do período (tributacao.py)."""
    id: str
    ticker: str
    tipo: str            # dividendo | jcp | rendimento | amortizacao | restituicao_capital
    valor_por_acao: float
    data_com: date
    data_pagamento: date
    anunciado_em: date


@dataclass(frozen=True)
class Evento:
    """Desdobramento, grupamento ou bonificação: quantidade nova = quantidade × fator, a partir da data-ex."""
    ticker: str
    tipo: str            # desdobramento | grupamento | bonificacao
    data_ex: date
    fator: float
    #: valor efetivo do leilão de frações por ação-fração e data do crédito (quando conhecidos)
    valor_leilao_fracao: float | None = None
    data_credito_leilao: date | None = None


@dataclass(frozen=True)
class Listagem:
    """Período em que o código foi negociável. Deslistado: fim + valor_saida por ação (0 = insolvência sem recuperação;
    None = desconhecido, o que gera validação crítica)."""
    ticker: str
    cnpj: str | None
    setor: str | None
    grupo: str | None
    inicio: date
    fim: date | None = None
    valor_saida: float | None = None
    motivo: str | None = None
    tipo: str = "acao"


@dataclass
class BaseHistorica:
    pregoes: list[date]
    barras: dict[str, dict[date, Barra]]
    listagens: dict[str, Listagem]
    proventos: list[Provento] = field(default_factory=list)
    eventos: list[Evento] = field(default_factory=list)
    #: taxa do CDI de cada pregão (fração ao dia)
    cdi_diario: dict[date, float] = field(default_factory=dict)
    #: IPCA de cada mês (fração), chave (ano, mês)
    ipca_mensal: dict[tuple[int, int], float] = field(default_factory=dict)
    #: data efetiva de divulgação de cada IPCA mensal (IBGE); sem ela, supõe-se conhecido só a partir do mês m+2
    ipca_publicacao: dict[tuple[int, int], date] = field(default_factory=dict)
    #: níveis de índices de referência (ex.: IBOV_TR, IFIX) por pregão
    indices: dict[str, dict[date, float]] = field(default_factory=dict)

    def listado(self, ticker: str, d: date) -> bool:
        li = self.listagens.get(ticker)
        return bool(li and li.inicio <= d and (li.fim is None or d < li.fim))

    def ultimo_fechamento(self, ticker: str, d: date) -> tuple[float, date] | None:
        """Último fechamento conhecido até d (inclusive). Usado para avaliar a posição; a idade fica registrada."""
        bs = self.barras.get(ticker)
        if not bs:
            return None
        datas = self._datas(ticker)
        i = bisect.bisect_right(datas, d)
        if i == 0:
            return None
        u = datas[i - 1]
        return bs[u].fechamento, u

    def _datas(self, ticker: str) -> list[date]:
        cache = self.__dict__.setdefault("_cache_datas", {})
        if ticker not in cache:
            cache[ticker] = sorted(self.barras.get(ticker, {}))
        return cache[ticker]

    def pregoes_entre(self, a: date, b: date) -> int:
        """Quantidade de pregões em (a, b]."""
        ps = self._ordenados()
        return bisect.bisect_right(ps, b) - bisect.bisect_right(ps, a)

    def pregoes_antes(self, d: date, n: int) -> list[date]:
        """Os n pregões imediatamente anteriores a d."""
        ps = self._ordenados()
        i = bisect.bisect_left(ps, d)
        return ps[max(0, i - n):i]

    def _ordenados(self) -> list[date]:
        c = self.__dict__.get("_cache_pregoes")
        if c is None or len(c) != len(self.pregoes):
            c = sorted(self.pregoes)
            self.__dict__["_cache_pregoes"] = c
        return c

    def proximo_pregao(self, d: date) -> date | None:
        ps = self._ordenados()
        i = bisect.bisect_right(ps, d)
        return ps[i] if i < len(ps) else None


def versao_conhecida(revisoes: list[tuple[date, object]], d: date):
    """Versão de um dado conhecida na data d: a última publicada até d (reapresentações posteriores ficam de fora)."""
    validas = [(pub, v) for pub, v in revisoes if pub <= d]
    return max(validas, key=lambda x: x[0])[1] if validas else None
