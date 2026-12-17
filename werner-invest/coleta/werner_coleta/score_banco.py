"""Leitura dos dados e gravação do Werner Score (rotina "score", 23h30, depois do Radar).

Reaproveita a leitura do Radar (cotações, proventos, cobertura, situação do emissor) e acrescenta as contas da DFP
(versão vigente na data, sem look-ahead), a composição do capital, os indicadores regulatórios e a governança.
Sem cotações do dia, não grava nada: o app mostra o último Score com a defasagem.
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import date
from decimal import Decimal

from .base import log
from .radar_banco import carregar as carregar_radar, cotacoes_do_dia_ok
from .score import DadosScore, executar_score, mapear_contas

CONTAS_SQL = """select cnpj, data_referencia, consolidado, conta, descricao_conta, valor, escala from public.fundamentos_em(%s)
  where documento = 'DFP' and ordem_exercicio = 'ÚLTIMO' and data_referencia >= %s
    and (conta in ('3.01', '3.05', '3.06.02', '3.11', '2.03', '1.01.01', '1.01.02', '2.01.04', '2.02.01', '6.01', '6.02')
         or conta ~ '^[23]\\.[0-9]{2}$' or conta like '6.01.01.%%' or conta like '6.02.%%')"""

CAPITAL_SQL = """select distinct on (cnpj) cnpj, acoes_total, tesouraria_total, acoes_ordinarias, acoes_preferenciais,
    tesouraria_ordinarias, tesouraria_preferenciais from public.mercado_composicao_capital
  where data_publicacao <= %s and acoes_total is not null order by cnpj, data_referencia desc, versao_documento desc"""

REGULATORIOS_SQL = """select distinct on (r.cnpj, r.indicador) r.cnpj, r.indicador, r.valor from public.mercado_indicadores_regulatorios r
  join public.fontes_dados f on f.id = r.fonte_id
  where f.situacao = 'aprovada' and coalesce(r.data_publicacao, r.data_referencia) <= %s and r.status_qualidade = 'valido'
  order by r.cnpj, r.indicador, r.data_referencia desc"""

EMISSORES_SQL = """select a.ticker, a.cnpj_emissor, e.categoria_contabil, e.segmento_governanca, e.free_float_pct, a.especie
  from public.mercado_ativos a join public.mercado_emissores e on e.cnpj = a.cnpj_emissor"""

PRAZOS_SQL = """select cnpj, periodo_fim, prazo, dispensado from public.mercado_prazos_regulatorios order by cnpj nulls first"""

# fim do último período (DFP ou ITR) já publicado na data: para exigir o último ITR esperado (revisão v0.11.0)
PERIODO_SQL = """select cnpj, max(data_referencia) from public.fundamentos_em(%s) group by cnpj"""


def carregar(conn, ref: date) -> tuple[list[DadosScore], object, str]:
    ativos, ctx, _ = carregar_radar(conn, ref, DadosScore)
    por_ticker = {a.ticker: a for a in ativos}
    with conn.cursor() as cur:
        cur.execute("select versao, parametros from public.score_parametros where vigente")
        versao, parametros = cur.fetchone()
        cur.execute(EMISSORES_SQL)
        cnpj_de: dict[str, str] = {}
        governanca_ok = ctx.fontes.get("b3_governanca") == "aprovada"
        precos: dict[str, dict[str, tuple[date, Decimal]]] = defaultdict(dict)  # cnpj → classe → (data, último fechamento)
        for t, cnpj, cat, seg, ff, especie in cur.fetchall():
            if t in por_ticker:
                a = por_ticker[t]
                cnpj_de[t] = cnpj
                a.categoria_contabil = cat
                if governanca_ok:
                    a.segmento_governanca, a.free_float_pct = seg, ff
                classe = "ON" if (especie or "").startswith("ON") else "PN" if (especie or "").startswith("PN") else None
                if classe and a.cotacoes:
                    ult = max(a.cotacoes, key=lambda c: c.data)
                    if classe not in precos[cnpj] or ult.data > precos[cnpj][classe][0]:
                        precos[cnpj][classe] = (ult.data, ult.fechamento)
        cur.execute(CONTAS_SQL, (ref, date(ref.year - 7, 1, 1)))
        brutas: dict[tuple[str, int, bool], list] = defaultdict(list)
        datas: dict[str, date] = {}
        for cnpj, dref, cons, conta, desc, valor, escala in cur.fetchall():
            v = None if valor is None else Decimal(valor) * (1000 if escala == "MIL" else 1)
            brutas[(cnpj, dref.year, cons)].append((conta, desc, v))
            datas[cnpj] = max(datas.get(cnpj, dref), dref)
        contas: dict[str, dict[int, dict]] = defaultdict(dict)
        for (cnpj, ano, cons), linhas in brutas.items():
            # consolidado prevalece; individual só quando a empresa não publica consolidado
            if cons or (cnpj, ano, True) not in brutas:
                contas[cnpj][ano] = mapear_contas(linhas)
        cur.execute(CAPITAL_SQL, (ref,))
        capital, classes = {}, {}
        for c, tot, tes, on, pn, tes_on, tes_pn in cur.fetchall():
            capital[c] = tot - (tes or 0)
            classes[c] = (None if on is None else on - (tes_on or 0), None if pn is None else pn - (tes_pn or 0))
        cur.execute(PERIODO_SQL, (ref,))
        periodo = dict(cur.fetchall())
        cur.execute(PRAZOS_SQL)
        gerais_prazo: dict[date, date | None] = {}
        prazos_cnpj: dict[str, dict[date, date | None]] = defaultdict(dict)
        for cnpj, fim, prazo, dispensado in cur.fetchall():
            (prazos_cnpj[cnpj] if cnpj else gerais_prazo)[fim] = None if dispensado else prazo
        cur.execute(REGULATORIOS_SQL, (ref,))
        regs: dict[str, dict] = defaultdict(dict)
        for cnpj, ind, val in cur.fetchall():
            regs[cnpj][ind] = val
    for t, a in por_ticker.items():
        c = cnpj_de.get(t)
        if c:
            a.contas, a.ultimo_exercicio = contas.get(c, {}), datas.get(c)
            a.acoes_circulacao, a.regulatorios = capital.get(c), regs.get(c, {})
            a.acoes_on, a.acoes_pn = classes.get(c, (None, None))
            a.precos_classes = {k: v for k, (_, v) in precos.get(c, {}).items()}
            a.ultimo_periodo = periodo.get(c)
            a.prazos_especiais = {**gerais_prazo, **prazos_cnpj.get(c, {})}  # o do emissor prevalece sobre o geral
    ctx.parametros = parametros
    return ativos, ctx, versao


SUBSCORE_SQL = """insert into public.mercado_subscores (ticker, data_referencia, versao_metodologia, tipo, execucao_id, score, cobertura,
    pontuacao_maxima_possivel, situacao, classificacao_matematica, classificacao, elegivel_ranking, componentes, impedimentos, motivos)
  values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
  on conflict (ticker, data_referencia, versao_metodologia, tipo) do update set execucao_id = excluded.execucao_id, score = excluded.score,
    cobertura = excluded.cobertura, pontuacao_maxima_possivel = excluded.pontuacao_maxima_possivel, situacao = excluded.situacao,
    classificacao_matematica = excluded.classificacao_matematica, classificacao = excluded.classificacao, elegivel_ranking = excluded.elegivel_ranking,
    componentes = excluded.componentes, impedimentos = excluded.impedimentos, motivos = excluded.motivos, calculado_em = now()"""


def gravar_score(conn, res: dict, versao: str, parametros: dict, fontes: dict) -> int:
    with conn.cursor() as cur:
        cur.execute("""insert into public.score_execucoes (data_referencia, versao_metodologia, parametros, fontes, status, observacoes, universo)
                       values (%s, %s, %s, %s, %s, %s, %s)
                       on conflict (data_referencia, versao_metodologia) do update set fontes = excluded.fontes, status = excluded.status,
                         observacoes = excluded.observacoes, universo = excluded.universo
                       returning id""",
                    (res["data_referencia"], versao, json.dumps(parametros), json.dumps(fontes), res["status"], res["observacoes"], res["universo"]))
        exec_id = cur.fetchone()[0]
        for r in res["resultados"]:
            cur.execute("""insert into public.mercado_scores (ticker, data_referencia, versao_metodologia, score, componentes, pesos, cobertura, definitivo,
                             execucao_id, situacao, pontuacao_maxima_possivel, classificacao, categoria_contabil, impedimentos, motivos, fontes,
                             classificacao_matematica, elegivel_ranking)
                           values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                           on conflict (ticker, data_referencia, versao_metodologia) do update set score = excluded.score,
                             componentes = excluded.componentes, cobertura = excluded.cobertura, definitivo = excluded.definitivo,
                             execucao_id = excluded.execucao_id, situacao = excluded.situacao, pontuacao_maxima_possivel = excluded.pontuacao_maxima_possivel,
                             classificacao = excluded.classificacao, categoria_contabil = excluded.categoria_contabil, impedimentos = excluded.impedimentos,
                             motivos = excluded.motivos, fontes = excluded.fontes, classificacao_matematica = excluded.classificacao_matematica,
                             elegivel_ranking = excluded.elegivel_ranking, calculado_em = now()""",
                        (r["ticker"], res["data_referencia"], versao, r["score"], json.dumps({"criterios": r["componentes"], "indicadores": r["indicadores"]}),
                         json.dumps(r["pesos"]), r["cobertura"], r["definitivo"], exec_id, r["situacao"], r["pontuacao_maxima_possivel"],
                         r["classificacao"], r["categoria_contabil"], r["impedimentos"], r["motivos"], json.dumps(r["fontes"]),
                         r["classificacao_matematica"], r["elegivel_ranking"]))
            for sc in r["subscores"].values():
                cur.execute(SUBSCORE_SQL, (r["ticker"], res["data_referencia"], versao, sc["tipo"], exec_id, sc["score"], sc["cobertura"],
                                           sc["pontuacao_maxima_possivel"], sc["situacao"], sc["classificacao_matematica"], sc["classificacao"],
                                           sc["elegivel_ranking"], json.dumps(sc["componentes"]), sc["impedimentos"], sc["motivos"]))
    return exec_id


def rodar(conn, ref: date) -> dict:
    if not cotacoes_do_dia_ok(conn, ref):
        log.warning("cotações do dia não concluídas: Score não recalculado (vale o último, com defasagem)")
        return {"score": "mantido", "motivo": "cotações do dia ausentes"}
    ativos, ctx, versao = carregar(conn, ref)
    res = executar_score(ativos, ctx)
    exec_id = gravar_score(conn, res, versao, ctx.parametros, ctx.fontes)
    conn.commit()
    por = defaultdict(int)
    for r in res["resultados"]:
        por[r["situacao"]] += 1
    return {"score": exec_id, "status": res["status"], "universo": res["universo"], **por}
