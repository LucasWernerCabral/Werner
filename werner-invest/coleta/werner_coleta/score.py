"""Werner Score automatizado (v0.11.0). Implementação: Claude · Metodologia: ChatGPT (validação da v0.10.0) · Decisão final: Lucas.

Mede a ADERÊNCIA à metodologia conservadora do Werner Invest (0–100). Não é garantia de segurança ou
rentabilidade, nem recomendação de compra.

Regras (revisão do ChatGPT):
- pesos originais (estabilidade 25, dividendos 20, saúde financeira 15, lucros 15, caixa 10, valuation 5,
  governança 5, setor 5) e faixas fixas versionadas (parâmetros `score-v1` no banco);
- bancos e seguradoras com indicadores próprios (nunca dívida líquida/EBITDA);
- cobertura pelos pesos efetivamente avaliados, inclusive dentro de cada critério;
- peso ausente NÃO é redistribuído: pontuação comprovada + cobertura + pontuação máxima possível;
- definitivo só com cobertura >= 80%, os 4 critérios essenciais presentes e dados em dia; senão provisório
  (fora do ranking principal); divergência entre fontes = em conferência; cobertura < 50% = não calculado;
- PL negativo, recuperação judicial e negociação suspensa impedem classificação Alta/Excelente;
- dado ausente nunca vira zero; preço unitário baixo nunca é "barato" (valuation só por múltiplos).
"""
from __future__ import annotations

import math
import re
import statistics
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from .radar import SETORES_FINANCEIROS, Contexto, DadosAtivo, beta, drawdown_maximo, volatilidade_anual

CRITERIOS = ("estabilidade", "dividendos", "saude_financeira", "lucros", "caixa", "valuation", "governanca", "setor")
ALIQUOTA_NOMINAL_IR = 0.34  # IRPJ + CSLL nominal, só para o ROIC aproximado

FONTE_INDICADOR = {
    "vol_1a_pct": "b3_cotahist", "vol_3a_pct": "b3_cotahist", "drawdown_3a_pct": "b3_cotahist", "beta": "b3_cotahist + b3_indices",
    "anos_com_proventos_5a": "mercado_proventos", "dy_recorrente_12m_pct": "mercado_proventos + b3_cotahist", "regularidade_proventos_cv": "mercado_proventos",
    "divida_liquida_ebitda": "cvm_dfp", "cobertura_juros": "cvm_dfp", "basileia_pct": "bcb_ifdata", "inadimplencia_90d_pct": "bcb_ifdata",
    "solvencia_indice": "susep", "exercicios_lucro_positivo_5a": "cvm_dfp", "variabilidade_lucro_cv": "cvm_dfp", "roic_pct": "cvm_dfp",
    "roe_pct": "cvm_dfp", "anos_fco_positivo_5a": "cvm_dfp", "margem_fcl_pct": "cvm_dfp", "crescimento_pl_5a_pct": "cvm_dfp",
    "preco_lucro": "b3_cotahist + cvm_dfp", "ev_ebitda": "b3_cotahist + cvm_dfp", "preco_valor_patrimonial": "b3_cotahist + cvm_dfp",
    "segmento_governanca": "b3_governanca", "free_float_pct": "b3_governanca",
    "setor_vol_mediana_pct": "b3_cotahist (universo do setor)", "setor_variabilidade_lucro_cv": "cvm_dfp (universo do setor)",
}

ROTULO_INDICADOR = {
    "vol_1a_pct": "Volatilidade anual (1 ano, %)", "vol_3a_pct": "Volatilidade anual (3 anos, %)", "drawdown_3a_pct": "Queda máxima em 3 anos (%)",
    "beta": "Beta em relação ao Ibovespa", "anos_com_proventos_5a": "Anos com proventos (últimos 5)",
    "dy_recorrente_12m_pct": "Dividend yield recorrente 12 meses (%)", "regularidade_proventos_cv": "Variação dos proventos anuais (coef. de variação)",
    "divida_liquida_ebitda": "Dívida líquida / EBITDA", "cobertura_juros": "Cobertura de juros (EBIT / despesa financeira)",
    "basileia_pct": "Índice de Basileia (%)", "inadimplencia_90d_pct": "Inadimplência acima de 90 dias (%)", "solvencia_indice": "Índice de solvência",
    "exercicios_lucro_positivo_5a": "Exercícios com lucro (últimos 5)", "variabilidade_lucro_cv": "Variação do lucro (coef. de variação)",
    "roic_pct": "ROIC estimado (%) — estimativa metodológica", "roe_pct": "ROE (%)", "anos_fco_positivo_5a": "Anos com caixa operacional positivo (últimos 5)",
    "margem_fcl_pct": "Fluxo de caixa livre (FCO − CAPEX) / receita (%)", "crescimento_pl_5a_pct": "Crescimento anual do patrimônio (5 anos, %) — provisório, pode incluir aportes",
    "preco_lucro": "Preço / lucro", "ev_ebitda": "Valor da firma / EBITDA", "preco_valor_patrimonial": "Preço / valor patrimonial",
    "segmento_governanca": "Segmento de governança da B3", "free_float_pct": "Free float (%)",
    "setor_vol_mediana_pct": "Volatilidade mediana do setor (%)", "setor_variabilidade_lucro_cv": "Variação mediana do lucro no setor",
}


