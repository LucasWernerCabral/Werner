"""Janelas (1/3/5/10 anos), calibração × validação, sensibilidade, comparativos e relatório.

Regra: a análise de sensibilidade só MOSTRA o efeito das variações. Nada aqui altera os parâmetros oficiais nem
escolhe automaticamente o conjunto que maximiza o retorno histórico. Prioridade de leitura: risco, preservação,
estabilidade e disciplina.
"""
from __future__ import annotations

import json
from dataclasses import replace
from datetime import date

from . import VERSAO_MOTOR
from .dados import BaseHistorica
from .estrategias import APROXIMACAO_TEORICA, Estrategia
from .metricas import calcular
from .motor import Configuracao, executar, variar
from .sinais import ProvedorSinais

AVISO = ("Backtesting com premissas declaradas (inclusive a confirmação presumida da carteira em formação, D-082, que não "
         "substitui o consentimento expresso do titular no app). Resultado histórico não garante resultado futuro. "
         "Não é recomendação nem consultoria financeira.")


def janelas(base: BaseHistorica, anos=(1, 3, 5, 10)) -> list[dict]:
    """Janelas terminando no último pregão da base. Sem histórico suficiente: indisponível (não encurta a janela)."""
    ps = sorted(base.pregoes)
    if not ps:
        return []
    fim = ps[-1]
    out = []
    for a in anos:
        try:
            ini_alvo = fim.replace(year=fim.year - a)
        except ValueError:  # 29/02
            ini_alvo = fim.replace(year=fim.year - a, day=28)
        cands = [p for p in ps if p > ini_alvo]
        ok = ps[0] <= ini_alvo and cands
        out.append({"anos": a, "inicio": cands[0] if ok else None, "fim": fim, "disponivel": bool(ok)})
    return out


def dividir_calibracao_validacao(base: BaseHistorica, inicio: date, fim: date, fracao=0.7) -> tuple[tuple[date, date], tuple[date, date]]:
    ps = sorted(p for p in base.pregoes if inicio <= p <= fim)
    corte = max(1, int(len(ps) * fracao))
    return (ps[0], ps[corte - 1]), (ps[corte], ps[-1])


def rodar(base, sinais, est, cfg) -> dict:
    lista = sinais.sinais if isinstance(sinais, ProvedorSinais) else sinais
    r = executar(base, ProvedorSinais(list(lista)), est, cfg)
    return {"resultado": r, "metricas": calcular(r, base)}


def calibracao_validacao(base, sinais, est, cfg, fracao=0.7) -> dict:
    (a1, b1), (a2, b2) = dividir_calibracao_validacao(base, cfg.inicio, cfg.fim, fracao)
    return {"calibracao": rodar(base, sinais, est, replace(cfg, inicio=a1, fim=b1)),
            "validacao": rodar(base, sinais, est, replace(cfg, inicio=a2, fim=b2)),
            "nota": "Os parâmetros são os oficiais nos dois períodos; a validação não foi usada para escolher nada."}


def grade_sensibilidade(cfg: Configuracao) -> list[tuple[str, Configuracao]]:
    p = cfg.params
    g = [("oficial", cfg)]
    for v in (250.0, 1000.0):
        g.append((f"aporte R$ {v:.0f}", variar(cfg, aporte_mensal=v)))
    for d in (-5, 5):
        g.append((f"mínimos {d:+d}", variar(cfg, p_minimo_werner=p.minimo_werner + d, p_minimo_dividend=p.minimo_dividend + d,
                                             p_minimo_stability=p.minimo_stability + d, p_minimo_safety=p.minimo_safety + d)))
    g.append(("custos elevados", variar(cfg, p_taxa_b3_pct=p.taxa_b3_pct * 3, p_custo_fixo_por_ordem=10.0)))
    g.append(("reinvestimento desligado" if cfg.reinvestir else "reinvestimento ligado", variar(cfg, reinvestir=not cfg.reinvestir)))
    for d in (-5, 5):
        g.append((f"limites de concentração {d:+d}", variar(cfg, p_limite_ativo_pct=p.limite_ativo_pct + d, p_limite_emissor_pct=p.limite_emissor_pct + d,
                                                             p_limite_setor_pct=p.limite_setor_pct + d, p_limite_grupo_pct=p.limite_grupo_pct + d)))
    for v in (5000.0, 20000.0):
        if v != p.base_minima_concentracao:
            g.append((f"limite de formação R$ {v:.0f}", variar(cfg, p_base_minima_concentracao=v)))
    for n, nome in ((10, "10º pregão"), (-1, "último pregão")):
        if n != cfg.pregao_do_aporte:
            g.append((f"aporte no {nome} do mês", variar(cfg, pregao_do_aporte=n)))
    g.append(("aporte corrigido pelo IPCA" if not cfg.corrigir_ipca else "aporte nominal", variar(cfg, corrigir_ipca=not cfg.corrigir_ipca)))
    return g


