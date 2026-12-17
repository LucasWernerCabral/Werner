"""Estratégias versionadas. Índices usados para FII e ETF (IFIX, Ibovespa TR) são APROXIMAÇÕES TEÓRICAS da classe,
não ativos negociáveis. Desempate do ranking (D-079): maior score do critério, depois maior Werner Score, depois o
código em ordem alfabética.

 do backtesting. Cada uma recebe o mesmo dinheiro nas mesmas datas; nenhuma vende para
rebalancear (só o aporte corrige a alocação). Nada aqui presume rentabilidade: classe sem índice/instrumento na base
fica sem cálculo (validação crítica) ou parada na renda fixa como reserva da classe, conforme a estratégia."""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Estrategia:
    id: str
    versao: str
    tipo: str                 # cdi | indice | fixa | ranking | aporte
    descricao: str
    indice: str | None = None
    #: índice usado como instrumento de cada classe (estratégia fixa: obrigatório; ranking/aporte: FII e ETF)
    instrumentos: dict[str, str] = field(default_factory=dict)
    #: critério do ranking: werner | dividend | stability | safety | div_estab
    criterio: str | None = None
    #: ranking: "isolada" mede a seleção do score sozinho (mínimo dele, sem impedimento, limites); "completa" aplica
    #: todos os filtros do perfil e do Aporte Inteligente (todos os mínimos, compatibilidade, formação) e ordena pelo score
    modo: str = "isolada"

    def chave(self) -> dict:
        return {"id": self.id, "versao": self.versao, "tipo": self.tipo, "indice": self.indice,
                "instrumentos": dict(sorted(self.instrumentos.items())), "criterio": self.criterio, "modo": self.modo}


OUTRAS_CLASSES = {"fii": "IFIX", "etf": "IBOV_TR"}

ESTRATEGIAS_PADRAO: tuple[Estrategia, ...] = (
    Estrategia("cdi", "1", "cdi", "100% CDI (título a 100% do CDI, IR regressivo no resgate)."),
    Estrategia("ibov_tr", "1", "indice", "Ibovespa retorno total (referência teórica, sem custos de replicação).", indice="IBOV_TR"),
    Estrategia("fixa_80_10_5_5", "1", "fixa", "Alocação fixa 80/10/5/5 só com aportes: RF=CDI, ações=Ibovespa TR, FII=IFIX, ETF=Ibovespa TR.",
               instrumentos={"acao": "IBOV_TR", "fii": "IFIX", "etf": "IBOV_TR"}),
    Estrategia("werner", "1", "ranking", "Maior Werner Score elegível (mínimo oficial).", instrumentos=OUTRAS_CLASSES, criterio="werner"),
    Estrategia("dividend", "1", "ranking", "Maior Dividend Score elegível.", instrumentos=OUTRAS_CLASSES, criterio="dividend"),
    Estrategia("stability", "1", "ranking", "Maior Stability Score elegível.", instrumentos=OUTRAS_CLASSES, criterio="stability"),
    Estrategia("safety", "1", "ranking", "Maior Safety Score elegível.", instrumentos=OUTRAS_CLASSES, criterio="safety"),
    Estrategia("div_estab", "1", "ranking", "Dividendos + Estabilidade: os dois mínimos atendidos, maior média.", instrumentos=OUTRAS_CLASSES, criterio="div_estab"),
    Estrategia("aporte_inteligente", "aporte-v1", "aporte", "Aporte Inteligente (mesmas regras do app, paridade conferida).", instrumentos=OUTRAS_CLASSES),
)


#: versões "completas" das estratégias de ranking (D-079 complementada): separam a contribuição de cada score
ESTRATEGIAS_COMPLETAS: tuple[Estrategia, ...] = tuple(
    Estrategia(e.id + "_completa", e.versao, e.tipo, e.descricao.rstrip(".") + ", com todos os filtros do perfil e do Aporte Inteligente.",
               instrumentos=e.instrumentos, criterio=e.criterio, modo="completa")
    for e in ESTRATEGIAS_PADRAO if e.tipo == "ranking")

APROXIMACAO_TEORICA = "IFIX e Ibovespa TR são aproximações teóricas das classes FII/ETF/ações, não ativos negociáveis."


def por_id(i: str) -> Estrategia:
    for e in ESTRATEGIAS_PADRAO + ESTRATEGIAS_COMPLETAS:
        if e.id == i:
            return e
    raise KeyError(i)
