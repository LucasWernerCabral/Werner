"""Uso: python -m werner_coleta <rotina> [--modo incremental|carga_inicial|reconciliacao] [--gravar] [--desde ANO]

Sem --gravar, só lê e valida (simulação). Gravar exige WERNER_COLETOR_DB_URL (papel coletor_mercado).
"""
from __future__ import annotations

import argparse
import sys

from .base import configurar_log, log
from .rotinas import ROTINAS, executar, executar_radar, executar_score


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="werner_coleta", description="Coleta de dados públicos de mercado (Werner Invest)")
    p.add_argument("rotina", choices=sorted(ROTINAS) + ["radar", "score"])
    p.add_argument("--modo", choices=["incremental", "carga_inicial", "reconciliacao"], default="incremental")
    p.add_argument("--gravar", action="store_true", help="grava no banco (padrão: simulação)")
    p.add_argument("--permitir-em-avaliacao", action="store_true", help="aceita fonte ainda em avaliação (validação inicial)")
    p.add_argument("--desde", type=int, help="ano inicial (sobrepõe o modo)")
    a = p.parse_args(argv)
    configurar_log()
    try:
        if a.rotina in ("radar", "score"):
            if not a.gravar:
                log.info("o %s lê do banco: use --gravar (precisa de WERNER_COLETOR_DB_URL)", a.rotina)
                return 0
            log.info("concluído: %s", executar_radar() if a.rotina == "radar" else executar_score())
            return 0
        r = executar(a.rotina, a.modo, seco=not a.gravar, permitir_em_avaliacao=a.permitir_em_avaliacao, desde=a.desde)
        log.info("concluído: %s", r)
        return 0
    except Exception as e:  # noqa: BLE001
        log.error("falha: %s", e)
        return 1


if __name__ == "__main__":
    sys.exit(main())