@dataclass
class DadosScore(DadosAtivo):
    categoria_contabil: str | None = None
    segmento_governanca: str | None = None
    free_float_pct: Decimal | None = None
    # exercício → contas padronizadas (ver mapear_contas); só DFP vigente na data de referência (sem look-ahead)
    contas: dict[int, dict[str, Decimal | None]] = field(default_factory=dict)
    ultimo_exercicio: date | None = None
    acoes_circulacao: Decimal | None = None
    regulatorios: dict[str, Decimal | None] = field(default_factory=dict)
    # v0.12: valor de mercado por classe (ações em circulação de cada espécie × cotação do código daquela espécie)
    acoes_on: Decimal | None = None
    acoes_pn: Decimal | None = None
    precos_classes: dict[str, Decimal] = field(default_factory=dict)  # 'ON' / 'PN' → último fechamento do emissor
    ultimo_periodo: date | None = None  # fim do último período publicado (DFP ou ITR) até a data de referência
    # calendário regulatório: fim do período → prazo prorrogado (ou None = período dispensado), v0.13
    prazos_especiais: dict[date, date | None] = field(default_factory=dict)


# ---------------------------------------------------------------- contas da CVM
def _nivel(conta: str) -> int:
    return conta.count(".") + 1


def mapear_contas(linhas: list[tuple[str, str, Decimal | None]]) -> dict[str, Decimal | None]:
    """Converte as contas de um exercício (conta, descrição, valor em reais) nos campos usados pelo Score.
    Plano padrão da CVM para não financeiras; patrimônio líquido e lucro também são achados pela descrição
    (bancos e seguradoras usam numeração diferente). Ausente fica None, nunca zero."""
    por_conta = {c: (d, v) for c, d, v in linhas}

    def conta(c: str) -> Decimal | None:
        return por_conta.get(c, (None, None))[1]

    def soma(*cs: str) -> Decimal | None:
        vals = [conta(c) for c in cs if c in por_conta]
        return None if not vals or any(v is None for v in vals) else sum(vals, Decimal(0))  # type: ignore[arg-type]

    def por_descricao(prefixo: str, nivel: int, padrao: str) -> Decimal | None:
        for c, (d, v) in sorted(por_conta.items()):
            if c.startswith(prefixo) and _nivel(c) == nivel and re.search(padrao, d or "", re.I):
                return v
        return None

    pl = por_descricao("2.", 2, r"patrim[oô]nio l[ií]quido") if conta("2.03") is None else conta("2.03")
    lucro = conta("3.11")
    if lucro is None:
        lucro = por_descricao("3.", 2, r"lucro.*preju[ií]zo.*(consolidado|per[ií]odo|exerc[ií]cio)")
    da = [v for c, (d, v) in por_conta.items() if c.startswith("6.01.01.") and re.search(r"deprecia|amortiza|exaust", d or "", re.I)]
    # CAPEX = aquisição de imobilizado e intangível no fluxo de investimentos (não todo o FCI; revisão v0.11.0)
    capex = [v for c, (d, v) in por_conta.items() if c.startswith("6.02.") and _nivel(c) == 3
             and re.search(r"(aquisi|compra|adi[cç]).*(imobilizado|intang)|capex", d or "", re.I)]
    return {
        "receita": conta("3.01"), "ebit": conta("3.05"), "despesa_financeira": conta("3.06.02"), "lucro": lucro, "pl": pl,
        "caixa": soma("1.01.01", "1.01.02"), "divida": soma("2.01.04", "2.02.01"),
        "fco": conta("6.01"), "fci": conta("6.02"),
        "depreciacao": (sum((v for v in da if v is not None), Decimal(0)) if da and all(v is not None for v in da) else None),
        "capex": (sum((abs(v) for v in capex if v is not None), Decimal(0)) if capex and all(v is not None for v in capex) else None),
    }


