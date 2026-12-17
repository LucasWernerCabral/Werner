"""Gravação no Supabase/Postgres com o papel restrito "coletor_mercado" (nunca a service_role).

- Upsert idempotente: mesma chave e mesmo hash não muda nada; hash diferente atualiza e soma 1 em versao_registro.
- Cada rotina abre uma linha em atualizacoes_mercado (o índice único impede duas execuções simultâneas) e a fecha
  com sucesso/parcial/falha. Em falha, nada é apagado: vale a última atualização válida.
- Fonte "em_avaliacao" só grava com --permitir-em-avaliacao (validação inicial de formato e licença).
"""
from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Any, Iterator

from .base import Lote, log, sem_segredos

VARIAVEL_CONEXAO = "WERNER_COLETOR_DB_URL"
TABELAS_PERMITIDAS = {"mercado_emissores", "mercado_ativos", "mercado_tickers_historico", "mercado_cotacoes", "mercado_proventos",
                      "mercado_eventos", "mercado_fundamentos", "mercado_indicadores", "mercado_macroeconomia", "mercado_scores", "mercado_indices",
                      "radar_resultados", "mercado_composicao_capital", "mercado_indicadores_regulatorios"}


def conectar():
    url = os.environ.get(VARIAVEL_CONEXAO)
    if not url:
        raise RuntimeError(f"Defina {VARIAVEL_CONEXAO} (GitHub Secrets). Sem ela, use --seco.")
    import psycopg  # dependência só para gravar
    return psycopg.connect(url, autocommit=False, application_name="werner-coleta")


def montar_upsert(tabela: str, colunas: list[str], chave: tuple[str, ...]) -> str:
    if tabela not in TABELAS_PERMITIDAS:
        raise ValueError(f"tabela não permitida: {tabela}")
    for c in colunas:
        if not c.replace("_", "").isalnum():
            raise ValueError(f"coluna inválida: {c}")
    atualizar = [c for c in colunas if c not in chave]
    sets = ", ".join(f"{c} = excluded.{c}" for c in atualizar)
    return (f"insert into public.{tabela} ({', '.join(colunas)}) values ({', '.join(['%s'] * len(colunas))}) "
            f"on conflict ({', '.join(chave)}) do update set {sets}, atualizado_em = now(), "
            f"versao_registro = public.{tabela}.versao_registro + 1 "
            f"where public.{tabela}.hash_conteudo is distinct from excluded.hash_conteudo "
            f"returning (xmax = 0) as inserido")


def gravar(conn, lote: Lote) -> tuple[int, int]:
    """Grava o lote numa transação. Devolve (inseridos, atualizados)."""
    if not lote.registros:
        return 0, 0
    colunas = sorted(lote.registros[0].keys())
    sql = montar_upsert(lote.tabela, colunas, lote.chave)
    ins = atu = 0
    with conn.cursor() as cur:
        for r in lote.registros:
            cur.execute(sql, [r[c] for c in colunas])
            linha = cur.fetchone()
            if linha is None:
                continue  # igual ao que já existia
            if linha[0]:
                ins += 1
            else:
                atu += 1
    return ins, atu


@contextmanager
def execucao(conn, rotina: str, fonte_id: str | None, modo: str, permitir_em_avaliacao: bool) -> Iterator[dict[str, Any]]:
    with conn.cursor() as cur:
        if fonte_id:
            cur.execute("select situacao from public.fontes_dados where id = %s", (fonte_id,))
            linha = cur.fetchone()
            if not linha:
                raise RuntimeError(f"fonte {fonte_id} não cadastrada")
            if linha[0] == "suspensa" or (linha[0] == "em_avaliacao" and not permitir_em_avaliacao):
                raise RuntimeError(f"fonte {fonte_id} está '{linha[0]}': confira formato e licença antes de habilitar")
        cur.execute("insert into public.atualizacoes_mercado (rotina, fonte_id, modo) values (%s, %s, %s) returning id", (rotina, fonte_id, modo))
        exec_id = cur.fetchone()[0]
    conn.commit()
    estado: dict[str, Any] = {"id": exec_id, "lidos": 0, "inseridos": 0, "atualizados": 0, "rejeitados": 0, "cursor": None, "mensagem": None}
    try:
        yield estado
        conn.commit()
        status = "parcial" if estado["rejeitados"] else "sucesso"
    except Exception as e:  # noqa: BLE001 — registra e repassa
        conn.rollback()
        status, estado["mensagem"] = "falha", sem_segredos(str(e))[:2000]
        log.error("rotina %s falhou: %s", rotina, estado["mensagem"])
        raise
    finally:
        with conn.cursor() as cur:
            cur.execute("""update public.atualizacoes_mercado set status = %s, concluido_em = now(), registros_lidos = %s, inseridos = %s,
                           atualizados = %s, rejeitados = %s, cursor_retomada = %s, mensagem = %s where id = %s""",
                        (status, estado["lidos"], estado["inseridos"], estado["atualizados"], estado["rejeitados"], estado["cursor"], estado["mensagem"], exec_id))
        conn.commit()


def registrar_lote(conn, estado: dict[str, Any], lote: Lote) -> None:
    ins, atu = gravar(conn, lote)
    estado["lidos"] += lote.lidos
    estado["inseridos"] += ins
    estado["atualizados"] += atu
    estado["rejeitados"] += len(lote.rejeitados)
    for motivo in lote.rejeitados[:20]:
        log.warning("rejeitado: %s", motivo)
