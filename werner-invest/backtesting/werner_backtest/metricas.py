"""Métricas do backtesting. Indicador sem histórico suficiente ou sem premissa atendida fica None, com o motivo.

Mínimos: anualizações, XIRR, Sharpe e Sortino exigem 252 retornos diários; volatilidade exige 60.
Rentabilidade pelo método da cota (TWR), que neutraliza os aportes; XIRR mede o dinheiro do investidor.
"""
from __future__ import annotations

import math
from datetime import date

from .dados import BaseHistorica
from .motor import Resultado

MIN_ANUAL = 252
MIN_VOL = 60


def _xirr(fluxos: list[tuple[date, float]]) -> float | None:
    if not any(v < 0 for _, v in fluxos) or not any(v > 0 for _, v in fluxos):
        return None
    d0 = min(d for d, _ in fluxos)

    def vpl(t):
        return sum(v / (1 + t) ** ((d - d0).days / 365) for d, v in fluxos)
    lo, hi = -0.99, 10.0
    if vpl(lo) * vpl(hi) > 0:
        return None
    for _ in range(200):
        mid = (lo + hi) / 2
        if vpl(lo) * vpl(mid) <= 0:
            hi = mid
        else:
            lo = mid
    return (lo + hi) / 2


def retornos_diarios(res: Resultado) -> list[tuple[date, float]]:
    out = []
    pat = res.patrimonio
    for i in range(1, len(pat)):
        ant = pat[i - 1]["total"]
        if ant <= 0:
            continue
        out.append((pat[i]["data"], (pat[i]["total"] - pat[i]["fluxo"]) / ant - 1))
    return out


def _ipca_periodo(base: BaseHistorica, a: date, b: date) -> float | None:
    f = 1.0
    y, m = a.year, a.month
    while (y, m) <= (b.year, b.month):
        v = base.ipca_mensal.get((y, m))
        if v is None:
            return None
        f *= 1 + v
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return f - 1


def _meses(a: date, b: date) -> int:
    return (b.year - a.year) * 12 + b.month - a.month + 1