# ---------------------------------------------------------------- notas por faixa
def nota(indicador: str, valor: Any, params: dict[str, Any]) -> float | None:
    cfg = params["indicadores"][indicador]
    if valor is None:
        return None
    if "tabela" in cfg:
        return cfg["tabela"].get(valor)
    v = float(valor)
    if "intervalos" in cfg:  # [mínimo inclusivo, máximo exclusivo, nota]; None = aberto (ex.: DY alto não ganha mais)
        for mn, mx, n in cfg["intervalos"]:
            if (mn is None or v >= mn) and (mx is None or v < mx):
                return float(n)
        return None
    if "negativo" in cfg and v < 0:
        return float(cfg["negativo"])
    for limite, n in cfg["faixas"]:
        if (cfg["sentido"] == "menor" and v <= limite) or (cfg["sentido"] == "maior" and v >= limite):
            return float(n)
    return float(cfg["resto"])


def classificar(pontos: float, params: dict[str, Any]) -> str:
    for minimo, rotulo in params["classificacao"]:
        if pontos >= minimo:
            return rotulo
    return "incompativel"


def _cv(valores: list[float]) -> float | None:
    if len(valores) < 3:
        return None
    m = statistics.fmean(valores)
    if m <= 0:
        return None
    return statistics.pstdev(valores) / m


def _r(v: float | None, casas: int = 2) -> float | None:
    return None if v is None or math.isnan(v) else round(v, casas)


def _f(v: Decimal | None) -> float | None:
    return None if v is None else float(v)


