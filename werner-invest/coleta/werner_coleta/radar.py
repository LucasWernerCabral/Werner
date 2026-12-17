"""Radar diário de ações (v0.10.0). Implementação: Claude · Critérios: ChatGPT (validação da v0.9.0).

Identifica CANDIDATOS PARA ANÁLISE em três grupos (Dividendos + Estabilidade é o principal), com os critérios
atendidos e não atendidos, valores, limiares, fonte e data. Não é recomendação de compra.
Regras: dado ausente nunca vira zero; critério essencial sem dado = não atendido (não é compensado por outros);
só ações e units são classificadas (FII/ETF/BDR: metodologia própria pendente).
"""
from __future__ import annotations

import math
import statistics
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

PREGOES_ANO = 252
SETORES_FINANCEIROS = ("banco", "intermediação financeira", "intermediacao financeira", "seguradora", "seguros", "previdência", "arrendamento")


@dataclass
class Cotacao:
    data: date
    fechamento: Decimal
    ajustado: Decimal | None = None
    volume: Decimal | None = None


@dataclass
class ProventoPublico:
    data_com: date
    valor: Decimal
    situacao: str = "pago"
    extraordinario: bool | None = None


@dataclass
class DadosAtivo:
    ticker: str
    tipo_ativo: str
    setor: str | None = None
    situacao_emissor: str | None = None
    suspensa: bool | None = None
    cotacoes: list[Cotacao] = field(default_factory=list)
    proventos: list[ProventoPublico] = field(default_factory=list)
    lucros: dict[int, Decimal | None] = field(default_factory=dict)  # exercício → lucro líquido (DFP vigente na data)
    patrimonio_liquido: Decimal | None = None
    qualidade_divergente: bool = False
    eventos_12m: bool = False
    # períodos com cobertura de proventos COMPROVADA para este ativo (fonte aprovada + conferência), v0.10 ajustada:
    # só dentro deles a falta de registro significa "não pagou"
    cobertura_proventos: list[tuple[date, date]] = field(default_factory=list)

    def coberto(self, inicio: date, fim: date) -> bool:
        return any(i <= inicio and f >= fim for i, f in self.cobertura_proventos)


@dataclass
class Contexto:
    data_referencia: date
    pregoes: list[date]               # pregões da B3 (datas com negociação no universo), em ordem
    parametros: dict[str, Any]
    fontes: dict[str, str]            # fonte → situação ('aprovada', 'em_avaliacao', 'suspensa')
    ibovespa: list[tuple[date, Decimal]] | None = None


def _retornos(precos: list[float]) -> list[float]:
    return [math.log(b / a) for a, b in zip(precos, precos[1:]) if a > 0 and b > 0]


def volatilidade_anual(precos: list[float], minimo: int) -> float | None:
    r = _retornos(precos)
    if len(r) < minimo:
        return None
    return statistics.stdev(r) * math.sqrt(PREGOES_ANO) * 100


def drawdown_maximo(precos: list[float]) -> float | None:
    if len(precos) < 2:
        return None
    pico, pior = precos[0], 0.0
    for p in precos:
        pico = max(pico, p)
        pior = min(pior, p / pico - 1)
    return -pior * 100


def beta(ativo: list[tuple[date, float]], indice: list[tuple[date, float]], minimo: int = 200) -> float | None:
    idx = dict(indice)
    pares = [(p, idx[d]) for d, p in ativo if d in idx]
    ra, ri = _retornos([a for a, _ in pares]), _retornos([i for _, i in pares])
    if len(ra) < minimo or len(ra) != len(ri):
        return None
    var = statistics.pvariance(ri)
    if var == 0:
        return None
    ma, mi = statistics.fmean(ra), statistics.fmean(ri)
    return sum((a - ma) * (b - mi) for a, b in zip(ra, ri)) / len(ra) / var


def _criterio(grupo: str, nome: str, valor: Any, limiar: str, atendido: bool | None, essencial: bool, fonte: str, data: date) -> dict[str, Any]:
    return {"grupo": grupo, "criterio": nome, "valor": valor, "limiar": limiar, "atendido": bool(atendido) if atendido is not None else False,
            "sem_dado": atendido is None, "essencial": essencial, "fonte": fonte, "data": data.isoformat()}