def calcular(res: Resultado, base: BaseHistorica) -> dict:
    ops = res.operacoes
    compras = [o for o in ops if o["tipo"] in ("compra", "compra_indice") and o["situacao"] in ("executada", "parcial")]
    vendas = [o for o in ops if o["tipo"] == "venda_deslistagem"]
    out: dict = {
        "situacao": "calculado", "motivos": [],
        "compras": len(compras), "valor_compras": round(sum(o["valor"] for o in compras), 2),
        "vendas": len(vendas), "valor_vendas": round(sum(o["valor"] for o in vendas), 2),
        "ordens_nao_executadas": sum(1 for o in ops if o["situacao"] == "nao_executada"),
        "decisoes": len(res.decisoes), "decisoes_sem_compra": sum(1 for x in res.decisoes if x["resultado"] == "aportar_rf"),
        # premissa D-082: cada uso da flexibilização de carteira em formação fica contado e listado
        "usos_flexibilizacao_formacao": sum(1 for x in res.decisoes if x.get("flexibilizacao_formacao")),
        "custos": {k: round(v, 2) for k, v in res.custos.items()},
        "validacoes": {n: sum(1 for v in res.validacoes if v.nivel == n) for n in ("critica", "aviso", "info")},
    }
    out["custos"]["total"] = round(sum(res.custos.values()), 2)
    renda = [p for p in res.proventos if p["renda"]]
    if res.patrimonio:
        ini0, fim0 = res.patrimonio[0]["data"], res.patrimonio[-1]["data"]
        out["dividendos_liquidos_total"] = round(sum(p["liquido"] for p in renda), 2)
        out["meses"] = _meses(ini0, fim0)
        out["dividendos_media_mensal"] = round(out["dividendos_liquidos_total"] / out["meses"], 2)   # todos os meses, inclusive sem recebimento
    out["situacao"] = res.situacao
    if not res.valido or not res.patrimonio:
        out["situacao"] = "nao_calculado"
        out["motivos"].append("Validação crítica integral (look-ahead, duplicidade, divergência ou estratégia sem referência): execução invalidada.")
        for k in ("dividendos_liquidos_total", "dividendos_media_mensal", "meses"):
            out.pop(k, None)
        return out
    if res.situacao == "parcialmente_calculado":
        out["motivos"].append("Dado ausente que afeta a avaliação do patrimônio: métricas patrimoniais, de retorno, risco e concentração suspensas; "
                              "proventos, custos e operações preservados.")
        return out

    pat = res.patrimonio
    ini, fim = pat[0]["data"], pat[-1]["data"]
    final = pat[-1]["total"]
    aportado = pat[-1]["aportado"]
    retirado = pat[-1]["retirado"]
    out.update(inicio=ini, fim=fim, pregoes=len(pat), patrimonio_final=round(final, 2), total_aportado=round(aportado, 2),
               total_retirado=round(retirado, 2), resultado_investimentos=round(final + retirado - aportado, 2),
               ir_latente_renda_fixa=round(pat[-1]["ir_latente_rf"], 2),
               # patrimônio bruto × líquido de um resgate total hipotético da renda fixa no fim (IR regressivo por lote)
               patrimonio_final_liquido_resgate=round(final - pat[-1]["ir_latente_rf"], 2))
    ipca = _ipca_periodo(base, ini, fim)
    out["ipca_periodo"] = ipca
    out["patrimonio_final_real"] = round(final / (1 + ipca), 2) if ipca is not None else None
    if ipca is None:
        out["motivos"].append("IPCA incompleto no período: valores reais não calculados.")

    rs = retornos_diarios(res)
    n = len(rs)
    twr = math.prod(1 + r for _, r in rs) - 1 if rs else None
    out["retorno_acumulado_twr"] = twr
    out["retorno_anualizado_twr"] = (1 + twr) ** (252 / n) - 1 if twr is not None and n >= MIN_ANUAL else None
    if n < MIN_ANUAL:
        out["motivos"].append(f"Histórico de {n} pregões: anualizações, XIRR, Sharpe e Sortino exigem {MIN_ANUAL}.")
    fl = [(d, -v) for d, v in res.fluxos] + [(fim, final)]
    out["xirr"] = _xirr(fl) if n >= MIN_ANUAL else None
    if n >= MIN_VOL:
        media = sum(r for _, r in rs) / n
        dp = math.sqrt(sum((r - media) ** 2 for _, r in rs) / (n - 1))
        out["volatilidade_anualizada"] = dp * math.sqrt(252)
    else:
        out["volatilidade_anualizada"] = None
        out["motivos"].append(f"Volatilidade exige {MIN_VOL} retornos diários.")

    # drawdown sobre a cota (sem o efeito dos aportes) e tempo de recuperação
    cota, pico, pico_i, max_dd, rec = 1.0, 1.0, 0, 0.0, None
    vale_i = None
    curva = [1.0]
    for _, r in rs:
        cota *= 1 + r
        curva.append(cota)
    pior = (0.0, None, None)
    for i, c in enumerate(curva):
        if c >= pico:
            pico, pico_i = c, i
        dd = c / pico - 1
        if dd < pior[0]:
            pior = (dd, pico_i, i)
    max_dd = pior[0]
    if pior[1] is not None:
        alvo = curva[pior[1]]
        vale_i = pior[2]
        rec = next((j - vale_i for j in range(vale_i, len(curva)) if curva[j] >= alvo), None)
    out["drawdown_maximo"] = max_dd if rs else None
    out["recuperacao_pregoes"] = rec
    out["recuperado"] = rec is not None if max_dd < 0 else None

    cdi = [base.cdi_diario.get(p["data"]) for p in pat[1:]]
    cdi_ac = math.prod(1 + c for c in cdi) - 1 if all(c is not None for c in cdi) else None
    out["cdi_periodo"] = cdi_ac
    if n >= MIN_ANUAL and out["volatilidade_anualizada"] and cdi_ac is not None:
        cdi_an = (1 + cdi_ac) ** (252 / len(cdi)) - 1
        out["sharpe"] = (out["retorno_anualizado_twr"] - cdi_an) / out["volatilidade_anualizada"]
        cdi_d = {p["data"]: base.cdi_diario[p["data"]] for p in pat[1:]}
        neg = [min(0.0, r - cdi_d.get(d, 0.0)) ** 2 for d, r in rs]
        dd_down = math.sqrt(sum(neg) / len(neg)) * math.sqrt(252)
        out["sortino"] = (out["retorno_anualizado_twr"] - cdi_an) / dd_down if dd_down > 0 else None
    else:
        out["sharpe"] = out["sortino"] = None
    ib = base.indices.get("IBOV_TR", {})
    out["ibov_tr_periodo"] = ib[fim] / ib[ini] - 1 if ini in ib and fim in ib else None
    if twr is not None:
        out["excesso_sobre_cdi"] = twr - cdi_ac if cdi_ac is not None else None
        out["excesso_sobre_ipca"] = twr - ipca if ipca is not None else None
        out["excesso_sobre_ibov_tr"] = twr - out["ibov_tr_periodo"] if out["ibov_tr_periodo"] is not None else None


    # concentração, desvio das metas e violações (fechamento de cada mês)
    p = res.config.params
    hhis, max_em, desvios, violacoes = [], 0.0, [], []
    for fm in res.fechamentos_mes:
        cl = fm["classes"]
        tot = sum(cl.values())
        if tot > 0:
            desvios.append(sum(abs(cl[k] / tot * 100 - res.config.metas.get(k, 0)) for k in cl) / 2)
        vs = fm["valores_rv"]
        b = sum(vs.values())
        if b <= 0:
            continue
        mk = fm["mercado"]
        em: dict[str, float] = {}
        se: dict[str, float] = {}
        gr: dict[str, float] = {}
        for t, v in vs.items():
            li = mk.get(t)
            k = f"cnpj:{li.cnpj}" if li and li.cnpj else f"ticker:{t}"
            em[k] = em.get(k, 0) + v
            if li and li.setor:
                se[li.setor] = se.get(li.setor, 0) + v
            if li and li.grupo:
                gr[li.grupo] = gr.get(li.grupo, 0) + v
        hhis.append(sum((v / b) ** 2 for v in em.values()) * 10000)
        max_em = max(max_em, max(v / b * 100 for v in em.values()))
        if b >= p.base_minima_concentracao:
            acoes = {t: v for t, v in vs.items() if not t.startswith("IDX:")}
            motivos = []
            if any(v / b * 100 > p.limite_ativo_pct for v in acoes.values()):
                motivos.append("ativo")
            if any(v / b * 100 > p.limite_emissor_pct for k, v in em.items() if not k.startswith("ticker:IDX:")):
                motivos.append("emissor")
            if any(v / b * 100 > p.limite_setor_pct for v in se.values()):
                motivos.append("setor")
            if any(v / b * 100 > p.limite_grupo_pct for v in gr.values()):
                motivos.append("grupo")
            if motivos:
                violacoes.append({"data": fm["data"], "limites": motivos})
    out["hhi_final"] = round(hhis[-1], 2) if hhis else None
    out["concentracao_maxima_emissor_pct"] = round(max_em, 2) if hhis else None
    out["desvio_medio_metas_pp"] = round(sum(desvios) / len(desvios), 2) if desvios else None
    out["violacoes_limites"] = violacoes
    media_pat = sum(x["total"] for x in pat) / len(pat)
    out["turnover"] = out["valor_vendas"] / media_pat if media_pat > 0 else None
    return out