# ---------------------------------------------------------------- indicadores
def indicadores(a: DadosScore, ctx: Contexto) -> tuple[dict[str, Any], list[str]]:
    """Calcula os indicadores de um ativo (None = dado insuficiente). Devolve também observações."""
    ref = ctx.data_referencia
    obs: list[str] = []
    ind: dict[str, Any] = {}
    cot = sorted((c for c in a.cotacoes if c.data <= ref), key=lambda c: c.data)
    precos = [float(c.ajustado if c.ajustado is not None else c.fechamento) for c in cot]
    datas = [c.data for c in cot]
    um, tres = ref - timedelta(days=365), ref - timedelta(days=3 * 365)
    p1 = [p for d, p in zip(datas, precos) if d > um]
    p3 = [p for d, p in zip(datas, precos) if d > tres]
    ind["vol_1a_pct"] = _r(volatilidade_anual(p1, 200))
    ind["vol_3a_pct"] = _r(volatilidade_anual(p3, 600))
    ind["drawdown_3a_pct"] = _r(drawdown_maximo(p3)) if len(p3) >= 600 else None
    janela3m = set(d for d in ctx.pregoes if d <= ref)
    janela3m = set(sorted(janela3m)[-63:])
    vols3m = [float(c.volume) for c in cot if c.data in janela3m and c.volume is not None]
    ind["liquidez_3m_rs"] = _r(statistics.fmean(vols3m), 0) if vols3m else None
    ind["frequencia_negociacao_pct"] = _r(len([c for c in cot if c.data in janela3m]) / len(janela3m) * 100, 1) if janela3m else None
    ind["beta"] = _r(beta([(d, p) for d, p in zip(datas, precos) if d > tres], [(d, float(v)) for d, v in ctx.ibovespa], 500)) if ctx.ibovespa else None

    # ---- proventos (mesmas regras do Radar ajustado: extraordinário documentado sai; 2,5x só sinaliza; ausência só com cobertura)
    provs = [x for x in a.proventos if x.situacao not in ("cancelado", "estimado") and x.data_com <= ref]
    janela = ref - timedelta(days=5 * 365)
    vals = sorted(float(x.valor) for x in provs if x.data_com > janela)
    mediana = statistics.median(vals) if len(vals) >= 4 else None
    mult = ctx.parametros.get("multiplo_extraordinario", 2.5)
    suspeito = lambda x: x.extraordinario is None and mediana is not None and float(x.valor) > mult * mediana  # noqa: E731
    recorrente = [x for x in provs if x.extraordinario is not True and not suspeito(x)]
    if any(suspeito(x) for x in provs if x.data_com > janela):
        obs.append("Provento acima de 2,5x a mediana sem classificação documental: excluído por prudência até a confirmação.")
    anos = list(range(ref.year - 5, ref.year))
    cob5, cob12 = a.coberto(date(ref.year - 5, 1, 1), ref), a.coberto(ref - timedelta(days=365), ref)
    por_ano = {ano: sum(float(x.valor) for x in recorrente if x.data_com.year == ano) for ano in anos}
    if provs or cob5:
        ind["anos_com_proventos_5a"] = sum(1 for ano in anos if por_ano[ano] > 0)
        if not cob5 and ind["anos_com_proventos_5a"] < 5:
            obs.append("Anos com proventos é um limite inferior: a fonte não tem cobertura comprovada para este ativo.")
    else:
        ind["anos_com_proventos_5a"] = None
    preco = float(cot[-1].fechamento) if cot else None
    soma12 = sum(float(x.valor) for x in recorrente if x.data_com > ref - timedelta(days=365))
    ind["dy_recorrente_12m_pct"] = _r(soma12 / preco * 100) if preco and (provs or cob12) else None
    ind["regularidade_proventos_cv"] = _r(_cv([por_ano[x] for x in anos]), 3) if (cob5 or all(por_ano[x] > 0 for x in anos)) and provs else None
    if a.eventos_12m:
        obs.append("Evento corporativo nos últimos 12 meses: proventos por ação podem estar em bases diferentes.")

    # ---- fundamentos (DFP)
    exercicios = sorted(a.contas)
    ult = a.contas[exercicios[-1]] if exercicios else {}
    ultimos5 = [a.contas[x] for x in exercicios if x >= ref.year - 5][-5:]
    lucros = [_f(c.get("lucro")) for c in ultimos5]
    lucros_ok = len(lucros) == 5 and all(v is not None for v in lucros)
    ind["exercicios_lucro_positivo_5a"] = sum(1 for v in lucros if v and v > 0) if lucros_ok else None
    ind["variabilidade_lucro_cv"] = _r(_cv([v for v in lucros if v is not None]), 3) if lucros_ok else None
    if lucros_ok and ind["variabilidade_lucro_cv"] is None:
        ind["variabilidade_lucro_cv"] = 99.0  # lucro médio <= 0: variação máxima (dado existe e é ruim, não ausente)
    pl, lucro = _f(ult.get("pl")), _f(ult.get("lucro"))
    ebit, desp = _f(ult.get("ebit")), _f(ult.get("despesa_financeira"))
    divida, caixa, da = _f(ult.get("divida")), _f(ult.get("caixa")), _f(ult.get("depreciacao"))
    dl = divida - caixa if divida is not None and caixa is not None else None
    ebitda = ebit + abs(da) if ebit is not None and da is not None else None
    ind["roe_pct"] = _r(lucro / pl * 100) if lucro is not None and pl and pl > 0 else None
    capital = (pl + dl) if pl is not None and dl is not None else None
    ind["roic_pct"] = _r(ebit * (1 - ALIQUOTA_NOMINAL_IR) / capital * 100) if ebit is not None and capital and capital > 0 else None
    if ebitda is not None and dl is not None:
        ind["divida_liquida_ebitda"] = _r(dl / ebitda) if ebitda > 0 else 99.0  # EBITDA <= 0: pior faixa
    else:
        ind["divida_liquida_ebitda"] = None
    if ebit is not None and desp is not None:
        ind["cobertura_juros"] = _r(ebit / abs(desp)) if desp != 0 else 99.0
    else:
        ind["cobertura_juros"] = None
    fcos = [_f(c.get("fco")) for c in ultimos5]
    ind["anos_fco_positivo_5a"] = sum(1 for v in fcos if v and v > 0) if len(fcos) == 5 and all(v is not None for v in fcos) else None
    fco, capex, receita = _f(ult.get("fco")), _f(ult.get("capex")), _f(ult.get("receita"))
    ind["margem_fcl_pct"] = _r((fco - capex) / receita * 100) if fco is not None and capex is not None and receita and receita > 0 else None
    pls = [_f(c.get("pl")) for c in ultimos5]
    ind["crescimento_pl_5a_pct"] = (_r(((pls[-1] / pls[0]) ** (1 / 4) - 1) * 100)
                                    if len(pls) == 5 and pls[0] and pls[-1] and pls[0] > 0 and pls[-1] > 0 else None)
    for k in ("basileia_pct", "inadimplencia_90d_pct", "solvencia_indice"):
        ind[k] = _r(_f(a.regulatorios.get(k)), 3)

    # ---- valuation (múltiplos; preço unitário nunca é critério)
    mcap, metodo = None, None
    partes = [(q, a.precos_classes.get(k)) for k, q in (("ON", a.acoes_on), ("PN", a.acoes_pn)) if q]
    if partes and all(px is not None for _, px in partes):
        mcap, metodo = sum(float(q) * float(px) for q, px in partes), "por_classe"  # type: ignore[arg-type]
    elif preco and a.acoes_circulacao:
        mcap, metodo = preco * float(a.acoes_circulacao), "estimado"
    ind["valor_mercado_metodo"] = metodo
    ind["preco_lucro"] = _r(mcap / lucro) if mcap and lucro else None
    ind["ev_ebitda"] = _r((mcap + dl) / ebitda) if mcap and dl is not None and ebitda else None
    ind["preco_valor_patrimonial"] = _r(mcap / pl) if mcap and pl else None
    if metodo == "estimado":
        obs.append("Valor de mercado ESTIMADO: todas as ações ao preço deste código (falta a cotação de alguma classe).")
    ind["segmento_governanca"] = a.segmento_governanca
    ind["free_float_pct"] = _r(_f(a.free_float_pct))
    return ind, obs