def _r(v: float | None, casas: int = 2) -> float | None:
    return None if v is None else round(v, casas)


def avaliar(a: DadosAtivo, ctx: Contexto) -> dict[str, Any]:
    p = ctx.parametros
    ref = ctx.data_referencia
    pd_, pb = p["dividendos"], p["baixa_volatilidade"]
    out: dict[str, Any] = {"ticker": a.ticker, "tipo_ativo": a.tipo_ativo, "situacao": "elegivel", "grupos": [], "indicadores": {},
                           "criterios": [], "motivos": [], "sinais": []}
    if a.tipo_ativo != "acao":
        out["situacao"] = "metodologia_pendente"
        out["motivos"].append(f"{a.tipo_ativo.upper()}: metodologia própria ainda não definida; fica só no universo monitorado.")
        return out
    if a.suspensa:
        out["situacao"] = "inelegivel"
        out["motivos"].append("Negociação suspensa.")
        return out

    cot = sorted((c for c in a.cotacoes if c.data <= ref), key=lambda c: c.data)
    pregoes = [d for d in ctx.pregoes if d <= ref]
    ultimo_pregao = pregoes[-1] if pregoes else None
    ultima = cot[-1].data if cot else None
    defasagem = None if ultima is None or ultimo_pregao is None else sum(1 for d in pregoes if d > ultima)
    historico = (ref - cot[0].data).days / 365.25 if cot else 0.0
    out["indicadores"].update({"ultima_cotacao": ultima.isoformat() if ultima else None, "defasagem_pregoes": defasagem,
                               "historico_anos": round(historico, 1), "fechamento": float(cot[-1].fechamento) if cot else None})

    # ---- elegibilidade ----
    if ctx.fontes.get("b3_cotahist") != "aprovada":
        out["situacao"] = "monitoramento"
        out["motivos"].append("Fonte de cotações ainda não aprovada.")
    if defasagem is None or defasagem > p["defasagem_max_pregoes"]:
        out["situacao"] = "monitoramento"
        out["motivos"].append(f"Cotação desatualizada ({'sem cotação' if defasagem is None else f'{defasagem} pregões de defasagem'}; máximo {p['defasagem_max_pregoes']}).")
    if a.qualidade_divergente:
        out["situacao"] = "conferencia"
        out["motivos"].append("Dados divergentes entre fontes: em conferência.")
    if historico < pb["historico_min_anos"]:
        if out["situacao"] == "elegivel":
            out["situacao"] = "monitoramento"
        out["motivos"].append(f"Histórico insuficiente ({historico:.1f} anos; mínimo {pb['historico_min_anos']}).")

    # ---- indicadores de preço (série ajustada por eventos; sem ela, original com aviso) ----
    usa_ajustada = all(c.ajustado is not None for c in cot) and bool(cot)
    if cot and not usa_ajustada:
        out["sinais"].append("Série sem ajuste por eventos corporativos: volatilidade e drawdown podem estar distorcidos.")
    serie = [(c.data, float(c.ajustado if usa_ajustada else c.fechamento)) for c in cot]
    precos = [x for _, x in serie]
    vol1 = volatilidade_anual(precos[-(PREGOES_ANO + 1):], minimo=int(PREGOES_ANO * 0.8))
    vol3 = volatilidade_anual(precos[-(3 * PREGOES_ANO + 1):], minimo=int(3 * PREGOES_ANO * 0.8))
    dd3 = drawdown_maximo([x for d, x in serie if d > ref - timedelta(days=3 * 365)]) if historico >= 3 else None
    janela3m = set(pregoes[-63:])
    vols3m = [float(c.volume) for c in cot if c.data in janela3m and c.volume is not None]
    vol_med = statistics.fmean(vols3m) if vols3m else None
    freq = (len([c for c in cot if c.data in janela3m]) / len(janela3m) * 100) if janela3m else None
    b = None
    ibov_vol = None
    if ctx.ibovespa:
        b = beta(serie[-(PREGOES_ANO + 1):], [(d, float(v)) for d, v in ctx.ibovespa])
        ibov_vol = volatilidade_anual([float(v) for _, v in ctx.ibovespa if v][-(PREGOES_ANO + 1):], minimo=int(PREGOES_ANO * 0.8))
    out["indicadores"].update({"volatilidade_1a_pct": _r(vol1), "volatilidade_3a_pct": _r(vol3), "drawdown_3a_pct": _r(dd3),
                               "volume_medio_3m_rs": _r(vol_med, 0), "frequencia_negociacao_pct": _r(freq, 1),
                               "beta_1a": _r(b, 3), "volatilidade_ibovespa_1a_pct": _r(ibov_vol)})
    if not ctx.ibovespa:
        out["sinais"].append("Ibovespa ainda sem fonte aprovada: beta e comparação com o mercado indisponíveis.")

    crit = out["criterios"]
    fonte_cot = "b3_cotahist"
    bv = [
        _criterio("baixa_volatilidade", "Histórico mínimo", round(historico, 1), f">= {pb['historico_min_anos']} anos", historico >= pb["historico_min_anos"], True, fonte_cot, ref),
        _criterio("baixa_volatilidade", "Volatilidade anualizada 1 ano (%)", _r(vol1), f"<= {pb['vol_1a_max_pct']}", None if vol1 is None else vol1 <= pb["vol_1a_max_pct"], True, fonte_cot, ref),
        _criterio("baixa_volatilidade", "Drawdown máximo 3 anos (%)", _r(dd3), f"<= {pb['drawdown_3a_max_pct']}", None if dd3 is None else dd3 <= pb["drawdown_3a_max_pct"], True, fonte_cot, ref),
        _criterio("baixa_volatilidade", "Volume médio diário 3 meses (R$)", _r(vol_med, 0), f">= {pb['volume_3m_min_rs']}", None if vol_med is None else vol_med >= pb["volume_3m_min_rs"], True, fonte_cot, ref),
        _criterio("baixa_volatilidade", "Negociação nos pregões de 3 meses (%)", _r(freq, 1), f">= {pb['frequencia_min_pct']}", None if freq is None else freq >= pb["frequencia_min_pct"], True, fonte_cot, ref),
    ]
    crit.extend(bv)

    # ---- dividendos ----
    provs = [x for x in a.proventos if x.situacao not in ("cancelado", "estimado") and x.data_com <= ref]
    valores = sorted(float(x.valor) for x in provs if x.data_com > ref - timedelta(days=5 * 365))
    mediana = statistics.median(valores) if len(valores) >= 4 else None
    mult = p["extraordinario"]["multiplo_mediana"]

    janela5 = ref - timedelta(days=5 * 365)

    def extra(x: ProventoPublico) -> bool:  # extraordinário DOCUMENTADO (classificação da fonte prevalece)
        return x.extraordinario is True

    def suspeito(x: ProventoPublico) -> bool:  # 2,5x a mediana só SINALIZA possível extraordinário
        return x.extraordinario is None and mediana is not None and float(x.valor) > mult * mediana

    extras = [x for x in provs if extra(x) and x.data_com > janela5]
    suspeitos = [x for x in provs if suspeito(x) and x.data_com > janela5]
    if extras:
        out["sinais"].append(f"{len(extras)} provento(s) extraordinário(s) documentado(s) nos últimos 5 anos, fora da consistência e do DY recorrente.")
    if suspeitos:
        out["sinais"].append(f"{len(suspeitos)} provento(s) acima de {mult}x a mediana: possível extraordinário, aguardando classificação documental.")
    anos = range(ref.year - pd_["janela_anos"], ref.year)

    def contar_anos(excluir_suspeitos: bool) -> int:
        return sum(1 for ano in anos if any(x.data_com.year == ano and not extra(x) and not (excluir_suspeitos and suspeito(x)) for x in provs))

    anos_pag, anos_pag_com_susp = contar_anos(True), contar_anos(False)
    preco = float(cot[-1].fechamento) if cot else None
    ini12 = ref - timedelta(days=365)
    soma12 = sum(float(x.valor) for x in provs if x.data_com > ini12 and not extra(x) and not suspeito(x))
    soma12_susp = sum(float(x.valor) for x in provs if x.data_com > ini12 and not extra(x))
    soma12_total = sum(float(x.valor) for x in provs if x.data_com > ini12)
    # ausência de registro só vale como "não pagou" com cobertura COMPROVADA do ativo e do período (revisão v0.10.0)
    cob5 = a.coberto(date(ref.year - pd_["janela_anos"], 1, 1), ref)
    cob12 = a.coberto(ini12, ref)
    dy = (soma12 / preco * 100) if preco and (provs or cob12) else None
    dy_susp = (soma12_susp / preco * 100) if preco and (provs or cob12) else None

    def decidir(valor: float | None, valor_susp: float | None, limiar: float, coberto: bool) -> bool | None:
        if valor is not None and valor >= limiar:
            return True
        if valor_susp is not None and valor_susp >= limiar:
            return None  # só atende contando o possível extraordinário: aguarda classificação documental
        return False if coberto else None

    ok_anos = decidir(anos_pag if provs else None, anos_pag_com_susp if provs else None, pd_["anos_com_pagamento"], cob5)
    ok_dy = decidir(dy, dy_susp, pd_["dy_minimo_pct"], cob12)
    if ok_anos is None and anos_pag_com_susp >= pd_["anos_com_pagamento"] > anos_pag or ok_dy is None and dy_susp is not None and dy_susp >= pd_["dy_minimo_pct"] > (dy or 0):
        out["sinais"].append("O critério de dividendos só é atendido contando provento possivelmente extraordinário: fica sem decisão até a classificação documental.")
    if not provs and not cob5:
        out["sinais"].append("Sem registro de proventos e sem cobertura comprovada da fonte para este ativo: ausência não é tratada como zero.")
    if a.eventos_12m:
        out["sinais"].append("Evento corporativo nos últimos 12 meses: confira o DY (valores por ação em bases diferentes).")
    ex_lucro = [ano for ano in range(ref.year - 5, ref.year) if ano in a.lucros and a.lucros[ano] is not None]
    lucros_pos = sum(1 for ano in ex_lucro if a.lucros[ano] > 0)  # type: ignore[operator]
    lucro_ok = None if len(ex_lucro) < 5 else lucros_pos >= pd_["anos_lucro_positivo"]
    out["indicadores"].update({"anos_com_proventos_5a": anos_pag if (provs or cob5) else None, "dy_12m_pct": _r(dy), "dy_12m_com_extraordinarios_pct": _r(soma12_total / preco * 100) if preco and provs else None,
                               "exercicios_lucro_positivo_5a": lucros_pos if ex_lucro else None, "exercicios_disponiveis": len(ex_lucro),
                               "payout_pct": None})
    fin = bool(a.setor) and any(s in a.setor.lower() for s in SETORES_FINANCEIROS)
    crit.extend([
        _criterio("dividendos", "Histórico mínimo", round(historico, 1), f">= {pd_['historico_min_anos']} anos", historico >= pd_["historico_min_anos"], True, fonte_cot, ref),
        _criterio("dividendos", "Anos com proventos (últimos 5)", anos_pag if (provs or cob5) else None, f">= {pd_['anos_com_pagamento']}", ok_anos, True, "mercado_proventos", ref),
        _criterio("dividendos", "Dividend yield 12 meses, sem extraordinários (%)", _r(dy), f">= {pd_['dy_minimo_pct']}", ok_dy, True, "mercado_proventos", ref),
        _criterio("dividendos", "Exercícios com lucro positivo (últimos 5)", lucros_pos if ex_lucro else None, f">= {pd_['anos_lucro_positivo']}", lucro_ok, True, "cvm_dfp", ref),
        _criterio("dividendos", "Liquidez média diária (R$)", _r(vol_med, 0), f">= {pd_['liquidez_min_rs']}", None if vol_med is None else vol_med >= pd_["liquidez_min_rs"], True, fonte_cot, ref),
        _criterio("dividendos", "Payout (referência, não bloqueia)", None, f"{pd_['payout_ref_min_pct']}–{pd_['payout_ref_max_pct']}%", None, False, "cvm_dfp", ref),
    ])
    out["sinais"].append("Payout ainda não calculado (falta o número de ações); é só referência." if not fin else "Setor financeiro: payout e endividamento seguem critérios próprios (pendentes).")

    # ---- sinais de risco ----
    if a.patrimonio_liquido is not None and a.patrimonio_liquido < 0:
        out["sinais"].append("Patrimônio líquido negativo: fora da lista principal.")
    rj = bool(a.situacao_emissor) and "recupera" in a.situacao_emissor.lower()
    if rj:
        out["sinais"].append("Emissor em recuperação judicial ou equivalente: fora da lista principal.")
    if len(ex_lucro) >= 4:
        ult = a.lucros[ex_lucro[-1]]
        ant = [a.lucros[x] for x in ex_lucro[-4:-1]]
        media_ant = sum(ant) / len(ant)  # type: ignore[arg-type]
        if media_ant > 0 and ult < media_ant * Decimal(1 - p["risco"]["queda_lucro_pct"] / 100):  # type: ignore[operator]
            out["sinais"].append(f"Deterioração relevante do lucro: último exercício {p['risco']['queda_lucro_pct']}% ou mais abaixo da média dos 3 anteriores.")
    if dy is not None and dy >= 15:
        out["sinais"].append("Dividend yield muito alto: confirme se os dividendos são sustentáveis.")
    out["sinais"].append("Endividamento por setor: ainda não avaliado nesta versão.")

    # ---- grupos (só elegíveis; essenciais sem dado não são compensados) ----
    if out["situacao"] == "elegivel":
        def ok(grupo: str) -> bool:
            return all(c["atendido"] for c in crit if c["grupo"] == grupo and c["essencial"])
        g_bv, g_div = ok("baixa_volatilidade"), ok("dividendos")
        if g_bv:
            out["grupos"].append("baixa_volatilidade")
        if g_div:
            out["grupos"].append("dividendos")
        if g_bv and g_div:
            if (a.patrimonio_liquido is not None and a.patrimonio_liquido < 0) or rj:
                out["motivos"].append("Atende aos dois grupos, mas fica fora da lista principal por risco financeiro.")
            else:
                out["grupos"].append("dividendos_estabilidade")
        for c in crit:
            if c["essencial"] and not c["atendido"]:
                out["motivos"].append(f"{'Sem dado' if c['sem_dado'] else 'Não atende'}: {c['criterio']} ({c['grupo'].replace('_', ' ')}).")
        if not out["grupos"] and any(c["sem_dado"] and c["essencial"] for c in crit) and not any(not c["atendido"] and not c["sem_dado"] and c["essencial"] for c in crit):
            out["situacao"] = "monitoramento"
            out["motivos"].insert(0, "Dados financeiros insuficientes para classificar.")
    return out


def executar_radar(ativos: list[DadosAtivo], ctx: Contexto) -> dict[str, Any]:
    """Avalia o universo. Status 'defasado' quando o último pregão do universo está atrasado em relação à data."""
    resultados = [avaliar(a, ctx) for a in ativos]
    ultimo = max((d for d in ctx.pregoes if d <= ctx.data_referencia), default=None)
    status = "valido"
    obs = []
    if ultimo is None:
        status, obs = "falha", ["Sem cotações para a data."]
    else:
        atraso = sum(1 for i in range(1, (ctx.data_referencia - ultimo).days + 1) if (ultimo + timedelta(days=i)).weekday() < 5)
        if atraso > ctx.parametros["defasagem_max_pregoes"]:
            status = "defasado"
            obs.append(f"Último pregão com dados: {ultimo.isoformat()} ({atraso} dias úteis atrás).")
    if any(s != "aprovada" for k, s in ctx.fontes.items() if k in ("b3_cotahist",)):
        obs.append("Fonte de cotações não aprovada: todos os ativos ficam em monitoramento.")
    return {"data_referencia": ctx.data_referencia, "ultimo_pregao": ultimo, "status": status, "observacoes": " ".join(obs) or None,
            "universo": len(resultados), "resultados": resultados}
