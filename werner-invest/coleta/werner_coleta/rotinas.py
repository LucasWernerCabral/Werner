"""Rotinas agendadas (horários de Brasília, aprovados pelo ChatGPT; agendamento em .github/workflows/coleta-mercado.yml).

  cadastro       07h      CVM cadastro de companhias
  cotacoes       20h      B3 COTAHIST do ano corrente (incremental) ou anos anteriores (carga inicial, retomável)
  macro          21h30    BCB SGS (Selic, CDI, IPCA conferência) + IBGE SIDRA (IPCA oficial)
  dfp / itr      21h      CVM DFP/ITR do ano (todas as versões)
  proventos      08h/20h  B3 proventos e eventos — PENDENTE: fonte em avaliação, sem adaptador até validar formato/licença
  fre            —        CVM FRE — PENDENTE (governança; entra com o sub-score de governança, v0.12)
  radar          23h      Radar diário (v0.10) — só depois das cotações do dia; senão mantém o último válido
  score          23h30    Werner Score (v0.11) — depois do Radar; mesma regra (sem cotações do dia, mantém o último)
Reconciliação semanal = reprocessar os últimos 3 anos (só muda o que tiver hash diferente).
Radar e scores (v0.10+) só rodam depois de rotinas com sucesso; falha de coleta não gera classificação nova.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Callable

from . import banco
from .base import Lote, baixar, log
from .fontes import b3_cotahist, bcb_sgs, cvm, ibge_sidra

HISTORICO_ANOS = {"cotacoes": 10, "macro": 10, "dfp": 10, "itr": 5}  # metas de cobertura (não excluem ativos novos)


def _anos(modo: str, rotina: str, hoje: date, desde: int | None) -> list[int]:
    if desde:
        return list(range(desde, hoje.year + 1))
    if modo == "carga_inicial":
        return list(range(hoje.year - HISTORICO_ANOS[rotina] + 1, hoje.year + 1))
    if modo == "reconciliacao":
        return list(range(hoje.year - 2, hoje.year + 1))
    return [hoje.year]


def ler_cadastro(hoje: date, **_) -> list[Lote]:
    return [cvm.ler_cadastro(baixar(cvm.url_cadastro()), hoje)]


def ler_cotacoes(hoje: date, modo: str, desde: int | None = None, retomar_de: str | None = None, **_) -> list[Lote]:
    lotes = []
    for ano in _anos(modo, "cotacoes", hoje, desde):
        if retomar_de and str(ano) <= retomar_de:
            continue
        lote = b3_cotahist.ler(baixar(b3_cotahist.url_anual(ano), timeout=300), hoje)
        lote.cursor = str(ano)  # type: ignore[attr-defined]
        lotes.append(lote)
    return lotes


def ler_macro(hoje: date, modo: str, desde: int | None = None, **_) -> list[Lote]:
    inicio = date(desde or (hoje.year - HISTORICO_ANOS["macro"] + 1 if modo == "carga_inicial" else hoje.year - (2 if modo == "reconciliacao" else 0)), 1, 1)
    if modo == "incremental":
        inicio = min(inicio, hoje - timedelta(days=45))
    lotes = []
    for serie, (codigo, _u) in bcb_sgs.SERIES.items():
        lote = Lote("mercado_macroeconomia", ("serie", "data", "fonte_id"))
        for a, b in bcb_sgs.janelas_anuais(inicio, hoje):
            bcb_sgs.ler(baixar(bcb_sgs.url(codigo, a, b)), serie, lote)
        lotes.append(lote)
    lotes.append(ibge_sidra.ler(baixar(ibge_sidra.url(inicio, hoje))))
    return lotes


def ler_documento(doc: str) -> Callable[..., list[Lote]]:
    def ler(hoje: date, modo: str, desde: int | None = None, **_) -> list[Lote]:
        lotes = []
        for ano in _anos(modo, doc.lower(), hoje, desde):
            conteudo = baixar(cvm.url_documento(doc, ano), timeout=300)
            lotes.append(cvm.ler_documento_zip(conteudo, doc))
            lotes.append(cvm.ler_composicao_capital_zip(conteudo, doc))  # quantidade de ações (Score)
        return lotes
    return ler


def pendente(nome: str) -> Callable[..., list[Lote]]:
    def ler(**_) -> list[Lote]:
        raise RuntimeError(f"rotina '{nome}' pendente: a fonte ainda está em avaliação (formato e licença). Nada foi gravado.")
    return ler


ROTINAS: dict[str, tuple[str | None, Callable[..., list[Lote]]]] = {
    "cadastro": ("cvm_cad", ler_cadastro),
    "cotacoes": ("b3_cotahist", ler_cotacoes),
    "macro": ("bcb_sgs", ler_macro),
    "dfp": ("cvm_dfp", ler_documento("DFP")),
    "itr": ("cvm_itr", ler_documento("ITR")),
    "proventos": ("b3_proventos", pendente("proventos")),
    "fre": ("cvm_fre", pendente("fre")),
}


def executar_radar(hoje: date | None = None) -> dict:
    """Rotina 'radar' (23h): só depois das cotações do dia; usa parâmetros vigentes e grava o histórico."""
    from . import radar_banco
    conn = banco.conectar()
    try:
        return radar_banco.rodar(conn, hoje or date.today())
    finally:
        conn.close()


def executar_score(hoje: date | None = None) -> dict:
    """Rotina 'score' (23h30): Werner Score com os parâmetros vigentes; histórico preservado por data e versão."""
    from . import score_banco
    conn = banco.conectar()
    try:
        return score_banco.rodar(conn, hoje or date.today())
    finally:
        conn.close()


def executar(rotina: str, modo: str = "incremental", seco: bool = True, permitir_em_avaliacao: bool = False,
             desde: int | None = None, hoje: date | None = None) -> dict:
    fonte, ler = ROTINAS[rotina]
    hoje = hoje or date.today()
    if seco:
        lotes = ler(hoje=hoje, modo=modo, desde=desde)
        resumo = {"rotina": rotina, "seco": True, "lidos": sum(l.lidos for l in lotes), "validos": sum(len(l.registros) for l in lotes),
                  "rejeitados": sum(len(l.rejeitados) for l in lotes)}
        log.info("simulação (nada gravado): %s", resumo)
        return resumo
    conn = banco.conectar()
    try:
        with banco.execucao(conn, rotina, fonte, modo, permitir_em_avaliacao) as estado:
            # retomada: a carga inicial continua do último ano concluído
            with conn.cursor() as cur:
                cur.execute("""select cursor_retomada from public.atualizacoes_mercado where rotina = %s and modo = 'carga_inicial'
                               and cursor_retomada is not null order by iniciado_em desc limit 1""", (rotina,))
                linha = cur.fetchone()
            retomar = linha[0] if (linha and modo == "carga_inicial") else None
            for lote in ler(hoje=hoje, modo=modo, desde=desde, retomar_de=retomar):
                banco.registrar_lote(conn, estado, lote)
                estado["cursor"] = getattr(lote, "cursor", estado["cursor"])
                with conn.cursor() as cur:  # cada ano/arquivo concluído vira um ponto de retomada
                    cur.execute("update public.atualizacoes_mercado set cursor_retomada = %s where id = %s", (estado["cursor"], estado["id"]))
                conn.commit()
        return {"rotina": rotina, **{k: estado[k] for k in ("lidos", "inseridos", "atualizados", "rejeitados")}}
    finally:
        conn.close()