def categoria(a: DadosScore) -> tuple[str | None, str | None]:
    if a.categoria_contabil:
        return a.categoria_contabil, None
    if a.setor and any(s in a.setor.lower() for s in SETORES_FINANCEIROS):
        return None, "Setor financeiro sem categoria contábil (banco/seguradora) informada: critérios próprios não aplicados."
    if a.setor:
        return "nao_financeira", "Categoria contábil presumida pelo setor (não financeira)."
    return None, "Sem setor nem categoria contábil: critérios dependentes da categoria não avaliados."


ORDEM_CLASSIFICACAO = ("excelente", "alta", "moderada", "atencao", "baixa", "incompativel")


def periodo_esperado(ref: date, prazos: dict[str, int], especiais: dict[date, date | None] | None = None) -> date | None:
    """Fim do período mais recente cujo prazo de entrega já passou (ITR: 45 dias após o trimestre; DFP: 3 meses),
    respeitando prorrogações (prazo especial) e dispensas (None) do calendário regulatório do emissor."""
    especiais = especiais or {}
    candidatos = []
    for ano in (ref.year - 2, ref.year - 1, ref.year):
        for mes, dia in ((3, 31), (6, 30), (9, 30)):
            fim = date(ano, mes, dia)
            candidatos.append((fim, fim + timedelta(days=prazos["itr_dias"])))
        # DFP: até o último dia do N-ésimo mês do ano seguinte (3 → 31/03)
        candidatos.append((date(ano, 12, 31), date(ano + 1, prazos["dfp_meses"] + 1, 1) - timedelta(days=1)))
    vencidos = []
    for fim, prazo in candidatos:
        if fim in especiais:
            if especiais[fim] is None:  # dispensado
                continue
            prazo = especiais[fim]
        if prazo <= ref:
            vencidos.append(fim)
    return max(vencidos, default=None)


def impedimentos_de(a: DadosScore, p: dict[str, Any]) -> list[tuple[str, str]]:
    """Impedimentos graves → (chave, rótulo). Atuam como teto de classificação e tiram o ativo dos rankings."""
    out = []
    pl = a.contas[max(a.contas)].get("pl") if a.contas else None
    sit = (a.situacao_emissor or "").lower()
    if pl is not None and pl < 0:
        out.append("pl_negativo")
    if "recupera" in sit:
        out.append("recuperacao_judicial")
    if any(x in sit for x in ("liquida", "falência", "falencia", "insolv")):
        out.append("insolvencia_liquidacao")
    if a.suspensa:
        out.append("negociacao_suspensa")
    return [(k, p["impedimentos"][k]["rotulo"]) for k in out]


