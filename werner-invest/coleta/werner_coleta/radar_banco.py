"""Leitura dos dados de mercado e gravação do Radar (rotina "radar", 23h, depois das cotações).

Só roda se a coleta de cotações do dia terminou com sucesso; senão não grava nada e o app continua mostrando o
último Radar válido com a defasagem sinalizada (revisão do ChatGPT, v0.9.0). Usa as funções sem look-ahead.
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal

from .base import log
from .radar import Contexto, Cotacao, DadosAtivo, ProventoPublico, executar_radar


def carregar(conn, ref: date, classe: type[DadosAtivo] = DadosAtivo) -> tuple[list[DadosAtivo], Contexto, str]:
    with conn.cursor() as cur:
        cur.execute("select versao, parametros from public.radar_parametros where vigente")
        versao, parametros = cur.fetchone()
        cur.execute("select id, situacao from public.fontes_dados")
        fontes = dict(cur.fetchall())
        inicio = ref - timedelta(days=6 * 366)
        cur.execute("""select a.ticker, a.tipo_ativo, e.setor, e.situacao_emissor, a.negociacao_suspensa, a.cnpj_emissor
                       from public.mercado_ativos a left join public.mercado_emissores e on e.cnpj = a.cnpj_emissor
                       where a.fim_negociacao is null or a.fim_negociacao >= %s""", (ref - timedelta(days=30),))
        ativos = {t: classe(ticker=t, tipo_ativo=tp, setor=st, situacao_emissor=se, suspensa=su) for t, tp, st, se, su, _ in cur.fetchall()}
        cur.execute("select a.ticker, a.cnpj_emissor from public.mercado_ativos a where a.cnpj_emissor is not null")
        cnpj_de = dict(cur.fetchall())
        cur.execute("""select ticker, data, fechamento, fechamento_ajustado, volume_financeiro, status_qualidade
                       from public.mercado_cotacoes where data between %s and %s order by ticker, data""", (inicio, ref))
        pregoes: set[date] = set()
        for t, d, f, aj, vol, q in cur.fetchall():
            pregoes.add(d)
            if t in ativos:
                ativos[t].cotacoes.append(Cotacao(d, f, aj, vol))
                if q == "divergente" and d > ref - timedelta(days=30):
                    ativos[t].qualidade_divergente = True
        cur.execute("""select ticker, data_com, valor_por_cota, situacao, extraordinario from public.proventos_conhecidos_em(%s)
                       where data_com > %s and tipo not in ('amortizacao', 'restituicao_capital')""", (ref, ref - timedelta(days=6 * 366)))
        for t, dc, v, s, ex in cur.fetchall():
            if t in ativos:
                ativos[t].proventos.append(ProventoPublico(dc, v, s, ex))
        cur.execute("""select ticker from public.mercado_eventos where data_com > %s and data_com <= %s
                       and tipo_evento in ('desdobramento', 'grupamento', 'bonificacao')""", (ref - timedelta(days=365), ref))
        for (t,) in cur.fetchall():
            if t in ativos:
                ativos[t].eventos_12m = True
        # lucro líquido (DRE 3.11) e patrimônio líquido (BPP 2.03), consolidados, versão vigente na data (sem look-ahead)
        cur.execute("""select cnpj, extract(year from data_referencia)::int, conta, valor, escala from public.fundamentos_em(%s)
                       where documento = 'DFP' and consolidado and ordem_exercicio = 'ÚLTIMO' and conta in ('3.11', '2.03')""", (ref,))
        por_cnpj: dict[str, dict] = defaultdict(lambda: {"lucros": {}, "pl": None, "pl_ano": 0})
        for cnpj, ano, conta, valor, escala in cur.fetchall():
            v = None if valor is None else Decimal(valor) * (1000 if escala == "MIL" else 1)
            if conta == "3.11":
                por_cnpj[cnpj]["lucros"][ano] = v
            elif ano >= por_cnpj[cnpj]["pl_ano"]:
                por_cnpj[cnpj]["pl"], por_cnpj[cnpj]["pl_ano"] = v, ano
        for t, a in ativos.items():
            c = cnpj_de.get(t)
            if c and c in por_cnpj:
                a.lucros, a.patrimonio_liquido = por_cnpj[c]["lucros"], por_cnpj[c]["pl"]
        # cobertura de proventos COMPROVADA (revisão v0.10.0): só nela a ausência de registro vale como "não pagou"
        cur.execute("""select c.ticker, c.inicio, c.fim from public.mercado_cobertura_proventos c
                       join public.fontes_dados f on f.id = c.fonte_id where f.situacao = 'aprovada' and c.comprovado_em <= %s""", (ref,))
        for t, i, f in cur.fetchall():
            if t in ativos:
                ativos[t].cobertura_proventos.append((i, f))
        cur.execute("select data, valor from public.mercado_indices where indice = 'IBOV' and data between %s and %s order by data", (inicio, ref))
        ibov = cur.fetchall() if fontes.get("b3_indices") == "aprovada" else None
    return list(ativos.values()), Contexto(ref, sorted(pregoes), parametros, fontes, ibov or None), versao


def cotacoes_do_dia_ok(conn, ref: date) -> bool:
    with conn.cursor() as cur:
        cur.execute("""select 1 from public.atualizacoes_mercado where rotina = 'cotacoes' and status in ('sucesso', 'parcial')
                       and concluido_em::date >= %s limit 1""", (ref,))
        return cur.fetchone() is not None


def gravar_radar(conn, res: dict, versao: str, parametros: dict, fontes: dict) -> int:
    with conn.cursor() as cur:
        cur.execute("""insert into public.radar_execucoes (data_referencia, versao_parametros, parametros, fontes, ultimo_pregao, status, observacoes, universo)
                       values (%s, %s, %s, %s, %s, %s, %s, %s)
                       on conflict (data_referencia, versao_parametros) do update set fontes = excluded.fontes, ultimo_pregao = excluded.ultimo_pregao,
                         status = excluded.status, observacoes = excluded.observacoes, universo = excluded.universo
                       returning id""",
                    (res["data_referencia"], versao, json.dumps(parametros), json.dumps(fontes), res["ultimo_pregao"], res["status"], res["observacoes"], res["universo"]))
        exec_id = cur.fetchone()[0]
        for r in res["resultados"]:
            cur.execute("""insert into public.radar_resultados (execucao_id, ticker, tipo_ativo, situacao, grupos, indicadores, criterios, motivos, sinais)
                           values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                           on conflict (execucao_id, ticker) do update set situacao = excluded.situacao, grupos = excluded.grupos,
                             indicadores = excluded.indicadores, criterios = excluded.criterios, motivos = excluded.motivos, sinais = excluded.sinais""",
                        (exec_id, r["ticker"], r["tipo_ativo"], r["situacao"], r["grupos"], json.dumps(r["indicadores"]), json.dumps(r["criterios"]),
                         r["motivos"], r["sinais"]))
    return exec_id


def rodar(conn, ref: date) -> dict:
    if not cotacoes_do_dia_ok(conn, ref):
        log.warning("cotações do dia não concluídas: Radar não recalculado (vale o último válido, com defasagem)")
        return {"radar": "mantido", "motivo": "cotações do dia ausentes"}
    ativos, ctx, versao = carregar(conn, ref)
    res = executar_radar(ativos, ctx)
    exec_id = gravar_radar(conn, res, versao, ctx.parametros, ctx.fontes)
    conn.commit()
    return {"radar": exec_id, "status": res["status"], "universo": res["universo"],
            "principal": sum(1 for r in res["resultados"] if "dividendos_estabilidade" in r["grupos"])}
