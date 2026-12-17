"""Sinais (scores) point-in-time. Cada sinal tem a data de referência (período dos dados) e a data em que ficou
PUBLICADO/disponível. Na data d só vale o último sinal publicado até d; reapresentações (revisões) posteriores e
demonstrações entregues com atraso ficam de fora até a data de publicação. Usar um sinal do futuro gera LookAheadError."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date


class LookAheadError(RuntimeError):
    """Tentativa de usar informação que não estava disponível na data da decisão."""


@dataclass(frozen=True)
class Sinal:
    ticker: str
    data_referencia: date
    publicado_em: date
    werner: float | None = None
    dividend: float | None = None
    stability: float | None = None
    safety: float | None = None
    situacao: str = "definitivo"
    subs_definitivos: bool = True
    stability_elegivel: bool = True
    impedimentos: tuple[str, ...] = ()
    grupos: tuple[str, ...] = ()
    versao_metodologia: str = "score-v2.1"


@dataclass
class ProvedorSinais:
    sinais: list[Sinal] = field(default_factory=list)
    #: registro de quais sinais foram usados em cada decisão (auditoria)
    usados: list[tuple[date, str, date]] = field(default_factory=list)

    def em(self, d: date) -> dict[str, Sinal]:
        """Último sinal de cada código publicado até d (inclusive). Empate de publicação: o de referência mais recente."""
        out: dict[str, Sinal] = {}
        for s in self.sinais:
            if s.publicado_em > d or s.data_referencia > d:
                continue
            a = out.get(s.ticker)
            if a is None or (s.publicado_em, s.data_referencia) > (a.publicado_em, a.data_referencia):
                out[s.ticker] = s
        for s in out.values():
            garantir_ponto_no_tempo(s, d)
            self.usados.append((d, s.ticker, s.publicado_em))
        return out


def garantir_ponto_no_tempo(s: Sinal, d: date) -> None:
    if s.publicado_em > d or s.data_referencia > d:
        raise LookAheadError(f"Sinal de {s.ticker} publicado em {s.publicado_em} usado numa decisão de {d}.")