def classificacao_efetiva(matematica: str, impedimentos: list[str], p: dict[str, Any]) -> str:
    tetos = [p["impedimentos"][k]["teto"] for k in impedimentos]
    if "inelegivel" in tetos:
        return "inelegivel"
    pior = max([ORDEM_CLASSIFICACAO.index(matematica)] + [ORDEM_CLASSIFICACAO.index(t) for t in tetos])
    return ORDEM_CLASSIFICACAO[pior]


def indicadores_setor(todos: dict[str, tuple[DadosScore, dict[str, Any]]], minimo: int) -> dict[str, dict[str, Any]]:
    """Estabilidade setorial objetiva: mediana da volatilidade e da variação do lucro das empresas do mesmo setor
    (só setores com pelo menos `minimo` empresas com dado). Nada de nota fixa por percepção."""
    grupos: dict[str, list[dict[str, Any]]] = {}
    for a, ind in todos.values():
        if a.setor and a.tipo_ativo == "acao":
            grupos.setdefault(a.setor, []).append(ind)
    out = {}
    for setor, inds in grupos.items():
        vols = [i["vol_1a_pct"] for i in inds if i.get("vol_1a_pct") is not None]
        cvs = [i["variabilidade_lucro_cv"] for i in inds if i.get("variabilidade_lucro_cv") is not None]
        out[setor] = {"setor_vol_mediana_pct": _r(statistics.median(vols)) if len(vols) >= minimo else None,
                      "setor_variabilidade_lucro_cv": _r(statistics.median(cvs), 3) if len(cvs) >= minimo else None,
                      "setor_empresas": len(inds)}
    return out


def _avaliar_componentes(comp: dict[str, int], criterios: dict[str, dict[str, Any]], ind: dict[str, Any], p: dict[str, Any]):
    """Soma componentes que podem ser critérios do Werner Score (usam a composição do critério) ou indicadores
    isolados. Devolve (pontos comprovados, cobertura em pontos, detalhe, cobertura por componente %)."""
    pontos = cob = 0.0
    detalhe, cob_por = [], {}
    for nome, peso in comp.items():
        if nome in criterios:
            d = criterios[nome]
            c = d["cobertura_pct"] / 100
            n = d["nota"]
            pts = peso * c * (n or 0) / 100
        else:
            n = nota(nome, ind.get(nome), p)
            c = 1.0 if n is not None else 0.0
            pts = peso * (n or 0) / 100
        pontos += pts
        cob += peso * c
        cob_por[nome] = round(c * 100, 1)
        detalhe.append({"componente": nome, "rotulo": ROTULO_INDICADOR.get(nome, nome), "peso": peso, "nota": n,
                        "cobertura_pct": round(c * 100, 1), "pontos": round(pts, 2)})
    return pontos, cob, detalhe, cob_por