def sensibilidade(base, sinais, est, cfg) -> list[dict]:
    out = []
    for nome, c in grade_sensibilidade(cfg):
        m = rodar(base, sinais, est, c)["metricas"]
        out.append({"cenario": nome, "situacao": m["situacao"], "patrimonio_final": m.get("patrimonio_final"), "retorno_acumulado_twr": m.get("retorno_acumulado_twr"),
                    "drawdown_maximo": m.get("drawdown_maximo"), "volatilidade_anualizada": m.get("volatilidade_anualizada"),
                    "dividendos_media_mensal": m.get("dividendos_media_mensal"), "violacoes": len(m.get("violacoes_limites", [])),
                    "custos_total": m["custos"]["total"], "usos_flexibilizacao_formacao": m["usos_flexibilizacao_formacao"]})
    return out


def comparativo(execucoes: list[dict]) -> list[dict]:
    """Uma linha por estratégia, na ordem recebida. Sem ranking automático por retorno. Confere que todas receberam os
    mesmos aportes nas mesmas datas (premissa de equivalência)."""
    out = []
    ref = [tuple(x for x in e["resultado"].fluxos if x[1] > 0) for e in execucoes[:1]]
    for e in execucoes:
        r, m = e["resultado"], e["metricas"]
        out.append({"mesmos_aportes": bool(ref) and tuple(x for x in r.fluxos if x[1] > 0) == ref[0], "estrategia": r.estrategia.id, "versao": r.estrategia.versao, "situacao": m["situacao"], "patrimonio_final": m.get("patrimonio_final"),
                    "total_aportado": m.get("total_aportado"), "retorno_acumulado_twr": m.get("retorno_acumulado_twr"), "xirr": m.get("xirr"),
                    "drawdown_maximo": m.get("drawdown_maximo"), "volatilidade_anualizada": m.get("volatilidade_anualizada"),
                    "dividendos_media_mensal": m.get("dividendos_media_mensal"), "hhi_final": m.get("hhi_final"),
                    "violacoes": len(m.get("violacoes_limites", [])), "excesso_sobre_cdi": m.get("excesso_sobre_cdi")})
    return out


def _js(o):
    if isinstance(o, date):
        return o.isoformat()
    if hasattr(o, "__dataclass_fields__"):
        return {k: getattr(o, k) for k in o.__dataclass_fields__}
    raise TypeError(type(o))


def relatorio_json(e: dict) -> str:
    r, m = e["resultado"], e["metricas"]
    return json.dumps({"versao_motor": VERSAO_MOTOR, "hash_execucao": r.hash_execucao, "estrategia": r.estrategia.chave(), "config": r.config.chave(),
                       "metricas": m, "validacoes": r.validacoes, "decisoes": r.decisoes, "operacoes": r.operacoes, "aviso": AVISO},
                      default=_js, ensure_ascii=False, indent=2, sort_keys=True)


def _pct(v):
    return "—" if v is None else f"{v * 100:.2f}%".replace(".", ",")


def _brl(v):
    return "—" if v is None else ("R$ " + f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", "."))


def relatorio_markdown(comp: list[dict], titulo="Comparativo do backtesting") -> str:
    ls = [f"# {titulo}", "", f"Motor {VERSAO_MOTOR}. {AVISO}", "",
          "| Estratégia | Situação | Patrimônio final | Aportado | TWR | XIRR | Drawdown máx. | Volatilidade | Dividendos/mês | HHI | Violações |",
          "|---|---|---|---|---|---|---|---|---|---|---|"]
    for c in comp:
        ls.append(f"| {c['estrategia']} | {c['situacao']} | {_brl(c['patrimonio_final'])} | {_brl(c['total_aportado'])} | {_pct(c['retorno_acumulado_twr'])} | "
                  f"{_pct(c['xirr'])} | {_pct(c['drawdown_maximo'])} | {_pct(c['volatilidade_anualizada'])} | {_brl(c['dividendos_media_mensal'])} | "
                  f"{'—' if c['hhi_final'] is None else round(c['hhi_final'])} | {c['violacoes']} |")
    if not all(c["mesmos_aportes"] for c in comp):
        ls += ["", "ATENÇÃO: as estratégias não receberam os mesmos aportes nas mesmas datas; o comparativo não é equivalente."]
    ls += ["", APROXIMACAO_TEORICA, "", "Leitura: priorizar risco (drawdown, volatilidade, violações) e disciplina antes do retorno. Nenhuma linha é recomendação."]
    return "\n".join(ls) + "\n"