# ---------------------------------------------------------------- score
def pontuar(a: DadosScore, ind: dict[str, Any], obs: list[str], ctx: Contexto) -> dict[str, Any]:
    p = ctx.parametros
    ref = ctx.data_referencia
    cat, aviso_cat = categoria(a)
    motivos: list[str] = list(obs)
    if aviso_cat:
        motivos.append(aviso_cat)
    imp = impedimentos_de(a, p)
    impedimentos = [r for _, r in imp]
    out: dict[str, Any] = {"ticker": a.ticker, "data_referencia": ref, "categoria_contabil": cat, "pesos": p["pesos"], "impedimentos": impedimentos,
                           "motivos": motivos, "componentes": {}, "fontes": {}, "subscores": {}, "elegivel_ranking": False,
                           "classificacao_matematica": None}
    if a.tipo_ativo != "acao":
        motivos.insert(0, "FII, ETF e BDR: metodologia própria pendente.")
        return {**out, "score": None, "cobertura": 0, "pontuacao_maxima_possivel": None, "situacao": "nao_calculado", "classificacao": None, "definitivo": False}

    for crit in CRITERIOS:
        peso = p["pesos"][crit]
        comp = p["composicao"][crit]
        pesos_ind = comp.get("todas") or (comp.get(cat) if cat else None)
        detalhe: dict[str, Any] = {"peso": peso, "indicadores": [], "cobertura_pct": 0.0, "nota": None, "pontos": 0.0}
        if crit == "governanca":
            detalhe["rotulo"] = "Governança — avaliação preliminar"
        if not pesos_ind:
            detalhe["motivo"] = "Categoria contábil não definida."
        else:
            soma_w = soma_wn = 0.0
            for nome, w in pesos_ind.items():
                v = ind.get(nome)
                n = nota(nome, v, p)
                detalhe["indicadores"].append({"indicador": nome, "rotulo": ROTULO_INDICADOR[nome], "valor": v, "peso": w, "nota": n,
                                               "fonte": FONTE_INDICADOR[nome], "data": ref.isoformat()})
                out["fontes"][nome] = FONTE_INDICADOR[nome]
                if n is not None:
                    soma_w += w
                    soma_wn += w * n
            total_w = sum(pesos_ind.values())
            detalhe["cobertura_pct"] = round(soma_w / total_w * 100, 1)
            detalhe["nota"] = round(soma_wn / soma_w, 1) if soma_w else None
            detalhe["pontos"] = round(peso * soma_wn / total_w / 100, 2)  # sem redistribuir o peso ausente
        out["componentes"][crit] = detalhe

    comprovado, cobertura, _, cob_por = _avaliar_componentes(p["pesos"], out["componentes"], ind, p)
    out["cobertura"] = round(cobertura, 2)
    out["score"] = round(comprovado, 2)
    out["pontuacao_maxima_possivel"] = round(comprovado + (100 - cobertura), 2)

    # ---- condições comuns (dados em dia, fontes, divergência)
    gerais: list[str] = []
    ultima_cot = max((c.data for c in a.cotacoes if c.data <= ref), default=None)
    if ultima_cot is None or sum(1 for d in ctx.pregoes if ultima_cot < d <= ref) > p["defasagem_max_pregoes"]:
        gerais.append("Cotação desatualizada (mais de 3 pregões).")
    esperado = periodo_esperado(ref, p.get("prazos_publicacao", {"itr_dias": 45, "dfp_meses": 3}), a.prazos_especiais)
    ultimo_pub = max((x for x in (a.ultimo_periodo, a.ultimo_exercicio) if x), default=None)
    if ultimo_pub is None or (esperado is not None and ultimo_pub < esperado):
        gerais.append("Demonstrações desatualizadas: o último período esperado " + (f"({esperado.strftime('%d/%m/%Y')}) " if esperado else "") + "não foi publicado.")
    nao_aprovadas = [f for f in ("b3_cotahist", "cvm_dfp") if ctx.fontes.get(f) != "aprovada"]
    if nao_aprovadas:
        gerais.append(f"Fonte ainda não aprovada: {', '.join(nao_aprovadas)}.")
    motivos.extend(gerais)

    min_ess = p.get("cobertura_minima_essencial_pct", 0)
    fracos = [c for c in p["essenciais"] if cob_por[c] < max(min_ess, 0.1)]
    situacao = "definitivo"
    if gerais:
        situacao = "provisorio"
    if fracos:
        situacao = "provisorio"
        motivos.append(f"Critério essencial sem cobertura suficiente (mínimo {min_ess}% dentro do critério): " + ", ".join(fracos).replace("_", " ") + ".")
    if cobertura < p["cobertura_definitivo_pct"]:
        situacao = "provisorio"
        motivos.append(f"Cobertura de {cobertura:.0f}% (mínimo {p['cobertura_definitivo_pct']}% para definitivo).")
    if a.qualidade_divergente:
        situacao = "em_conferencia"
        motivos.insert(0, "Divergência relevante entre fontes: em conferência.")
    if cobertura < p["cobertura_minima_calculo_pct"]:
        out.update(situacao="nao_calculado", score=None, pontuacao_maxima_possivel=None, classificacao=None, definitivo=False)
        motivos.insert(0, f"Dados insuficientes para calcular (cobertura {cobertura:.0f}%).")
    else:
        mat = classificar(comprovado, p)
        efetiva = classificacao_efetiva(mat, [k for k, _ in imp], p) if "impedimentos" in p else mat
        if efetiva != mat:
            motivos.append(f"Classificação matemática {mat}; efetiva {efetiva} pelo impedimento: " + " ".join(impedimentos))
        out.update(situacao=situacao, classificacao_matematica=mat, classificacao=efetiva, definitivo=situacao == "definitivo",
                   elegivel_ranking=situacao == "definitivo" and not imp)
    if imp:
        motivos.append("Fora dos rankings por impedimento grave.")

    # ---- sub-scores (mesmos indicadores e faixas, pesos próprios)
    for tipo, cfg in p.get("subscores", {}).items():
        out["subscores"][tipo] = subscore(tipo, cfg, out, ind, cob_por, gerais, a, [k for k, _ in imp], p)
    return out


def subscore(tipo: str, cfg: dict[str, Any], geral: dict[str, Any], ind: dict[str, Any], cob_crit: dict[str, float], gerais: list[str],
             a: DadosScore, imp: list[str], p: dict[str, Any]) -> dict[str, Any]:
    pontos, cob, detalhe, cob_por = _avaliar_componentes(cfg["componentes"], geral["componentes"], ind, p)
    motivos = list(gerais)
    min_ess = p.get("cobertura_minima_essencial_pct", 70)
    fracos = [c for c in cfg["essenciais"] if cob_por[c] < (min_ess if c in geral["componentes"] else 100)]
    situacao = "definitivo"
    if gerais or fracos or cob < p["cobertura_definitivo_pct"]:
        situacao = "provisorio"
    if fracos:
        motivos.append("Componente essencial sem cobertura suficiente: " + ", ".join(ROTULO_INDICADOR.get(c, c) for c in fracos).replace("_", " ") + ".")
    if cob < p["cobertura_definitivo_pct"]:
        motivos.append(f"Cobertura de {cob:.0f}% (mínimo {p['cobertura_definitivo_pct']}%).")
    if a.qualidade_divergente:
        situacao = "em_conferencia"
    req_ok = True
    for chave, minimo in cfg.get("requisitos", {}).items():
        nome = {"liquidez_3m_min_rs": "liquidez_3m_rs", "frequencia_min_pct": "frequencia_negociacao_pct"}[chave]
        v = ind.get(nome)
        if v is None or v < minimo:
            req_ok = False
            motivos.append(f"Requisito de elegibilidade não atendido: {'liquidez média 3 meses' if 'liquidez' in chave else 'frequência de negociação'} "
                           f"({'sem dado' if v is None else v}) abaixo de {minimo}.")
    r = {"tipo": tipo, "componentes": detalhe, "cobertura": round(cob, 2), "impedimentos": geral["impedimentos"], "motivos": motivos}
    if cob < p["cobertura_minima_calculo_pct"]:
        return {**r, "situacao": "nao_calculado", "score": None, "pontuacao_maxima_possivel": None, "classificacao_matematica": None,
                "classificacao": None, "elegivel_ranking": False}
    mat = classificar(pontos, p)
    ef = classificacao_efetiva(mat, imp, p)
    return {**r, "situacao": situacao, "score": round(pontos, 2), "pontuacao_maxima_possivel": round(pontos + 100 - cob, 2),
            "classificacao_matematica": mat, "classificacao": ef, "elegivel_ranking": situacao == "definitivo" and not imp and req_ok}


def executar_score(ativos: list[DadosScore], ctx: Contexto) -> dict[str, Any]:
    calculados = {a.ticker: (a, *indicadores(a, ctx)) for a in ativos}
    setores = indicadores_setor({t: (a, ind) for t, (a, ind, _) in calculados.items()}, ctx.parametros["setor_minimo_empresas"])
    representativo = ctx.parametros.get("setor_representativo_empresas", 0)
    resultados = []
    for a, ind, obs in calculados.values():
        st = setores.get(a.setor or "", {"setor_vol_mediana_pct": None, "setor_variabilidade_lucro_cv": None, "setor_empresas": 0})
        ind.update({k: v for k, v in st.items() if k != "setor_empresas"})
        if st.get("setor_vol_mediana_pct") is not None and st["setor_empresas"] < representativo:
            obs.append(f"Setor com {st['setor_empresas']} empresas: baixa representatividade da estabilidade setorial.")
        r = pontuar(a, ind, obs, ctx)
        r["indicadores"] = ind
        resultados.append(r)
    ultimo = max((d for d in ctx.pregoes if d <= ctx.data_referencia), default=None)
    status, obs_exec = "valido", []
    if ultimo is None:
        status, obs_exec = "falha", ["Sem cotações para a data."]
    elif sum(1 for i in range(1, (ctx.data_referencia - ultimo).days + 1) if (ultimo + timedelta(days=i)).weekday() < 5) > ctx.parametros["defasagem_max_pregoes"]:
        status = "defasado"
        obs_exec.append(f"Último pregão com dados: {ultimo.isoformat()}.")
    return {"data_referencia": ctx.data_referencia, "status": status, "observacoes": " ".join(obs_exec) or None,
            "universo": len(resultados), "resultados": resultados}
